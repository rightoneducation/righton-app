import { PublishStatus, SessionStatus } from '../AWSAPI';
import { IMicroCoachSession } from '../api/Models/IMicroCoachSession';
import { IFlowStep } from './PipelineModels';
import { Translate } from './activityMarks';
import { weekOf } from './weeks';

// Where a class stands in the coaching loop, read off its persisted session.
// Pure: the dashboard fetches, this decides.

export enum FlowStep {
  ASSESS = 'ASSESS',
  UNDERSTAND = 'UNDERSTAND',
  CHOOSE = 'CHOOSE',
  REASSESS = 'REASSESS',
  REFLECT = 'REFLECT',
  // Past the last step: every step reads COMPLETE.
  DONE = 'DONE',
}

export const FLOW_ORDER: FlowStep[] = [
  FlowStep.ASSESS,
  FlowStep.UNDERSTAND,
  FlowStep.CHOOSE,
  FlowStep.REASSESS,
  FlowStep.REFLECT,
];

/*
 * Picking a misconception on Review records it on the session
 * (selectedMisconceptionId), which moves the class from UNDERSTAND to CHOOSE;
 * saving a plan moves it on to REASSESS.
 *
 * Checked latest-signal-first, so a session that has moved on is placed by how
 * far it got, not by the first gap.
 */
/**
 * Generated results the reviewer hasn't published yet (/prepublishreview):
 * MIU 1's (UploadGenerate) or MIU 2's comparison (UploadIngest).
 * Only an explicit DRAFT holds them back: sessions from before the review step
 * have no publishStatus, and stay visible.
 */
export function isHeldForReview(session: IMicroCoachSession | null): boolean {
  return (
    session?.status === SessionStatus.GENERATED &&
    session.publishStatus === PublishStatus.DRAFT
  );
}

/** Where MIU 2 stands: not uploaded, with the pipeline or reviewer, or published. */
export enum Miu2State {
  NONE = 'NONE',
  ANALYZING = 'ANALYZING',
  READY = 'READY',
}

export function miu2State(session: IMicroCoachSession | null): Miu2State {
  // First: files uploaded again after results keep the old postPpqAssessmentId.
  if (session?.status === SessionStatus.REASSESS_INGESTED) return Miu2State.ANALYZING;
  if (!session?.postPpqAssessmentId) return Miu2State.NONE;
  return isHeldForReview(session) ? Miu2State.ANALYZING : Miu2State.READY;
}

// Steps MIU 2 opens whatever page the teacher is on: Reassess shows the files
// once they are uploaded, Reflect the results once they are published.
const isOpenedByMiu2 = (step: FlowStep, miu2: Miu2State) =>
  (step === FlowStep.REASSESS && miu2 !== Miu2State.NONE) ||
  (step === FlowStep.REFLECT && miu2 === Miu2State.READY);

export function deriveCurrentStep(
  session: IMicroCoachSession | null,
  // Whether a plan has been saved for this session (usePlanItems scopes its
  // items to the selected session).
  hasSavedPlan: boolean,
): FlowStep {
  if (!session || session.status === SessionStatus.DATA_INGESTED) {
    return FlowStep.ASSESS;
  }
  // Held for review reads as still waiting on the upload it came from: MIU 2's
  // results (postPpqAssessmentId is set) keep the class on Reassess, MIU 1's on
  // Assess. One publishStatus serves both because they're reviewed in turn —
  // MIU 2 can only follow an MIU 1 that was already published.
  if (isHeldForReview(session)) {
    return session.postPpqAssessmentId ? FlowStep.REASSESS : FlowStep.ASSESS;
  }
  if (session.status === SessionStatus.COMPLETED) return FlowStep.DONE;
  // MIU 2 is in and the pipeline is still on it: still Reassess, but waiting
  // (isAwaitingResults). Results arrive as postPpqAssessmentId, below.
  if (session.status === SessionStatus.REASSESS_INGESTED) return FlowStep.REASSESS;
  if (session.postPpqAssessmentId) return FlowStep.REFLECT;
  if (hasSavedPlan) return FlowStep.REASSESS;
  if (session.selectedMisconceptionId) return FlowStep.CHOOSE;
  return FlowStep.UNDERSTAND;
}

// The activities for the picked misconception: where CHOOSE resumes. Without
// one (an older session) it falls back to the misconceptions.
const choosePath = (misconceptionId: string | null | undefined) =>
  misconceptionId ? `/review/${misconceptionId}/activities` : '/review';

// Whether the class has an activity to show on My Activity: saving a plan is
// what moves it on to REASSESS. Until then the button is greyed out (rev2
// LandingPage).
// Where a class's action button goes for its current step (Home, and Past
// Activities' cards). The upload covers both the first upload and the
// reassessment; a finished week opens its results.
const RESUME_PATH: Record<FlowStep, string> = {
  [FlowStep.ASSESS]: '/upload-miu',
  [FlowStep.UNDERSTAND]: '/review',
  [FlowStep.CHOOSE]: '/review',
  [FlowStep.REASSESS]: '/upload-reassess',
  [FlowStep.REFLECT]: '/reflect',
  [FlowStep.DONE]: '/reflect',
};

export function resumePath(
  step: FlowStep,
  selectedMisconceptionId?: string | null,
): string {
  return step === FlowStep.CHOOSE
    ? choosePath(selectedMisconceptionId)
    : RESUME_PATH[step];
}

export function hasChosenActivity(step: FlowStep): boolean {
  return [FlowStep.REASSESS, FlowStep.REFLECT, FlowStep.DONE].includes(step);
}

