import { IExampleStep, WorkStatus } from './PipelineModels';

/*
 * An activity's generated content (Wave 2 activity templates), stored in the
 * MicroCoachActivity row's `phases` AWSJSON. Everything that is fixed per
 * template (its name, instructional move and description) lives in
 * lib/activityTemplates instead; this is only what differs per activity.
 *
 * Generation order is need → takeaway → discussion questions + Watch for, so
 * the three discussion parts are written as one connected set; the page shows
 * them questions first and the takeaway last.
 */

export type GroupingKind = 'INDIVIDUAL' | 'PAIRS' | 'TWO_GROUPS' | 'WHOLE_CLASS';

export interface IRunStep {
  title: string;
  body: string;
  /**
   * The grouping for this step. Empty when it doesn't regroup (e.g. "Repeat
   * with other examples"); two entries are alternatives ("Pairs or Whole
   * Class"), for the teacher to choose between.
   */
  groupings: GroupingKind[];
  /**
   * Planned class minutes for the step (generated since 2026-10-19; the
   * `durations.facilitate` label is their sum). Absent on older activities.
   */
  minutes?: number;
}

/* ── Facilitate: one artifact per template ─────────────────────────────── */

/** Spot the Slip: worked solutions with a first point of breakdown. */
export interface ISpotTheSlipExample {
  /** The bare problem, shown on the example's tile. */
  problem: string;
  /** The full prompt, shown over the steps. */
  prompt: string;
  /** Teacher view only: the slip in a few words. */
  slip: string;
  /** The ERROR annotation marks the first invalid step; teacher view only. */
  steps: IExampleStep[];
  /** Teacher view only: what the slip led to. */
  finalOutcome: string;
}

export interface ISpotTheSlipFacilitate {
  type: 'INCORRECT_WORKED_EXAMPLES';
  examples: ISpotTheSlipExample[];
}

export type NoticeKind = 'PRESERVE' | 'REVISE';

/** My Favorite No: a response worth preserving and building on. */
export interface IFavoriteNoExample {
  problem: string;
  prompt: string;
  /** The student's work, line by line. `status` shows in teacher view only. */
  work: { text: string; status: WorkStatus }[];
  /** Teacher view: what the reasoning gets right, then what needs to change. */
  notice: { kind: NoticeKind; text: string }[];
  /** Teacher view: where the response came from and how to swap in a real one. */
  sourceNote: string;
}

export interface IFavoriteNoFacilitate {
  type: 'FAVORITE_NO';
  examples: IFavoriteNoExample[];
}

// SOLVE and GENERALIZE stay for activities generated before the per-step notes
// (qa2 MathDetectiveUpdates); new ones generate EXPLAIN_EVIDENCE.
export type DetectiveStageKind =
  | 'INVESTIGATE'
  | 'EXPLAIN_EVIDENCE'
  | 'REVISE_AND_CHECK'
  | 'SOLVE'
  | 'GENERALIZE';

export type DetectiveNoteKind = 'KEY_EVIDENCE' | 'SOUND_REASONING';

export interface IDetectiveWorkLine {
  text: string;
  status: WorkStatus;
  /** Teacher view only: the line carries a KEY_EVIDENCE note. */
  isEvidence?: boolean;
  /**
   * Teacher view only: the note beside the line, null when it has none. Absent
   * on older activities, whose teacher view shows right/wrong marks instead.
   */
  note?: { kind: DetectiveNoteKind; text: string } | null;
}

/** Math Detective: evidence of a deeper issue to investigate, revise and check. */
export interface IMathDetectiveExample {
  problem: string;
  prompt: string;
  /** The response in brief, one discrete move per line. */
  workSummary: IDetectiveWorkLine[];
  /** `ask` is student-facing; `answer` is teacher view only. */
  stages: { kind: DetectiveStageKind; ask: string; answer: string }[];
}

/** Activities with per-step teacher notes; older ones keep right/wrong marks. */
export const hasDetectiveNotes = (example: IMathDetectiveExample | undefined): boolean =>
  Boolean(example?.workSummary.some((line) => line.note !== undefined));

export interface IMathDetectiveFacilitate {
  type: 'MATH_DETECTIVE';
  /** Shown in both views. Absent on activities generated before issue #2848. */
  issue?: string;
  examples: IMathDetectiveExample[];
}

