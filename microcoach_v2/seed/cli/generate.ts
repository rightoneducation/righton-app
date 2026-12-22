/**
 * generate-next-steps.ts — run the LLM pipeline offline and save pregenerated data
 *
 * Run from the api/ directory:
 *   npx ts-node src/cli/generate.ts
 *
 * Output: saves pregeneratedNextSteps to the Session record and sets currentWeek on Classroom
 *
 * This script replicates the data-fetch + LLM pipeline that previously ran on
 * every page load in App.js. Run it each week after ingesting new PPQ data;
 * the frontend reads currentWeek from Classroom, finds the matching Session,
 * and renders its pregeneratedNextSteps — no LLM calls at page-load time.
 */

import { createGqlClient, GqlFn } from './util/appsync-config';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { RunCapture, NoopCapture, Capture } from '../eval/scripts/util/exportEvalOutputs';
import { loadFixture, normalizeRawGraphItems, Fixture } from '../eval/scripts/util/importEvalFixtures';
import { maskQuery } from '../eval/scripts/util/maskQuery';
import { dedupeGraph } from '../eval/scripts/util/dedupeGraph';
import { MaskOptionEnum, KgQueryType } from '../eval/types';
import { computeMisconceptionReach } from '../eval/scripts/util/computeReach';
import { checkNeedSeparation } from '../eval/scripts/util/checkNeedSeparation';
import { matchStandard } from '../eval/scripts/util/ccssCode';

const AMPLIFY_ENV = process.env.AMPLIFY_ENV ?? 'dev';

// `--fixture <id>` is the single switch between the two modes this script runs in:
//
//   EVAL MODE  (--fixture present)  read a frozen session from disk, write the run
//                                   directory under eval/runs/, and publish it to the
//                                   TEMPORARY MicroCoachPipelineRun table for /preview.
//                                   Never touches session/classroom rows.
//   CLI MODE   (no --fixture)       read from DynamoDB, write results back to it,
//                                   and produce no eval artifacts at all
//
// Keeping these on one flag means a CLI run cannot leave run directories behind that
// look like eval output, and an eval run cannot write to session or classroom rows.
const FIXTURE_ARG = (() => {
  const i = process.argv.indexOf('--fixture');
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : null;
})();
const EVAL_MODE = FIXTURE_ARG !== null;

// A run that keeps no record of its own prompts cannot be compared against another
// one, so capture is not optional in eval mode — and is never on outside it.
const CAPTURE_ENABLED = EVAL_MODE;

const CONDITION: MaskOptionEnum = (() => {
  const i = process.argv.indexOf('--condition');
  const raw = i > -1 && process.argv[i + 1] ? process.argv[i + 1] : 'NONE';
  const key = raw.toUpperCase() as keyof typeof MaskOptionEnum;
  // An unrecognised name must not fall through to BASELINE — the run would be
  // recorded in the manifest under a condition it never actually applied.
  if (!(key in MaskOptionEnum)) {
    const valid = Object.keys(MaskOptionEnum).filter((k) => isNaN(Number(k)));
    throw new Error(`Unknown --condition "${raw}". Valid: ${valid.join(', ')}`);
  }
  return MaskOptionEnum[key];
})();
// Optional `--version` tag, recorded in the run id and manifest so runs can be
// grouped for comparison. Purely a label: it changes nothing the pipeline does,
// and in particular does NOT pin prompt config — the Lambdas import their config
// statically at deploy time.
const VERSION: string | undefined = (() => {
  const i = process.argv.indexOf('--version');
  const raw = i > -1 && process.argv[i + 1] ? process.argv[i + 1] : '';
  return raw === '' ? undefined : raw;
})();

// Ask the Lambdas to echo `_trace` (resolved prompt, model, token usage, sub-calls).
// Additive and inert when false, so CLI runs are unaffected.
const WANT_TRACE = EVAL_MODE;

// The graph is queried live from Learning Commons unless `--graph fixture` asks
// for the fixture's archived response. Eval mode only; a CLI run always queries live.
const GRAPH_SOURCE: 'fixture' | 'live' = (() => {
  const i = process.argv.indexOf('--graph');
  const v = i > -1 && process.argv[i + 1] ? process.argv[i + 1] : null;
  return v === 'fixture' ? 'fixture' : 'live';
})();

// `--analysis-only` stops after the misconception analysis: no instructional
// needs, no planner, no activity generation. output.json still carries every
// misconception-level field (reach counts, prerequisite gaps) with empty
// moveOptions, so /preview reads it unchanged. Recorded in
// the manifest as `stoppedAfter` so a truncated run cannot be compared blind
// against a full one.
const ANALYSIS_ONLY = process.argv.includes('--analysis-only');

// `--pin-template <id>` (diagnostics): the first pick of every need becomes that
// template, so a run exercises it three times — e.g. math-detective while chasing
// its Lambda timeouts. The second pick is kept as the sibling. Recorded in the
// manifest as `pinnedTemplate`; a pinned run says nothing about template choice.
const PIN_TEMPLATE = (() => {
  const i = process.argv.indexOf('--pin-template');
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : null;
})();

async function invokeLambda(functionName: string, payload: unknown): Promise<any> {
  const client = new LambdaClient({ region: process.env.AWS_REGION ?? 'us-east-1' });
  const cmd = new InvokeCommand({
    FunctionName: functionName,
    InvocationType: 'RequestResponse',
    Payload: Buffer.from(JSON.stringify(payload)),
  });
  const resp = await client.send(cmd);
  if (resp.FunctionError) {
    const errBody = Buffer.from(resp.Payload as Uint8Array).toString('utf8');
    throw new Error(`Lambda ${functionName} error: ${errBody}`);
  }
  return JSON.parse(Buffer.from(resp.Payload as Uint8Array).toString('utf8'));
}

// ── GraphQL queries & mutations ───────────────────────────────────────────────

const LIST_CLASSROOMS = /* GraphQL */ `
  query ListClassrooms {
    listClassrooms {
      items {
        id
        classroomName
        grade
        subject
        state
        cohortSize
        students {
          items {
            id
            classroomId
            name
            externalId
            performanceX
            performanceY
            confidenceLevel
            status
          }
        }
      }
    }
  }
`;

const SESSIONS_BY_CLASSROOM = /* GraphQL */ `
  query SessionsByClassroomId($classroomId: ID!) {
    sessionsByClassroomId(classroomId: $classroomId) {
      items {
        id
        classroomId
        sessionLabel
        weekNumber
        topic
        ccssStandards
        status
        ppqAssessmentId
        postPpqAssessmentId
      }
    }
  }
`;

const GET_SESSION = /* GraphQL */ `
  query GetSession($id: ID!) {
    getSession(id: $id) {
      id
      classroomId
      sessionLabel
      weekNumber
      topic
      ccssStandards
      status
      assessments {
        items {
          id
          classroomId
          sessionId
          assessmentCode
          type
          weekNumber
          topic
          ccssStandards
          classPercentCorrect
          questions {
            questionNumber
            questionType
            correctAnswer
            pointValue
            ccssStandard
            classPercentCorrect
          }
        }
      }
      misconceptions {
        items {
          id
          classroomId
          sessionId
          ccssStandard
          title
          description
          aiReasoning
          studentCount
          studentPercent
          severity
          priority
          occurrence
          successIndicators
          evidence {
            source
            mostCommonError
            sampleStudentWork
            aiThinkingPattern
          }
        }
      }
    }
  }
`;

const LIST_CONTEXT_DATA = /* GraphQL */ `
  query ListContextData($filter: ModelContextDataFilterInput, $limit: Int) {
    listContextData(filter: $filter, limit: $limit) {
      items {
        id
        type
        title
        gradeLevel
        ccssStandards
        isReference
        weekNumber
      }
    }
  }
`;

const STUDENT_RESPONSES_BY_ASSESSMENT = /* GraphQL */ `
  query StudentResponsesByAssessmentId($assessmentId: ID!) {
    studentResponsesByAssessmentId(assessmentId: $assessmentId, limit: 1000) {
      items {
        studentId
        questionResponses {
          questionNumber
          response
          isCorrect
          confidence
        }
      }
    }
  }
`;

const UPDATE_SESSION = /* GraphQL */ `
  mutation UpdateSession($input: UpdateSessionInput!) {
    updateSession(input: $input) {
      id
      status
      pregeneratedNextSteps
    }
  }
`;

const UPDATE_MISCONCEPTION = /* GraphQL */ `
  mutation UpdateMisconception($input: UpdateMisconceptionInput!) {
    updateMisconception(input: $input) {
      id
      studentCount
      studentPercent
    }
  }
`;

const UPDATE_CLASSROOM_WEEK = /* GraphQL */ `
  mutation UpdateClassroom($input: UpdateClassroomInput!) {
    updateClassroom(input: $input) {
      id
      currentWeek
    }
  }
`;