/*
 * Where each step lives once it is done. Not stepCta: that answers "what next"
 * for the current step, so CHOOSE there means go and choose (/review), while a
 * completed CHOOSE means look at what was chosen (/myactivity). Its own page,
 * /review/:misconceptionId/activities, needs a misconception the stepper does
 * not have.
 */
const STEP_PATH: Record<Exclude<FlowStep, FlowStep.DONE>, string> = {
  [FlowStep.ASSESS]: '/dashboard',
  [FlowStep.UNDERSTAND]: '/review',
  [FlowStep.CHOOSE]: '/myactivity',
  [FlowStep.REASSESS]: '/upload-reassess',
  [FlowStep.REFLECT]: '/reflect',
};

export function buildFlowSteps(
  current: FlowStep,
  t: Translate,
  miu2: Miu2State = Miu2State.NONE,
): IFlowStep[] {
  const currentIndex =
    current === FlowStep.DONE ? FLOW_ORDER.length : FLOW_ORDER.indexOf(current);
  return FLOW_ORDER.map((step, index) => {
    let state: IFlowStep['state'] = 'UPCOMING';
    if (index < currentIndex) state = 'COMPLETE';
    else if (index === currentIndex) state = 'CURRENT';
    return {
      order: index + 1,
      label: t(`dashboard.steps.${step}`),
      state,
      path: STEP_PATH[step as Exclude<FlowStep, FlowStep.DONE>],
      isClickable:
        state === 'COMPLETE' ||
        step === FlowStep.ASSESS ||
        isOpenedByMiu2(step, miu2),
    };
  });
}

/*
 * The flow pages' track follows the teacher (dev QA 2026-10-27): the page they
 * are on is current and everything before it complete, while steps after it
 * stay complete if the class has already been through them, so they still
 * link forward. So do the steps MIU 2 has opened: grey means not reachable.
 */
export function buildFlowStepsForPage(
  page: FlowStep,
  progress: FlowStep,
  t: Translate,
  miu2: Miu2State = Miu2State.NONE,
): IFlowStep[] {
  const stepIndex = (step: FlowStep) =>
    step === FlowStep.DONE ? FLOW_ORDER.length : FLOW_ORDER.indexOf(step);
  const pageIndex = stepIndex(page);
  const progressIndex = stepIndex(progress);
  return buildFlowSteps(page, t, miu2).map((step, index) => {
    const isOpen = index < progressIndex || isOpenedByMiu2(FLOW_ORDER[index], miu2);
    if (index <= pageIndex || !isOpen) return step;
    return {
      ...step,
      state: 'COMPLETE',
      isClickable: true,
    };
  });
}

// The breadcrumb before the class's sessions are known: every label, none
// marked current and none linked, so it renders at once and is corrected when
// the query answers rather than guessing a step that may jump.
export function buildPendingFlowSteps(t: Translate): IFlowStep[] {
  return buildFlowSteps(FlowStep.ASSESS, t).map((step) => ({
    ...step,
    state: 'UPCOMING',
    isClickable: false,
  }));
}

// The dashboard's one call to action follows the current step. REASSESS is
// the post-activity upload (/upload-reassess); DONE starts the next cycle the same way.
export function stepCta(
  current: FlowStep,
  selectedMisconceptionId?: string | null,
): { labelKey: string; path: string } {
  switch (current) {
    case FlowStep.UNDERSTAND:
      return { labelKey: 'dashboard.cta.UNDERSTAND', path: '/review' };
    case FlowStep.CHOOSE:
      return {
        labelKey: 'dashboard.cta.CHOOSE',
        path: choosePath(selectedMisconceptionId),
      };
    case FlowStep.REASSESS:
      return { labelKey: 'dashboard.cta.REASSESS', path: '/upload-reassess' };
    case FlowStep.REFLECT:
      return { labelKey: 'dashboard.cta.REFLECT', path: '/reflect' };
    case FlowStep.ASSESS:
    case FlowStep.DONE:
    default:
      return { labelKey: 'dashboard.cta.ASSESS', path: '/upload-miu' };
  }
}

// Latest first: by week when both carry one, else by creation time.
export function sortSessionsLatestFirst(
  sessions: IMicroCoachSession[],
): IMicroCoachSession[] {
  return [...sessions].sort((a, b) => {
    if (a.weekNumber != null && b.weekNumber != null && a.weekNumber !== b.weekNumber) {
      return b.weekNumber - a.weekNumber;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

// The school week a session belongs to: the one the teacher uploaded for
// (picked on Home or the upload form), else — sessions from before uploads
// recorded it — the week it was created in.
export function sessionWeek(session: IMicroCoachSession): string {
  return session.weekStart ?? weekOf(session.createdAt);
}

// A class's session for a school week: the latest one created for that week,
// or null when the class has not uploaded for it.
export function sessionForWeek(
  sessions: IMicroCoachSession[],
  weekStart: string,
): IMicroCoachSession | null {
  return (
    sessions
      .filter((session) => sessionWeek(session) === weekStart)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

// The pipeline is working on an upload, MIU 1 or MIU 2: nothing for the
// teacher to do but wait (rev4 WeeklyActivity stages 2 and 6).
//
// TODO(upload-flow rework): nothing sets REASSESS_INGESTED or
// postPpqAssessmentId yet. See the SessionStatus contract in schema.graphql;
// until the MIU 2 path writes them, Home stays on "Upload MIU 2 files".
export function isAwaitingResults(session: IMicroCoachSession | null): boolean {
  return (
    session?.status === SessionStatus.DATA_INGESTED ||
    session?.status === SessionStatus.REASSESS_INGESTED ||
    isHeldForReview(session)
  );
}