export type CompareVerdict = 'CORRECT' | 'INCORRECT' | 'STRONGER';
export type Tone = 'ERROR' | 'SUCCESS' | 'NEUTRAL';

export interface ICompareStrategy {
  label: string;
  /** Teacher view only. null when the verdict shouldn't be labelled. */
  verdict: CompareVerdict | null;
  /** `highlight` shows in teacher view only. */
  steps: { step: number; text: string; highlight: Exclude<Tone, 'NEUTRAL'> | null }[];
  /** Teacher view only. `heading` is e.g. "Why it works"; null for a single note. */
  notes: { heading: string | null; text: string; tone: Tone }[];
}

/**
 * The teacher view's order: the wrong approach leads. The student view keeps
 * the authored order, since a fixed position would give the answer away. Each
 * strategy keeps its own label, which the activity's text refers to.
 */
export const teacherStrategyOrder = (strategies: ICompareStrategy[]): ICompareStrategy[] =>
  [...strategies].sort(
    (a, b) => Number(b.verdict === 'INCORRECT') - Number(a.verdict === 'INCORRECT'),
  );

/** Compare the Thinking: two approaches with equal visual weight. */
export interface ICompareFacilitate {
  type: 'COMPARE_THE_THINKING';
  problem: string;
  comparison: 'CORRECT_VS_INCORRECT' | 'BOTH_CORRECT';
  strategies: ICompareStrategy[];
}

export type ClaimVerdict = 'TRUE' | 'FALSE' | 'CONDITIONAL';

/** Make Your Case: a claim to defend, challenge or refine. */
export interface IMakeYourCaseFacilitate {
  type: 'MAKE_YOUR_CASE';
  claim: string;
  /** Teacher view only. */
  resolution: { verdict: ClaimVerdict; why: string };
  /** Student view: what to do while building a case. */
  studentSteps: string[];
  /** Examples to bring in; `answer` is teacher view only. */
  examples: { prompt: string; answer: string }[];
  /** Teacher reference: substantive arguments on both sides. */
  arguments: { stance: 'SUPPORT' | 'CHALLENGE'; text: string }[];
  /**
   * The system the class works from, printed on both handouts as boundary
   * lines only. Absent on activities generated before it; null when the
   * activity needs no graph.
   */
  graph?: { expressions: string[] } | null;
}

export type IFacilitateContent =
  | ISpotTheSlipFacilitate
  | IFavoriteNoFacilitate
  | IMathDetectiveFacilitate
  | ICompareFacilitate
  | IMakeYourCaseFacilitate;

/* ── Closing discussion ────────────────────────────────────────────────── */

export interface IDiscussionQuestion {
  question: string;
  answer: string;
  /**
   * Planned minutes to run this question alone. The three are alternatives the
   * teacher picks from; `durations.discussion` is the longest. Absent on older
   * activities.
   */
  minutes?: number;
}

export interface IWatchFor {
  watchFor: string;
  tryAsking: string;
  howToRespond: string;
}

export interface IActivityContent {
  schemaVersion: 2;
  /** Why MicroCoach picked this activity for this need; complements the description. */
  whyThisActivity: string;
  /** classRange: the Dec 3 doc's timing range ('0–5 min' | '5–10 min' | '10–15 min'), derived
   * from the planned minutes; null when over 15, absent on activities generated before 2026-12-04. */
  durations: { beforeClass: string; facilitate: string; discussion: string; classRange?: string | null };
  beforeClass: { steps: string[]; groupingRationale: string };
  howToRun: IRunStep[];
  facilitate: IFacilitateContent;
  discussion: {
    /** Three alternatives; the teacher runs the one that fits. */
    questions: IDiscussionQuestion[];
    /** One to three: fewer strong sets over more weak ones. */
    watchFors: IWatchFor[];
    takeaway: string;
  };
}

export const ACTIVITY_CONTENT_VERSION = 2;

/** The parsed `phases`, when it holds this shape; null for anything older. */
export function toActivityContent(raw: unknown): IActivityContent | null {
  if (
    raw &&
    typeof raw === 'object' &&
    (raw as { schemaVersion?: unknown }).schemaVersion === ACTIVITY_CONTENT_VERSION
  ) {
    return raw as IActivityContent;
  }
  return null;
}