// TEMPORARY — one row per eval run so /preview can load it from the backend.
// Pairs with the MicroCoachPipelineRun block at the bottom of schema.graphql.
const CREATE_PIPELINE_RUN = /* GraphQL */ `
  mutation CreateMicroCoachPipelineRun($input: CreateMicroCoachPipelineRunInput!) {
    createMicroCoachPipelineRun(input: $input) {
      id
    }
  }
`;

// ── Confidence stats aggregator ───────────────────────────────────────────────

function computeConfidenceStats(studentResponses: any[], questions: any[]): any[] {
  const qStats: Record<number, any> = {};
  for (const q of questions) {
    qStats[q.questionNumber] = {
      questionNumber: q.questionNumber,
      totalConf: 0, countConf: 0,
      totalConfCorrect: 0, countConfCorrect: 0,
      totalConfIncorrect: 0, countConfIncorrect: 0,
      highConfWrong: 0, totalHighConf: 0,
    };
  }
  for (const sr of studentResponses) {
    for (const qr of (sr.questionResponses ?? [])) {
      const s = qStats[qr.questionNumber];
      if (!s || qr.confidence == null) continue;
      const conf = qr.confidence;
      s.totalConf += conf;
      s.countConf++;
      if (qr.isCorrect) {
        s.totalConfCorrect += conf;
        s.countConfCorrect++;
      } else {
        s.totalConfIncorrect += conf;
        s.countConfIncorrect++;
        if (conf >= 4) s.highConfWrong++;
      }
      if (conf >= 4) s.totalHighConf++;
    }
  }
  return Object.values(qStats).map((s: any) => ({
    questionNumber: s.questionNumber,
    avgConfidence:          s.countConf > 0          ? parseFloat((s.totalConf / s.countConf).toFixed(2))                  : null,
    avgConfidenceCorrect:   s.countConfCorrect > 0   ? parseFloat((s.totalConfCorrect / s.countConfCorrect).toFixed(2))    : null,
    avgConfidenceIncorrect: s.countConfIncorrect > 0 ? parseFloat((s.totalConfIncorrect / s.countConfIncorrect).toFixed(2)) : null,
    highConfWrongPct:       s.totalHighConf > 0      ? parseFloat((s.highConfWrong / s.totalHighConf).toFixed(3))          : null,
  }));
}

// ── PPQ enrichment helpers ────────────────────────────────────────────────────

/** Per question, count occurrences of each wrong response string. */
function computeWrongAnswerDist(studentResponses: any[]): Record<number, Record<string, number>> {
  const dist: Record<number, Record<string, number>> = {};
  for (const sr of studentResponses) {
    for (const qr of (sr.questionResponses ?? [])) {
      if (qr.isCorrect || qr.response == null) continue;
      const qn: number = qr.questionNumber;
      if (!dist[qn]) dist[qn] = {};
      const ans = String(qr.response).trim();
      dist[qn][ans] = (dist[qn][ans] ?? 0) + 1;
    }
  }
  return dist;
}

/**
 * Build a flat list of student performance records for the questions tied to a misconception.
 * Each entry has the student's name, their score on the relevant questions, and which specific
 * answers they gave (with correct/incorrect flag). Passed to the lambda so the AI can assign
 * students to its generated groups.
 */
function getStudentPerformanceData(
  studentResponses: any[],
  questionNumbers: number[],
  studentNameMap: Map<string, string>,
): Array<{ name: string; score: number; answers: Array<{ q: number; response: string; correct: boolean }> }> {
  if (!questionNumbers.length) return [];
  const qSet = new Set(questionNumbers);
  const result: Array<{ name: string; score: number; answers: Array<{ q: number; response: string; correct: boolean }> }> = [];

  for (const sr of studentResponses) {
    const name = studentNameMap.get(sr.studentId);
    if (!name) continue;
    const relevant = (sr.questionResponses ?? []).filter((qr: any) => qSet.has(qr.questionNumber));
    if (!relevant.length) continue;
    const correct = relevant.filter((qr: any) => qr.isCorrect).length;
    result.push({
      name,
      score: Math.round((correct / relevant.length) * 100) / 100,
      answers: relevant.map((qr: any) => ({ q: qr.questionNumber, response: qr.response, correct: qr.isCorrect })),
    });
  }

  return result.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Split students into two groups based on overall quiz performance:
 *   buildingUnderstanding — scored below threshold across all answered questions
 *   understoodConcept     — scored at or above threshold across all answered questions
 * questionNumbers is retained for API compatibility but no longer used for the split.
 */
function getStudentGroups(
  studentResponses: any[],
  questionNumbers: number[],   // retained for API compat, no longer used for split
  studentNameMap: Map<string, string>,
  threshold = 0.6,
): { buildingUnderstanding: string[]; understoodConcept: string[] } {
  const buildingUnderstanding: string[] = [];
  const understoodConcept: string[] = [];

  for (const sr of studentResponses) {
    const name = studentNameMap.get(sr.studentId);
    if (!name) continue;
    const all = (sr.questionResponses ?? []) as any[];
    if (!all.length) continue;
    // Score = fraction of answered questions that are correct
    const score = all.filter((qr: any) => qr.isCorrect).length / all.length;
    if (score >= threshold) {
      understoodConcept.push(name);
    } else {
      buildingUnderstanding.push(name);
    }
  }

  const sortByName = (a: string, b: string) => {
    const [aFirst = '', ...aRest] = a.split(' ');
    const [bFirst = '', ...bRest] = b.split(' ');
    const firstCmp = aFirst.localeCompare(bFirst);
    return firstCmp !== 0 ? firstCmp : aRest.join(' ').localeCompare(bRest.join(' '));
  };

  return {
    buildingUnderstanding: buildingUnderstanding.sort(sortByName),
    understoodConcept: understoodConcept.sort(sortByName),
  };
}

// ── Next step builder ─────────────────────────────────────────────────────────

/**
 * The activity templates' identity fields, for IMicroCoachActivity.routine.
 *
 * source: amplify/backend/function/microcoachv2LLMSelectTemplate/src/util/activityLibrary.json
 * (`id`, `title`, `primaryMove`, `description` per template), matching the app's
 * activityTemplates i18n copy. Hand-copied
 * because seed/ cannot import from amplify/ — same reason TEMPLATE_CONTENT_TYPE
 * is duplicated in Preview.tsx.
 */
const ROUTINES: Record<string, { name: string; subtitle: string; description: string }> = {
  'spot-the-slip': {
    name: 'Spot the Slip',
    subtitle: 'Identify where reasoning first goes off track',
    description:
      'Students examine a worked solution, identify the first step where the reasoning goes off track, explain why the step is invalid, and work together to correct the error.',
  },
  'my-favorite-no': {
    name: 'My Favorite No',
    subtitle: 'Preserve and build on productive thinking',
    description:
      'Students analyze a meaningful incorrect answer that reveals a mathematical idea worth preserving or building on. They discuss why the response might seem reasonable, identify what the reasoning gets right, and revise it while keeping what is mathematically useful.',
  },
  'compare-the-thinking': {
    name: 'Compare the Thinking',
    subtitle: 'Examine meaningful contrasts',
    description:
      'Students compare two meaningfully different solution strategies or representations and examine the reasoning, strengths, limitations, and important mathematical differences between them.',
  },
  'math-detective': {
    name: 'Math Detective',
    subtitle: 'Investigate underlying issues',
    description:
      'Students become “math detectives” by investigating an incorrect solution, identifying the underlying mathematical issue, revising the reasoning, and checking whether the revision works.',
  },
  'make-your-case': {
    name: 'Make Your Case',
    subtitle: 'Articulate and justify claims',
    description:
      'Students make or evaluate a mathematical claim, articulate their thinking, build a case for it using evidence and reasoning, and consider whether the evidence and reasoning support the claim.',
  },
  righton: {
    name: 'RightOn!',
    subtitle: 'Surface thinking through interaction',
    description:
      'Students interact with a targeted mathematical task designed with plausible distractors, reveal their thinking through their responses, confidence and hints, and discuss popular incorrect answers.',
  },
};

/**
 * Title case for IMicroCoachActivity.titleCased, matching the mock\'s own
 * convention: every word capitalised except short joining words, which stay
 * lowercase unless they lead ("Analyze Wrong Shadings from Incorrect Reasoning").
 */
const TITLE_CASE_STOPWORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'nor', 'of',
  'on', 'or', 'the', 'to', 'up', 'via', 'with',
]);

function titleCase(value: string): string {
  return value
    .split(/(\s+)/)
    .map((word, i) => {
      if (/^\s+$/.test(word)) return word;
      const lower = word.toLowerCase();
      if (i > 0 && TITLE_CASE_STOPWORDS.has(lower)) return lower;
      // Leave an already-capitalised or mid-word-capitalised token alone, so
      // "Keep-Change-Flip" and "LaTeX" survive.
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join('');
}

function buildNextSteps(
  misconceptions: any[],
  activitiesPerGroup: any[][],
  ppqQuestions: any[],
  learningScienceData: any,
  misconceptionExtras: Array<{
    ppqQuestions: any[];
    studentGroups: { buildingUnderstanding: string[]; understoodConcept: string[] };
    wrongAnswerExplanations: Array<{ answer: string; explanation: string }>;
    correctAnswerSolution: string[];
    evidence?: any;
  }> = [],
  studentResponses: any[] = [],
): any[] {
  const questionErrorRates = (ppqQuestions ?? [])
    .filter((q: any) => q.questionNumber != null && q.classPercentCorrect != null)
    .sort((a: any, b: any) => a.questionNumber - b.questionNumber)
    .map((q: any) => ({
      label: `Q${q.questionNumber}`,
      errorRate: Math.round((1 - q.classPercentCorrect) * 100),
    }));

  const frameworkItems: any[] = learningScienceData?.standards ?? [];

  const standardsDescMap = new Map<string, string>();
  for (const item of frameworkItems) {
    if (item.code) standardsDescMap.set(item.code, item.description);
    for (const rel of [...(item.prerequisiteStandards ?? []), ...(item.futureDependentStandards ?? [])]) {
      if (rel.code && !standardsDescMap.has(rel.code)) standardsDescMap.set(rel.code, rel.description);
    }
  }

  return misconceptions.map((m: any, i: number) => {
    const extras = misconceptionExtras[i] ?? {};
    const activityList: any[] = (activitiesPerGroup[i] ?? []).filter(Boolean);
    // Questions spell the code one way and the graph another, so an exact string
    // match drops the standard description and both fallback lists.
    const frameworkItem = matchStandard(m.ccssStandard, frameworkItems).standard;

    // The need stage selects the specific prerequisite / downstream codes in its
    // rationale; the graph's full lists are the fallback when it names none.
    const gapCodes: string[] = m.rationale?.prerequisiteGaps ?? [];
    const prerequisiteGaps = gapCodes.length
      ? gapCodes.map((code: string) => ({ standard: code, description: standardsDescMap.get(code) ?? '' }))
      : (frameworkItem?.prerequisiteStandards ?? []).map((r: any) => ({ standard: r.code, description: r.description }));

    const impactCodes: string[] = m.rationale?.forwardImpact ?? [];
    const impactedObjectives = impactCodes.length
      ? impactCodes.map((code: string) => ({ standard: code, description: standardsDescMap.get(code) ?? '' }))
      : (frameworkItem?.futureDependentStandards ?? []).map((r: any) => ({ standard: r.code, description: r.description }));

    const reach = computeMisconceptionReach(m.wrongAnswers, studentResponses);

    return {
      id: `nextstep-ai-${i + 1}`,
      // Positional `id` stays for UI compatibility; `sourceMisconceptionId` is the
      // stable join key back to the ingested misconception, so output can be paired
      // across runs whose titles the model reworded.
      sourceMisconceptionId: m.sourceMisconceptionId ?? null,
      title: m.title,
      // The model's own estimate. Deliberately kept alongside the computed count
      // rather than overwritten by it — the gap between the two is a calibration
      // signal worth scoring.
      frequency: m.frequency,
      // Counted from the response rows via the misconception's wrong-answer refs.
      // null (not 0) when there were no refs to count from.
      studentCount: reach.studentCount,
      studentPercent: reach.studentPercent,
      meanConfidence: reach.meanConfidence,
      // Unique students and linked responses are reported apart: a response is
      // what was observed, the misconception behind it is inferred, and one
      // student can contribute several responses.
      linkedResponses: reach.linkedResponses,
      wrongAnswers: m.wrongAnswers ?? [],
      linkStatus: reach.linkStatus,
      isCore: m.isCore ?? false,
      // From the rubric stage (step 4d): the Wave 2 Misconception Rubric scores, the
      // rank they produce, and whether this one survived the cap.
      rubric: m.rubric ?? null,
      priorityRank: m.priorityRank ?? null,
      isRecommendedFocus: m.isRecommendedFocus === true,
      // Of all the misconceptions, the one reaching the most students. A tag only:
      // the rank above and which misconceptions are carried forward are unaffected.
      isHighestFrequency: m.isHighestFrequency === true,
      retained: m.retained !== false,
      occurrence: m.occurrence ?? m.rationale?.recurrence ?? null,
      example: m.example ?? null,
      misconceptionSummary: m.description,
      learningScienceConnection: m.learningScienceConnection ?? null,
      // Whether the misconception is read directly off the option content or is the
      // most plausible of several explanations that fit the same responses.
      evidenceBasis: m.evidenceBasis ?? null,
      // 'question' when the linked questions carried CCSS codes, 'model' when
      // GenMisconception chose from the session's list, 'fallback' when neither —
      // and a run of all 'fallback' means the progression score cannot vary.
      standardSource: m.standardSource ?? null,
      aiReasoning: m.aiReasoning ?? null,
      // From the need stage (step 5): the need itself and the analysis behind it.
      instructionalNeed: m.instructionalNeed ?? null,
      rationale: m.rationale ?? null,
      // From the template-selection stage (step 5d): top two activity templates
      // for the need, with rationale.
      selectedTemplates: m.selectedTemplates ?? null,
      successIndicators: m.successIndicators ?? [],
      ccssStandards: {
        targetObjective: { standard: m.ccssStandard, description: standardsDescMap.get(m.ccssStandard) ?? frameworkItem?.description ?? '', learningComponents: (frameworkItem?.learningComponents ?? []).map((c: any) => c.description).filter(Boolean) },
        impactedObjectives,
        prerequisiteGaps,
      },
      // extras.evidence carries mostCommonError, derived from the most-chosen linked
      // option; fall back to whatever the misconception itself had.
      evidence: extras.evidence ?? m.evidence ?? null,
      questionErrorRates,
      ppqQuestions: extras.ppqQuestions ?? [],
      studentGroups: extras.studentGroups ?? { buildingUnderstanding: [], understoodConcept: [] },
      wrongAnswerExplanations: extras.wrongAnswerExplanations ?? [],
      correctAnswerSolution: extras.correctAnswerSolution ?? [],
      // Short names for the focus, prerequisite and upcoming skills, from the need
      // stage; the writer (publish-run-v2.ts) puts them on the skill context.
      skillNames: m.skillNames ?? [],
      moveOptions: activityList.map((activity, j) => {
        const routine = ROUTINES[activity.templateId];
        const durationLabel = activity.durationMinutes ? `${activity.durationMinutes} min` : null;

        return {
          id: `nextstep-move-ai-${i + 1}-${j + 1}`,
          templateId: activity.templateId,
          title: routine?.name ?? null,
          // `time` stays: validate.ts parses it and Preview.tsx reads it.
          time: durationLabel,
          durationMinutes: activity.durationMinutes ?? null,
          durationLabel,
          routine: routine ? { id: `routine-${activity.templateId}`, ...routine } : null,
          activityType: activity.activityType ?? null,
          // COMPLETE only when there is Wave 2 content for the app to render.
          detailStatus: activity.content ? 'COMPLETE' : 'PARTIAL',
          // Selection is the teacher's, made in the UI; nothing here picks for them.
          isSelected: false,
          selectLabel: 'Selected activity',
          targets: activity.targets ?? null,
          instructionalMove: activity.instructionalMove ?? null,
          strategyTag: activity.strategyTag ?? null,
          aiReasoning: activity.aiReasoning ?? null,
          // The Wave 2 content (src/lib/ActivityContentModels.ts, schemaVersion 2):
          // stored as the activity row's `phases`.
          content: activity.content ?? null,
          // From the trace (eval runs only): which kind of question each discussion
          // question is, and what the accuracy review found. For /preview.
          questionPurposes: activity._trace?.discussionDraft?.questions?.map((q: any) => q.purpose) ?? null,
          discussionReview: activity._trace?.discussionReview ?? null,
        };
      }),
    };
  });
}


function parseJson(raw: any): any {
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

// ── Per-classroom pipeline ────────────────────────────────────────────────────

/**
 * The student-facing problems a generated activity works with: each example's full
 * problem, Compare the Thinking's one problem, or Make Your Case's claim and cases.
 * Handed to the next activity for the same need so it can use different ones.
 */
function studentFacingProblems(content: any): string[] {
  const f = content?.facilitate;
  if (!f) return [];
  const out: string[] = [];
  if (typeof f.claim === 'string') out.push(f.claim);
  if (typeof f.problem === 'string') out.push(f.problem);
  if (Array.isArray(f.examples)) {
    for (const e of f.examples) {
      const text = e?.prompt ?? e?.problem;
      if (typeof text === 'string' && text.trim()) out.push(text);
    }
  }
  return out;
}

async function processClassroom(
  gql: GqlFn,
  classroom: any,
  nextStepExamples: any[],
  fixture?: Fixture,
): Promise<void> {
  const label = `${classroom.classroomName}`;

  let currentStub: any;
  let historyStubs: any[];
  let currentSession: any;
  let historySessions: any[];

  if (fixture) {
    // Fixture mode: the pilot session is read from disk instead of DynamoDB. The
    // rest of this function is unchanged, so the pipeline exercised here is the
    // same one that runs against the database.
    currentSession = fixture.currentSession;
    historySessions = fixture.historySessions;
    currentStub = currentSession;
    historyStubs = [];
    console.log(`  Fixture ${fixture.id} — ${currentSession.sessionLabel} (w${currentSession.weekNumber}), no database reads`);
  } else {
    // 2. List sessions
    process.stdout.write(`  Sessions...`);
    const sessionsData = await gql(SESSIONS_BY_CLASSROOM, { classroomId: classroom.id });
    const sessionStubs: any[] = sessionsData.sessionsByClassroomId?.items ?? [];
    if (!sessionStubs.length) {
      console.log(' — no sessions, skipping');
      return;
    }
    const sorted = [...sessionStubs].sort((a: any, b: any) => (a.weekNumber ?? 0) - (b.weekNumber ?? 0));
    currentStub = sorted[sorted.length - 1];
    historyStubs = sorted.slice(0, sorted.length - 1);
    console.log(` ✓  current: ${currentStub.sessionLabel}${historyStubs.length ? `, ${historyStubs.length} historical` : ''}`);

    // 3. Fetch full session details
    process.stdout.write(`  Session details...`);
    [currentSession, ...historySessions] = await Promise.all(
      [currentStub, ...historyStubs].map((s: any) =>
        gql(GET_SESSION, { id: s.id }).then((d: any) => d.getSession)
      )
    );
    console.log(' ✓');
  }

  const ppq = currentSession?.assessments?.items?.find((a: any) => a.type === 'PPQ');
  const allCcss: string[] = [
    ...new Set([
      ...(ppq?.ccssStandards ?? []),
      ...(currentSession?.ccssStandards ?? []),
    ])
  ].filter(Boolean);

  if (!allCcss.length) {
    console.log(`  ✗ No CCSS standards found — skipping`);
    return;
  }

  // 4. Learning science data
  //
  // This previously swallowed every failure with `.catch(() => ({ standards: [] }))`,
  // which is how a 404, three unresolved endpoint secrets and two 403s in May 2026
  // were recorded downstream as sessions that merely "had no learning science
  // context". A failed call and an empty result are different things and must stay
  // distinguishable.
  const capture: Capture = CAPTURE_ENABLED
    ? new RunCapture({
        classroomId: classroom.id,
        classroomName: classroom.classroomName ?? classroom.name ?? classroom.id,
        sessionId: currentStub.id,
        sessionLabel: currentStub.sessionLabel ?? `W${currentStub.weekNumber}`,
        amplifyEnv: AMPLIFY_ENV,
        condition: CONDITION,
        version: VERSION,
      })
    : new NoopCapture();

  // Graph replay: the fixture stores the RAW Learning Commons response, so it can be
  // re-normalized with the current normalizer and yields the full modern field set.
  // Replaying removes the live API as a source of run-to-run variance, which matters
  // when the effect being measured is smaller than the noise floor.
  let learningScienceData: { standards: any[] };
  let unmatched: string[] = [];

  if (fixture && GRAPH_SOURCE === 'fixture') {
    const standards = await normalizeRawGraphItems(fixture.rawGraphItems);
    learningScienceData = { standards };
    console.log(`  Learning science (replayed from fixture) ✓  (${standards.length} standards)`);
    capture.recordCall(
      'graph-replay',
      { source: 'fixture', fixtureId: fixture.id, ccss: allCcss },
      { ok: true, matched: standards.length > 0, standards },
    );
  } else {
    process.stdout.write(`  Learning science (${allCcss.join(', ')})...`);
    const lsResults = await Promise.all(
      allCcss.map(async (ccss: string) => {
        const input = { ccss, sessionId: currentStub.id, trace: WANT_TRACE };
        const raw = await invokeLambda(`microcoachv2GetLearningScience-${AMPLIFY_ENV}`, { input });
        const parsed = parseJson(raw);
        capture.recordCall(`graph-${ccss.replace(/[^A-Za-z0-9.]/g, '')}`, input, parsed);
        if (parsed?.ok === false) {
          throw new Error(
            `Knowledge graph call failed for ${ccss}: ${parsed?.error?.message ?? 'unknown error'}`
          );
        }
        return { ccss, parsed };
      })
    );

    unmatched = lsResults.filter((r) => !(r.parsed?.standards?.length > 0)).map((r) => r.ccss);
    learningScienceData = {
      standards: lsResults.flatMap((r: any) => r.parsed?.standards ?? []),
    };
    console.log(` ✓  (${learningScienceData.standards.length} standards)`);
  }

  if (unmatched.length) {
    // Not fatal — the graph genuinely has no entry for some codes — but it must be
    // visible, because it silently changes what every downstream prompt receives.
    console.warn(`  ⚠ [LS] no graph match for: ${unmatched.join(', ')}`);
  }
  console.log(`  [LS] standards returned: ${learningScienceData.standards.length}`);
  for (const s of learningScienceData.standards) {
    console.log(`  [LS]   ${s.code}: ${s.prerequisiteStandards?.length ?? 0} prereqs, ${s.futureDependentStandards?.length ?? 0} future`);
    if (s.prerequisiteStandards?.length) console.log(`  [LS]     prereqs:`, s.prerequisiteStandards.map((r: any) => r.code));
    if (s.futureDependentStandards?.length) console.log(`  [LS]     future:`, s.futureDependentStandards.map((r: any) => r.code));
  }

  // 4b. Student responses — confidence stats + PPQ enrichment
  let augmentedPpq = ppq;
  let studentResponses: any[] = [];
  if (ppq?.id) {
    process.stdout.write(`  Student responses...`);
    try {
      const srData = fixture
        ? { studentResponsesByAssessmentId: { items: fixture.studentResponses } }
        : await gql(STUDENT_RESPONSES_BY_ASSESSMENT, { assessmentId: ppq.id });
      studentResponses = srData?.studentResponsesByAssessmentId?.items ?? [];
      const hasConfidence = studentResponses.some((sr: any) =>
        (sr.questionResponses ?? []).some((qr: any) => qr.confidence != null));
      if (hasConfidence) {
        const confidenceStats = computeConfidenceStats(studentResponses, ppq.questions ?? []);
        augmentedPpq = { ...ppq, confidenceStats };
        console.log(` ✓  (${studentResponses.length}, with confidence)`);
      } else {
        console.log(` ✓  (${studentResponses.length}, no confidence)`);
      }
    } catch (err) {
      console.log(` ✗ ${err} — continuing`);
    }
  }

  const studentNameMap = new Map<string, string>();
  for (const s of (classroom.students?.items ?? [])) {
    if (s.id && s.name) studentNameMap.set(s.id, s.name);
  }
  const wrongAnswerDist = computeWrongAnswerDist(studentResponses);

  // The snapshot is the unmasked, undeduplicated payload and stays that way —
  // graph-derived rubric rows score against it, so trimming it here would make a
  // withheld condition score zero by construction. `injected` is what every prompt
  // from here on receives, GenMisconception included, so the ablation conditions
  // apply to it too.
  //
  // Dedup runs before masking: the graph repeats the same LVN factors and
  // strategies (by id) under every standard in the session, and each prompt that
  // takes the full payload paid for every copy. Later occurrences become
  // `seeAbove` stubs; the formatters render those as one line.
  capture.writeSnapshot(learningScienceData);
  const { standards: dedupedStandards, removed: graphDedup } = dedupeGraph(learningScienceData.standards);
  console.log(
    `  [LS] dedup: ${graphDedup.factors} factors, ${graphDedup.strategies} strategies, ` +
    `${graphDedup.learnerModels} learner models, ${graphDedup.interactsWith} interactsWith collapsed · ` +
    `${Math.round(graphDedup.bytesBefore / 1024)} KB → ${Math.round(graphDedup.bytesAfter / 1024)} KB`,
  );
  const injected = {
    standards: dedupedStandards.map((s: KgQueryType) => maskQuery(s, CONDITION)),
  };
  capture.writeInjected(injected);

  // 4c. Misconception extraction from the questions themselves. The pilot documents
  //     carried a teacher-authored Distractors column naming the error behind each
  //     wrong option; new documents do not, so the mapping has to be generated. Its
  //     output is the misconception list every later stage works from. Only the
  //     eval fixtures carry `answerChoices` today (GET_SESSION does not select it),
  //     so CLI mode produces no misconceptions and stops after this step.
  let genMisconceptions: any[] = [];
  const withChoices = (augmentedPpq?.questions ?? []).filter((q: any) => (q.answerChoices ?? []).length);
  if (withChoices.length) {
    const genInput = {
      questions: JSON.stringify(withChoices.map((q: any) => ({
        questionNumber: q.questionNumber,
        // Per-question codes are blank in the pilot fixtures; fall back to the session's.
        ccssStandard: q.ccssStandard || allCcss.join(', '),
        correctAnswer: q.correctAnswer ?? null,
        classPercentCorrect: q.classPercentCorrect ?? null,
        questionText: q.questionText ?? null,
        answerChoices: (q.answerChoices ?? []).map((o: any) => ({
          letter: o.letter,
          isCorrect: o.isCorrect ?? false,
          content: o.content ?? null,
          studentCount: wrongAnswerDist[q.questionNumber]?.[String(o.letter).toUpperCase()] ?? 0,
        })),
      }))),
      context: JSON.stringify({ subject: classroom.subject, ccssStandards: allCcss }),
      learningScienceData: JSON.stringify(injected),
      trace: WANT_TRACE,
    };
    process.stdout.write(`  Misconception extraction over ${withChoices.length} question(s)...`);
    try {
      const raw = await invokeLambda(`microcoachv2LLMGenMisconception-${AMPLIFY_ENV}`, { input: genInput });
      const parsed = parseJson(raw);
      capture.recordCall('gen-misconception', genInput, parsed);
      if (parsed?.ok === false) {
        console.log(` ✗ ${parsed?.error?.message ?? 'unknown error'}`);
      } else {
        genMisconceptions = parsed?.misconceptions ?? [];
        console.log(` ✓  ${genMisconceptions.length} misconception(s)`);
      }
    } catch (err) {
      console.log(` ✗ ${err}`);
    }
  }

  // Reach is counted here from the response rows, not estimated by a model, and
  // handed to the need stage as a given.
  //
  // `ccssStandard` decides the misconception's progression score, so where it comes
  // from matters and is recorded. Preference order: the most frequent code across
  // the misconception's linked questions; then the standard GenMisconception chose
  // from the session's list; then the first session code. Assessment Matrix uploads
  // carry no per-question codes (upload.ts leaves them blank), which is why the
  // second source exists — without it every misconception inherited the same
  // standard and the progression criterion scored identically for all of them.
  const questionStandard = new Map<number, string>(
    (ppq?.questions ?? []).map((q: any) => [q.questionNumber, q.ccssStandard || '']),
  );
  genMisconceptions = genMisconceptions.map((m: any) => {
    const reach = computeMisconceptionReach(m.wrongAnswers, studentResponses);
    const votes = new Map<string, number>();
    for (const w of m.wrongAnswers ?? []) {
      const code = questionStandard.get(w.questionNumber);
      if (code) votes.set(code, (votes.get(code) ?? 0) + 1);
    }
    const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length > 1) console.log(`  [4c] "${m.title}" spans ${ranked.map(([c, n]) => `${c}×${n}`).join(', ')} — using ${ranked[0][0]}`);

    let ccssStandard: string | null;
    let standardSource: 'question' | 'model' | 'fallback';
    if (ranked.length) {
      ccssStandard = ranked[0][0];
      standardSource = 'question';
    } else if (m.ccssStandard) {
      ccssStandard = m.ccssStandard;
      standardSource = 'model';
    } else {
      ccssStandard = allCcss[0] ?? null;
      standardSource = 'fallback';
    }
    return {
      ...m, ccssStandard, standardSource,
      studentCount: reach.studentCount,
      studentPercent: reach.studentPercent,
      meanConfidence: reach.meanConfidence,
      linkedResponses: reach.linkedResponses,
    };
  });

  // 4d. Score and rank on the Wave 2 Misconception Rubric (microcoachv2ScoresCalc —
  //     misconceptionRubric.json is the rubric). Frequency, confidence and reach are
  //     the measured inputs from above; the lambda judges Conceptual Depth, bands,
  //     sums and ranks. Rank 1 is the Recommended Focus; only the `retained` set
  //     (rubric cap) goes on to needs, templates and activities. Dropped ones keep
  //     their scores and rejoin the output at the end with no need or activities.
  let rubricVersion: string | null = null;
  let droppedMisconceptions: any[] = [];
  if (genMisconceptions.length) {
    const scoreInput = {
      misconceptions: JSON.stringify(genMisconceptions.map((m: any) => ({
        title: m.title,
        description: m.description ?? null,
        learningScienceConnection: m.learningScienceConnection ?? null,
        ccssStandard: m.ccssStandard ?? null,
        studentPercent: m.studentPercent ?? null,
        meanConfidence: m.meanConfidence ?? null,
      }))),
      learningScienceData: JSON.stringify(injected),
      trace: WANT_TRACE,
    };
    process.stdout.write(`  Rubric scoring for ${genMisconceptions.length} misconception(s)...`);
    const scoreRaw = await invokeLambda(`microcoachv2ScoresCalc-${AMPLIFY_ENV}`, { input: scoreInput });
    const scoreOut = parseJson(scoreRaw);
    capture.recordCall('rubric-score', scoreInput, scoreOut);
    if (scoreOut?.ok === false) {
      throw new Error(`Rubric scoring failed: ${scoreOut?.error?.message ?? 'unknown error'}`);
    }
    rubricVersion = scoreOut?.rubricVersion ?? null;
    const scoredByTitle = new Map<string, any>((scoreOut?.scored ?? []).map((x: any) => [String(x.title ?? '').trim(), x]));
    genMisconceptions = genMisconceptions.map((m: any) => {
      const sc = scoredByTitle.get(String(m.title ?? '').trim());
      if (!sc) return { ...m, rubric: null, priorityRank: null, isRecommendedFocus: false, isHighestFrequency: false, retained: false };
      return {
        ...m,
        rubric: {
          version: rubricVersion,
          scores: sc.scores,
          // Each metric's contribution after its weight, so a reader can reconcile
          // the 0–3 scores against the weighted total without knowing the weights.
          weighted: sc.weighted ?? null,
          total: sc.total,
          maxPossible: sc.maxPossible,
          normalized: sc.normalized,
          missing: sc.missing ?? [],
          inputs: sc.inputs ?? null,
          conceptualDepthWhy: sc.conceptualDepthWhy ?? null,
          // Each depth call's judgment and reason; the score uses the middle one.
          conceptualDepthSamples: sc.conceptualDepthSamples ?? null,
          conceptualDepthSampleWhys: sc.conceptualDepthSampleWhys ?? null,
          conceptualDepthSpread: sc.conceptualDepthSpread ?? null,
          depthDisagreement: sc.depthDisagreement === true,
        },
        priorityRank: sc.priorityRank,
        isRecommendedFocus: sc.isRecommendedFocus === true,
        isHighestFrequency: sc.isHighestFrequency === true,
        retained: sc.retained === true,
      };
    });
    genMisconceptions.sort((a: any, b: any) => (a.priorityRank ?? Infinity) - (b.priorityRank ?? Infinity));
    droppedMisconceptions = genMisconceptions.filter((m: any) => !m.retained);
    genMisconceptions = genMisconceptions.filter((m: any) => m.retained);
    const focus = genMisconceptions.find((m: any) => m.isRecommendedFocus);
    console.log(` ✓  ${genMisconceptions.length} retained, ${droppedMisconceptions.length} dropped · focus: ${focus?.title ?? '—'}`);
    for (const m of [...genMisconceptions, ...droppedMisconceptions]) {
      const r = m.rubric;
      const cells = r ? Object.entries(r.scores).map(([k, v]) => `${k.replace(/[a-z]/g, '')}${v ?? '–'}`).join(' ') : 'unscored';
      console.log(`    #${m.priorityRank ?? '?'} ${m.title} — ${r ? `${r.total}/${r.maxPossible}` : ''} (${cells})${m.isRecommendedFocus ? ' ★' : ''}${m.isHighestFrequency ? ' ◆ highest frequency' : ''}${m.retained ? '' : ' (dropped)'}`);
    }
  }

  // 5. Instructional need — one call over the retained misconceptions from 4d.
  //    Rank and Conceptual Depth arrive as givens; the call writes the need and the
  //    rationale prose behind it.
  let misconceptions: any[] = [];
  // Misconceptions the need model returned nothing for — recorded in the manifest
  // because such an item reaches the output with no rank and no templates.
  let instructionalNeedsMissing: Array<{ title: string; position: number }> = [];
  if (!genMisconceptions.length) {
    console.log('  Instructional need: no misconceptions from 4c — skipping');
  } else {
  process.stdout.write(`  Instructional need for ${genMisconceptions.length} misconception(s)...`);
  const needInput = {
    misconceptions: JSON.stringify(genMisconceptions),
    classroomData: JSON.stringify({
      classroom,
      currentSession,
      sessionHistory: historySessions,
      ppq: augmentedPpq,
      wrongAnswerDist,
    }),
    learningScienceData: JSON.stringify(injected),
    trace: WANT_TRACE,
  };
  const needResult = await invokeLambda(`microcoachv2LLMGenInstrNeed-${AMPLIFY_ENV}`, { input: needInput });
  const needOut = parseJson(needResult);
  capture.recordCall('instructional-need', needInput, needOut);
  if (needOut?.ok === false) {
    throw new Error(`Instructional need failed: ${needOut?.error?.message ?? 'unknown error'}`);
  }
  // Join the needs back onto the 4c list by position, falling back to exact title.
  const needByTitle = new Map<string, any>((needOut?.needs ?? []).map((n: any) => [String(n.title ?? '').trim(), n]));
  misconceptions = genMisconceptions.map((m: any, i: number) => {
    const n = needOut?.needs?.[i]?.title === m.title ? needOut.needs[i] : needByTitle.get(String(m.title ?? '').trim());
    return n ? { ...m, instructionalNeed: n.instructionalNeed, rationale: n.rationale, skillNames: n.skillNames ?? [] } : m;
  });
  console.log(` ✓  need on ${misconceptions.filter((m: any) => m.instructionalNeed).length}/${misconceptions.length}${needOut?.rejected?.length ? ` (${needOut.rejected.length} rejected)` : ''}${needOut?.missing?.length ? ` (${needOut.missing.length} missing)` : ''}`);
  instructionalNeedsMissing = needOut?.missing ?? [];
  if (instructionalNeedsMissing.length) {
    // A misconception with no need has no rank and no templates; it must not pass silently.
    console.warn(`  ⚠ no instructional need returned for: ${instructionalNeedsMissing.map((x) => `#${x.position} ${x.title}`).join('; ')}`);
  }
  }
  const instructionalNeedsGenerated = misconceptions.filter((m: any) => m.instructionalNeed?.text?.trim()).length;

  // The need must say what students need to understand, not what the teacher or
  // students do — that is decided at template selection and activity generation.
  // Flagged per run rather than reviewed by eye, so a regression here is visible.
  const needSeparation = checkNeedSeparation(misconceptions);
  if (needSeparation.flagged.length) {
    console.warn(`  ⚠ ${needSeparation.flagged.length}/${needSeparation.checked} instructional need(s) prescribe an activity:`);
    for (const f of needSeparation.flagged) console.warn(`      ${f.title} → ${f.hits.join(', ')}`);
  }

  // 5d. Template selection — one call over every need, top two activity templates
  //     each. The library render sits first in that prompt so it is cache-eligible;
  //     `cachedPromptTokens` in the manifest is the check that it landed. RightOn!
  //     is only selectable when a game catalog is passed; none is today.
  let templatesSelected = 0;
  let selectCachedPromptTokens: number | null = null;
  // Set when template selection fails: every activity depends on it (v49 hung here
  // and finished with 0 activities and no failure recorded).
  let selectTemplateFailed: string | null = null;
  const withNeeds = misconceptions.filter((m: any) => m.instructionalNeed?.text?.trim());
  if (withNeeds.length) {
    const selectInput = {
      needs: JSON.stringify(withNeeds),
      classroomData: JSON.stringify({ classroom, ppq: augmentedPpq, wrongAnswerDist }),
      assessmentType: 'multiple_choice',
      trace: WANT_TRACE,
      ...(WANT_TRACE && fixture && { debugStream: true, debugStreamRetries: 2 }),
    };
    process.stdout.write(`  Template selection for ${withNeeds.length} need(s)...`);
    capture.saveInput('select-template', selectInput);
    try {
      const raw = await invokeLambda(`microcoachv2LLMSelectTemplate-${AMPLIFY_ENV}`, { input: selectInput });
      const parsed = parseJson(raw);
      capture.recordCall('select-template', selectInput, parsed);
      if (parsed?.ok === false) {
        selectTemplateFailed = String(parsed?.error?.message ?? 'unknown error').slice(0, 300);
        console.log(` ✗ ${parsed?.error?.message ?? 'unknown error'}`);
      } else {
        const byTitle = new Map<string, any>((parsed?.selections ?? []).map((x: any) => [String(x.title ?? '').trim(), x]));
        misconceptions = misconceptions.map((m: any) => {
          const sel = byTitle.get(String(m.title ?? '').trim());
          if (!sel) return m;
          templatesSelected += 1;
          return { ...m, selectedTemplates: sel };
        });
        selectCachedPromptTokens = parsed?._trace?.usage?.prompt_tokens_details?.cached_tokens ?? null;
        console.log(` ✓  ${templatesSelected}/${withNeeds.length} selected${selectCachedPromptTokens != null ? ` · cached prompt tokens ${selectCachedPromptTokens}` : ''}${parsed?.rejected?.length ? ` (${parsed.rejected.length} rejected)` : ''}`);
      }
    } catch (err) {
      selectTemplateFailed = String(err).slice(0, 300);
      console.log(` ✗ ${err}`);
    }
    if (selectTemplateFailed) {
      console.error(`\n✗ TEMPLATE SELECTION FAILED, so no activities will be generated: ${selectTemplateFailed}`);
    }
  }

  // 5c. Per-misconception extras
  const ppqQs = (ppq?.questions ?? []).map((q: any) => ({
    questionNumber: q.questionNumber,
    correctAnswer: q.correctAnswer ?? null,
    classPercentCorrect: q.classPercentCorrect ?? null,
  }));
  // Student counts per wrong option, so the most-chosen one can be named as the
  // misconception's headline evidence.
  const optionCounts = new Map<string, number>();
  for (const q of ppq?.questions ?? []) {
    for (const o of q.answerChoices ?? []) {
      if (!o?.isCorrect) optionCounts.set(`Q${q.questionNumber}${o.letter}`, o.studentCount ?? 0);
    }
  }

  const misconceptionExtras = misconceptions.map((m: any) => {
    // The linked wrong answers say which questions surface this misconception.
    const qNums = [...new Set<number>((m.wrongAnswers ?? []).map((w: any) => w.questionNumber))].sort((a, b) => a - b);

    // GenMisconception now returns an explanation per linked option, which is the
    // shape `wrongAnswerExplanations` has always declared (and validate.ts has always
    // asserted) but nothing filled. Options whose explanation came back empty are
    // left out rather than carried as blank rows.
    const wrongAnswerExplanations = (m.wrongAnswers ?? [])
      .filter((w: any) => String(w?.explanation ?? '').trim())
      .map((w: any) => ({
        answer: `Q${w.questionNumber}${w.letter}`,
        explanation: String(w.explanation).trim(),
      }));

    // `evidence.mostCommonError` is asserted by validate.ts and has been null on every
    // generated misconception. The most-chosen linked option is the natural answer:
    // it is the error the largest number of these students actually made.
    const ranked = [...(m.wrongAnswers ?? [])]
      .map((w: any) => ({ ref: `Q${w.questionNumber}${w.letter}`, explanation: String(w?.explanation ?? '').trim() }))
      .filter((w) => w.explanation)
      .sort((a, b) => (optionCounts.get(b.ref) ?? 0) - (optionCounts.get(a.ref) ?? 0));
    const evidence = ranked.length
      ? { ...(m.evidence ?? {}), mostCommonError: ranked[0].explanation }
      : m.evidence ?? null;

    return {
      ppqQuestions: ppqQs,
      studentGroups: getStudentGroups(studentResponses, qNums, studentNameMap),
      studentData: getStudentPerformanceData(studentResponses, qNums, studentNameMap),
      wrongAnswerExplanations,
      correctAnswerSolution: m.correctAnswerSolution ?? [],
      evidence,
    };
  });

  // 6. Generate next step activities
  // `grade` is deliberately excluded — see microcoachv2LLMGenInstrNeed. The CCSS codes
  // carry grade already, and the classroom field was unvalidated free text.
  const classroomContext = { subject: classroom.subject, cohortSize: classroom.cohortSize };

  // 6. Generate activities — one per selected template.
  //
  // Wave 1 generated two activities per misconception by FORMAT (whole class, split
  // class) and invented a structure for each, with a planning call beforehand to keep
  // those structures varied. Wave 2 inverts that: the template is chosen upstream on
  // instructional fit, and generation infills it. So variety comes from the templates
  // and the loop runs over the picks, not over formats — which is also what the doc
  // asks for, two activity options per misconception using different templates where
  // the fit allows.
  //
  // A misconception whose templates all missed the fit threshold gets no activities.
  // That is the intended outcome of the no-strong-fit rule, not a failure, so it is
  // counted rather than hidden.
  let misconceptionsWithoutActivities = 0;
  // Picks whose activity never came back. Unlike the count above, this is a failure.
  const activitiesFailed: Array<{ misconception: string; templateId: string; error: string }> = [];
  const activitiesPerGroup: any[][] = ANALYSIS_ONLY ? misconceptions.map(() => []) : await Promise.all(
    misconceptions.map(async (m: any, i: number) => {
      const selected: any[] = m.selectedTemplates?.picks ?? [];
      const picks: any[] = PIN_TEMPLATE && selected.length
        ? [
          selected.find((p: any) => p.templateId === PIN_TEMPLATE) ?? {
            templateId: PIN_TEMPLATE,
            instructionalFit: null,
            instructionalApproach: null,
            studentsDo: null,
            rationale: `Pinned with --pin-template for a diagnostic run, not chosen by template selection.`,
            distinctFrom: null,
          },
          ...selected.filter((p: any) => p.templateId !== PIN_TEMPLATE).slice(0, 1),
        ]
        : selected;
      if (!picks.length) {
        misconceptionsWithoutActivities += 1;
        console.log(`  Next steps [${i + 1}/${misconceptions.length}]: ${m.title}... — no template cleared the fit threshold, no activities`);
        return [];
      }
      process.stdout.write(`  Next steps [${i + 1}/${misconceptions.length}]: ${m.title}...`);
      const relevant = nextStepExamples.filter(
        (ex: any) =>
          !ex.ccssStandards?.length ||
          ex.ccssStandards.some(
            (s: string) => s === m.ccssStandard || s.startsWith(m.ccssStandard?.split('.')[0])
          )
      );
      const baseInput = {
        misconception: JSON.stringify(m),
        learningScienceData: JSON.stringify(injected),
        classroomContext: JSON.stringify(classroomContext),
        ...(relevant.length > 0 && { contextData: JSON.stringify(relevant) }),
      };
      // The linked questions with their options and how many students chose each:
      // the multiple-choice evidence the activity and its discussion are built from.
      const linkedNumbers = new Set<number>((m.wrongAnswers ?? []).map((w: any) => Number(w.questionNumber)));
      const evidence = {
        questions: (augmentedPpq?.questions ?? [])
          .filter((q: any) => linkedNumbers.has(Number(q.questionNumber)))
          .map((q: any) => ({
            questionNumber: q.questionNumber,
            questionText: q.questionText ?? null,
            correctAnswer: q.correctAnswer ?? null,
            answerChoices: (q.answerChoices ?? []).map((o: any) => ({
              letter: o.letter,
              content: o.content ?? null,
              isCorrect: o.isCorrect ?? false,
              studentCount: wrongAnswerDist[q.questionNumber]?.[String(o.letter).toUpperCase()] ?? null,
            })),
          })),
      };
      const resultList: any[] = [];

      // Sequential rather than parallel within a misconception: the calls share a
      // prompt prefix so the second benefits from the cache, and the second is told
      // the problems the first already uses so it can work with different ones.
      for (const pick of picks) {
        try {
          // The other pick for this need, so each activity is built to differ from it.
          const sibling = picks.find((p: any) => p !== pick);
          const siblingProblems = resultList.flatMap((r: any) => studentFacingProblems(r?.content));
          const activityInput = {
            ...baseInput,
            selectedTemplate: JSON.stringify(pick),
            ...(sibling && { siblingPick: JSON.stringify(sibling) }),
            ...(siblingProblems.length && { siblingProblems: JSON.stringify(siblingProblems) }),
            evidence: JSON.stringify(evidence),
            trace: WANT_TRACE,
            // Eval runs only: stream and log, so a call that doesn't return can be
            // told apart as a stall or a runaway. Fixture data, so logging text is fine.
            ...(WANT_TRACE && fixture && { debugStream: true, debugStreamRetries: 2 }),
          };
          const raw = await invokeLambda(`microcoachv2NextStepOption-${AMPLIFY_ENV}`, { input: activityInput });
          const parsed = parseJson(raw);
          capture.recordCall(`activity-${i + 1}-${pick.templateId}`, activityInput, parsed);
          resultList.push({ ...parsed, templateId: pick.templateId });
        } catch (err) {
          console.error(`\n    ✗ ${pick.templateId}: ${err}`);
          activitiesFailed.push({ misconception: m.title, templateId: pick.templateId, error: String(err).slice(0, 300) });
        }
      }

      console.log(` ✓  ${resultList.length} activities`);
      return resultList;
    })
  );

  // 7. Build + save
  // `injected`, not the snapshot: output.json is the artifact under test and must
  // reflect what the pipeline actually had. Scoring reads ground truth from
  // kg-snapshot.json separately.
  // Misconceptions the rubric cap dropped rejoin here, after the retained set, so
  // they land in output.json with their scores and rank but no need, templates or
  // activities (buildNextSteps defaults the positional extras/activities to empty).
  misconceptions = [...misconceptions, ...droppedMisconceptions];
  const nextSteps = buildNextSteps(misconceptions, activitiesPerGroup, ppq?.questions, injected, misconceptionExtras, studentResponses);
  if (fixture) {
    // Fixture runs never write session data. The pilot sessions are a measurement substrate, and
    // writing generated output back would overwrite the very records the fixture was
    // extracted from. Everything lands in the run directory instead.
    console.log(`  Fixture run — no session writes (output captured to disk, then published to the preview table)`);
  } else {
    process.stdout.write(`  Saving ${nextSteps.length} next steps to session ${currentStub.id}...`);
    await gql(UPDATE_SESSION, {
      input: {
        id: currentStub.id,
        pregeneratedNextSteps: JSON.stringify(nextSteps),
        status: 'generated',
      },
    });
    console.log(' ✓');

    // Write the computed counts back onto the Misconception rows. These columns have
    // existed since the model was defined and were never populated, which is why the
    // UI's intervention cards have always read zero. `sourceMisconceptionId` is the
    // join key; a next step the model reported as genuinely new has none and is
    // skipped rather than guessed at.
    const withCounts = nextSteps.filter(
      (n: any) => n.sourceMisconceptionId && n.studentCount != null,
    );
    if (withCounts.length) {
      process.stdout.write(`  Updating student counts on ${withCounts.length} misconception(s)...`);
      for (const n of withCounts) {
        await gql(UPDATE_MISCONCEPTION, {
          input: {
            id: n.sourceMisconceptionId,
            studentCount: n.studentCount,
            studentPercent: n.studentPercent,
          },
        });
      }
      console.log(' ✓');
    }

    process.stdout.write(`  Setting currentWeek to ${currentStub.weekNumber}...`);
    await gql(UPDATE_CLASSROOM_WEEK, { input: { id: classroom.id, currentWeek: currentStub.weekNumber } });
    console.log(' ✓');
  }

  // 8. Capture — the run directory on disk, then (eval mode only) one row in the
  //    TEMPORARY MicroCoachPipelineRun table so /preview can load it.
  capture.writeOutput(nextSteps);
  const manifest = capture.finish({
    ccssRequested: allCcss,
    ccssUnmatched: unmatched,
    graphStandardsReturned: learningScienceData.standards.length,
    // What dedupeGraph collapsed before masking. A run whose prompts carried the
    // repeated LVN blocks is not comparable to one whose prompts carried stubs.
    graphDedup,
    // Scale of the analysis, so a reader can weigh the output counts against the input.
    questionCount: (ppq?.questions ?? []).length,
    distractorCount: (ppq?.questions ?? []).reduce(
      (n: number, q: any) => n + (q.answerChoices ?? []).filter((o: any) => !o.isCorrect).length, 0,
    ),
    distractorsLinked: new Set(
      misconceptions.flatMap((m: any) => (m.wrongAnswers ?? []).map((w: any) => `${w.questionNumber}:${String(w.letter).toUpperCase()}`)),
    ).size,
    studentCount: studentResponses.length,
    misconceptionCount: misconceptions.length,
    activityCount: activitiesPerGroup.reduce((n: number, g: any[]) => n + g.length, 0),
    instructionalNeedsGenerated,
    instructionalNeedsMissing,
    // Needs that read like an activity recommendation. Surface pattern, so this is
    // a review flag, not proof; 0 is the intended state.
    needSeparationFlags: needSeparation.flagged,
    needSeparationChecked: needSeparation.checked,
    stoppedAfter: ANALYSIS_ONLY ? 'analysis' : null,
    pinnedTemplate: PIN_TEMPLATE,
    // Diagnostic, not a correction: when the analysis stage emits a code the graph
    // does not carry, the generation stage silently loses all graph context.
    targetStandardMatched: misconceptions.filter(
      (m: any) => matchStandard(m.ccssStandard, learningScienceData.standards).standard != null,
    ).length,
    // How many of those matched only on the spelling-independent key. Non-zero is
    // fine — it means the assessment and the graph disagree on how to write a code —
    // but it is worth seeing, because an exact-only match silently scored zero here.
    targetStandardMatchedByCanonical: misconceptions.filter(
      (m: any) => matchStandard(m.ccssStandard, learningScienceData.standards).matchedBy === 'canonical',
    ).length,
    // Misconceptions now originate in GenMisconception (4c); how many of them got
    // a need back from 5 is the join-health counter.
    misconceptionsFromGen: genMisconceptions.length + droppedMisconceptions.length,
    // Where each misconception's standard came from. `fallback` means every
    // misconception inherited the same code, which makes the progression criterion
    // score identically for all of them — worth seeing rather than inferring.
    standardSourceCounts: [...genMisconceptions, ...droppedMisconceptions].reduce(
      (acc: Record<string, number>, m: any) => {
        const k = m.standardSource ?? 'unknown';
        acc[k] = (acc[k] ?? 0) + 1;
        return acc;
      },
      {},
    ),
    // Rubric stage (4d): which rubric ran, what it picked, and how many it dropped.
    rubricVersion,
    recommendedFocus: nextSteps.find((n: any) => n.isRecommendedFocus)?.title ?? null,
    highestFrequency: nextSteps.find((n: any) => n.isHighestFrequency)?.title ?? null,
    // Misconceptions whose depth calls were far apart (rubric llm.disagreementSpread),
    // carried forward or not. Recorded, not scored.
    depthDisagreements: nextSteps
      .filter((n: any) => n.rubric?.depthDisagreement === true)
      .map((n: any) => ({ title: n.title, samples: n.rubric.conceptualDepthSamples, retained: n.retained !== false })),
    misconceptionsRetained: genMisconceptions.length,
    misconceptionsDropped: droppedMisconceptions.length,
    // Template selection health: how many needs got two picks, and whether the
    // static library prefix was served from the prompt cache.
    templatesSelected,
    // No longer 2 × templatesSelected: a selection returns up to two picks, and
    // fewer when fewer clear the instructional-fit gate.
    templatePicks: misconceptions.reduce((n: number, m: any) => n + (m.selectedTemplates?.picks?.length ?? 0), 0),
    // Misconceptions that reached activity generation with no template to enact.
    misconceptionsWithoutActivities,
    activitiesFailed,
    selectTemplateFailed,
    // How often the pipeline declined to force a template. Non-zero is a valid
    // outcome, not a failure — the doc says not to pick a weak template to fill a slot.
    selectionsWithOnePick: misconceptions.filter((m: any) => m.selectedTemplates?.picks?.length === 1).length,
    selectionsWithNoFit: misconceptions.filter(
      (m: any) => m.selectedTemplates != null && m.selectedTemplates.picks?.length === 0,
    ).length,
    selectCachedPromptTokens,
    // A run where the wrong-answer refs never arrived is not comparable to one
    // where they did, so the counting chain's health goes in the manifest rather
    // than being inferred from output.json later.
    wrongAnswerLinked: nextSteps.filter((n: any) => n.linkStatus === 'linked').length,
    wrongAnswerRefs: nextSteps.reduce((n: number, s: any) => n + (s.wrongAnswers?.length ?? 0), 0),
    studentCountTotals: nextSteps.map((n: any) => ({
      id: n.id, title: n.title, studentCount: n.studentCount, studentPercent: n.studentPercent,
    })),
  });
  if (manifest) {
    const t = manifest.tokens;
    console.log(`  Captured → eval/runs/${manifest.runId}`);
    console.log(`    ${manifest.modelCalls} calls · ${t.total.toLocaleString()} tokens · models: ${manifest.models.join(', ')}`);
    console.log(`    targetStandard matched on ${manifest.targetStandardMatched}/${manifest.misconceptionCount} misconceptions`);
    console.log(`    rubric ${manifest.rubricVersion ?? '—'} · focus: ${manifest.recommendedFocus ?? '—'} · ${manifest.misconceptionsRetained} retained / ${manifest.misconceptionsDropped} dropped`);
    console.log(`    instructional need on ${manifest.instructionalNeedsGenerated}/${manifest.misconceptionCount} (${manifest.misconceptionsFromGen} from GenMisconception)`);
    console.log(`    wrong-answer refs on ${manifest.wrongAnswerLinked}/${manifest.misconceptionCount} (${manifest.wrongAnswerRefs} option refs)`);
    for (const s of manifest.studentCountTotals) {
      const n = s.studentCount == null ? 'not linked' : `${s.studentCount} students (${Math.round((s.studentPercent ?? 0) * 100)}%)`;
      console.log(`      ${s.title}: ${n}`);
    }
    if (activitiesFailed.length) {
      console.error(`\n✗ ${activitiesFailed.length} ACTIVITY(IES) NOT GENERATED: ${activitiesFailed.map((f) => `${f.templateId} for "${f.misconception}"`).join('; ')}. See manifest.json.`);
    }
    if (manifest.silentFallbacks.length) {
      console.log(`    ⚠ ${manifest.silentFallbacks.length} silent validator fallback(s) — see manifest.json`);
    }

    // 9. Publish — one row in the TEMPORARY MicroCoachPipelineRun table so /preview
    //    can load this run from the backend. Eval mode only by construction: the
    //    manifest is null under NoopCapture. The run directory is already on disk,
    //    so a failed publish is reported, not fatal.
    const outputJson = JSON.stringify(nextSteps);
    const outputKb = Math.round(Buffer.byteLength(outputJson) / 1024);
    if (outputKb > 350) {
      console.warn(`    ⚠ output is ${outputKb} KB — DynamoDB's item cap is 400 KB, the publish may be rejected`);
    }
    try {
      await gql(CREATE_PIPELINE_RUN, {
        input: {
          id: manifest.runId,
          classroomName: manifest.classroomName,
          sessionLabel: manifest.sessionLabel,
          condition: manifest.condition,
          version: manifest.version,
          gitSha: manifest.gitSha,
          amplifyEnv: manifest.amplifyEnv,
          startedAt: manifest.startedAt,
          misconceptionCount: manifest.misconceptionCount,
          manifest: JSON.stringify(manifest),
          output: outputJson,
        },
      });
      console.log(`  Published → MicroCoachPipelineRun ${manifest.runId}`);
    } catch (err) {
      console.warn(`  ⚠ Publish failed (run is still on disk): ${err}`);
    }
  }
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('=== Microcoach Next Step Generator ===\n');

  const gql: GqlFn = await createGqlClient();

  // ── Fixture mode ──────────────────────────────────────────────────────────
  // Runs against the four March 2026 pilot sessions held in eval/fixtures. Reads
  // no session data from DynamoDB and writes only to the TEMPORARY
  // MicroCoachPipelineRun table; the other remote calls are to the LLM Lambdas (and
  // the graph Lambda, unless --graph fixture is set).
  if (FIXTURE_ARG) {
    // Exactly one session per invocation. `yarn eval` decides which sessions run and
    // spawns one process each, so session selection lives there rather than in two
    // places that could disagree.
    const ids = [FIXTURE_ARG];
    console.log(`Fixture: ${FIXTURE_ARG}, graph=${GRAPH_SOURCE}, condition=${CONDITION}`);
    console.log('No session reads or writes will occur; the run is published to MicroCoachPipelineRun.\n');

    // Reference examples still come from the DB — they are shared library content,
    // not session data, and the pilot ran with whatever was there.
    process.stdout.write('Fetching next step examples...');
    const nextStepData = await gql(LIST_CONTEXT_DATA, {
      filter: { type: { eq: 'NEXT_STEP_LESSON' } },
      limit: 20,
    });
    const nextStepExamples: any[] = nextStepData.listContextData?.items ?? [];
    console.log(` ✓  ${nextStepExamples.length} examples\n`);

    for (const id of ids) {
      const fixture = loadFixture(id);
      console.log(`── ${fixture.classroom.classroomName} · fixture ${fixture.id} ──`);
      try {
        await processClassroom(gql, fixture.classroom, nextStepExamples, fixture);
      } catch (err) {
        console.error(`  ✗ Failed: ${err}`);
      }
      console.log();
    }
    console.log('=== Done ===');
    return;
  }

  // 1. Fetch all classrooms
  process.stdout.write('Fetching classrooms...');
  const classroomsData = await gql(LIST_CLASSROOMS);
  let classrooms: any[] = classroomsData.listClassrooms?.items ?? [];
  if (!classrooms.length) throw new Error('No classrooms found');
  console.log(` ✓  ${classrooms.length} classroom(s)`);

  // `--classroom <name-or-id>` runs one classroom instead of all of them. A full
  // sweep is ~50 model calls per classroom, so this keeps iteration cheap.
  const ci = process.argv.indexOf('--classroom');
  if (ci > -1 && process.argv[ci + 1]) {
    const want = process.argv[ci + 1].toLowerCase();
    const before = classrooms.length;
    classrooms = classrooms.filter(
      (c) => c.id === process.argv[ci + 1] || (c.classroomName ?? '').toLowerCase().includes(want)
    );
    if (!classrooms.length) {
      throw new Error(
        `No classroom matched "${process.argv[ci + 1]}". Available: ` +
          (classroomsData.listClassrooms?.items ?? []).map((c: any) => c.classroomName).join(', ')
      );
    }
    console.log(`  ↳ filtered to ${classrooms.length} of ${before}: ${classrooms.map((c: any) => c.classroomName).join(', ')}`);
  }

  // 2. Fetch shared next step examples once (used by all classrooms)
  process.stdout.write('Fetching next step examples...');
  const nextStepData = await gql(LIST_CONTEXT_DATA, {
    filter: { type: { eq: 'NEXT_STEP_LESSON' } },
    limit: 20,
  });
  const nextStepExamples: any[] = nextStepData.listContextData?.items ?? [];
  console.log(` ✓  ${nextStepExamples.length} examples\n`);

  // 3. Process each classroom sequentially
  for (const classroom of classrooms) {
    console.log(`── ${classroom.classroomName} ──`);
    try {
      await processClassroom(gql, classroom, nextStepExamples);
    } catch (err) {
      console.error(`  ✗ Failed: ${err}`);
    }
    console.log();
  }

  console.log('=== Done ===');
}

main().catch((err) => {
  console.error('\nFailed:', err);
  process.exit(1);
});
