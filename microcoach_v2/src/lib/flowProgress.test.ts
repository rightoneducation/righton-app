import { PublishStatus, SessionStatus } from '../AWSAPI';
import { IMicroCoachSession } from '../api/Models/IMicroCoachSession';
import { Translate } from './activityMarks';
import {
  FlowStep,
  buildFlowSteps,
  buildFlowStepsForPage,
  buildPendingFlowSteps,
  deriveCurrentStep,
  hasChosenActivity,
  isAwaitingResults,
  isHeldForReview,
  Miu2State,
  miu2State,
  resumePath,
  sessionForWeek,
  sortSessionsLatestFirst,
  stepCta,
} from './flowProgress';

const t: Translate = (key) => key;

const session = (overrides: Partial<IMicroCoachSession> = {}): IMicroCoachSession => ({
  id: 's1',
  classId: 'c1',
  sessionLabel: null,
  weekLabel: null,
  weekNumber: null,
  weekStart: null,
  topic: null,
  ccssStandards: [],
  status: SessionStatus.GENERATED,
  publishStatus: null,
  studentWorksAnalyzed: null,
  studentsWithStrongUnderstanding: null,
  studentsWithStrongUnderstandingIds: [],
  studentIdsNeedingSupport: [],
  ppqAssessmentId: null,
  postPpqAssessmentId: null,
  selectedMisconceptionId: null,
  pregeneratedNextSteps: null,
  pipelineOutput: null,
  mathCheck: null,
  mathCorrect: null,
  evaluationResults: null,
  questionStats: [],
  reflectionResults: [],
  createdAt: '2026-10-12T15:00:00.000Z',
  updatedAt: '2026-10-12T15:00:00.000Z',
  ...overrides,
});

describe('deriveCurrentStep', () => {
  it('is ASSESS with no session', () => {
    expect(deriveCurrentStep(null, false)).toBe(FlowStep.ASSESS);
  });

  it('is ASSESS while the files are still being analyzed', () => {
    expect(
      deriveCurrentStep(session({ status: SessionStatus.DATA_INGESTED }), true),
    ).toBe(FlowStep.ASSESS);
  });

  it('is REASSESS while the MIU 2 files are still being analyzed', () => {
    expect(
      deriveCurrentStep(session({ status: SessionStatus.REASSESS_INGESTED }), true),
    ).toBe(FlowStep.REASSESS);
  });

  it('is ASSESS while generated results wait for review', () => {
    expect(
      deriveCurrentStep(
        session({ status: SessionStatus.GENERATED, publishStatus: PublishStatus.DRAFT }),
        false,
      ),
    ).toBe(FlowStep.ASSESS);
  });

  it('is REASSESS while MIU 2 results wait for review', () => {
    expect(
      deriveCurrentStep(
        session({
          status: SessionStatus.GENERATED,
          publishStatus: PublishStatus.DRAFT,
          postPpqAssessmentId: 'a2',
          selectedMisconceptionId: 'm1',
        }),
        true,
      ),
    ).toBe(FlowStep.REASSESS);
  });

  it('is REFLECT once MIU 2 results are published', () => {
    expect(
      deriveCurrentStep(
        session({
          status: SessionStatus.GENERATED,
          publishStatus: PublishStatus.PUBLISHED,
          postPpqAssessmentId: 'a2',
        }),
        true,
      ),
    ).toBe(FlowStep.REFLECT);
  });

  it('is UNDERSTAND once reviewed results are published', () => {
    expect(
      deriveCurrentStep(
        session({ status: SessionStatus.GENERATED, publishStatus: PublishStatus.PUBLISHED }),
        false,
      ),
    ).toBe(FlowStep.UNDERSTAND);
  });

  it('is UNDERSTAND once results are in and no plan is saved', () => {
    expect(deriveCurrentStep(session(), false)).toBe(FlowStep.UNDERSTAND);
  });

  it('is CHOOSE once a misconception is picked and no plan is saved', () => {
    expect(
      deriveCurrentStep(session({ selectedMisconceptionId: 'm1' }), false),
    ).toBe(FlowStep.CHOOSE);
  });

  it('is REASSESS once a plan is saved, misconception picked or not', () => {
    expect(
      deriveCurrentStep(session({ selectedMisconceptionId: 'm1' }), true),
    ).toBe(FlowStep.REASSESS);
  });

  it('is REASSESS once a plan is saved', () => {
    expect(deriveCurrentStep(session(), true)).toBe(FlowStep.REASSESS);
  });

  it('is REFLECT once the MIU 2 assessment is attached, plan or not', () => {
    const reassessed = session({ postPpqAssessmentId: 'a2' });
    expect(deriveCurrentStep(reassessed, true)).toBe(FlowStep.REFLECT);
    expect(deriveCurrentStep(reassessed, false)).toBe(FlowStep.REFLECT);
  });

  it('is DONE for a completed session, ahead of every other signal', () => {
    expect(
      deriveCurrentStep(
        session({ status: SessionStatus.COMPLETED, postPpqAssessmentId: 'a2' }),
        true,
      ),
    ).toBe(FlowStep.DONE);
  });
});

describe('miu2State', () => {
  it('is NONE until MIU 2 is uploaded', () => {
    expect(miu2State(null)).toBe(Miu2State.NONE);
    expect(miu2State(session())).toBe(Miu2State.NONE);
  });

  it('is ANALYZING while the pipeline has it or it is held for review', () => {
    expect(miu2State(session({ status: SessionStatus.REASSESS_INGESTED }))).toBe(
      Miu2State.ANALYZING,
    );
    expect(
      miu2State(session({ publishStatus: PublishStatus.DRAFT, postPpqAssessmentId: 'a2' })),
    ).toBe(Miu2State.ANALYZING);
  });

  it('is ANALYZING again when files are re-uploaded after results', () => {
    expect(
      miu2State(
        session({ status: SessionStatus.REASSESS_INGESTED, postPpqAssessmentId: 'a2' }),
      ),
    ).toBe(Miu2State.ANALYZING);
  });

  it('is READY once the results are published', () => {
    expect(miu2State(session({ postPpqAssessmentId: 'a2' }))).toBe(Miu2State.READY);
  });
});

describe('steps opened by MIU 2', () => {
  const onMyActivity = (progress: FlowStep, miu2: Miu2State) =>
    buildFlowStepsForPage(FlowStep.CHOOSE, progress, t, miu2)
      .slice(3)
      .map((step) => step.isClickable);

  it('opens Reassess once uploaded, and Reflect once published', () => {
    expect(onMyActivity(FlowStep.REASSESS, Miu2State.NONE)).toEqual([false, false]);
    expect(onMyActivity(FlowStep.REASSESS, Miu2State.ANALYZING)).toEqual([true, false]);
    expect(onMyActivity(FlowStep.REFLECT, Miu2State.READY)).toEqual([true, true]);
  });

  it("links Home's current Reassess step while MIU 2 is analyzed", () => {
    const step = buildFlowSteps(FlowStep.REASSESS, t, Miu2State.ANALYZING)[3];
    expect(step).toMatchObject({ state: 'CURRENT', isClickable: true });
  });
});

describe('buildFlowSteps', () => {
  const states = (current: FlowStep) =>
    buildFlowSteps(current, t).map((step) => step.state);

  it('marks steps before the current one complete and after it upcoming', () => {
    expect(states(FlowStep.CHOOSE)).toEqual([
      'COMPLETE',
      'COMPLETE',
      'CURRENT',
      'UPCOMING',
      'UPCOMING',
    ]);
  });

  it('marks every step complete when DONE', () => {
    expect(states(FlowStep.DONE)).toEqual(Array(5).fill('COMPLETE'));
  });

  it('makes completed steps and Assess clickable, never upcoming ones', () => {
    const steps = buildFlowSteps(FlowStep.UNDERSTAND, t);
    expect(steps.map((step) => step.isClickable)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    const later = buildFlowSteps(FlowStep.REFLECT, t);
    expect(later.map((step) => step.isClickable)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it('links a completed Select Activity to My Activity', () => {
    const steps = buildFlowSteps(FlowStep.REASSESS, t);
    expect(steps[2].path).toBe('/myactivity');
  });

  it('numbers steps from 1 and labels them by key', () => {
    const steps = buildFlowSteps(FlowStep.ASSESS, t);
    expect(steps.map((step) => step.order)).toEqual([1, 2, 3, 4, 5]);
    expect(steps[0].label).toBe('dashboard.steps.ASSESS');
  });
});

describe('buildFlowStepsForPage', () => {
  const states = (page: FlowStep, progress: FlowStep) =>
    buildFlowStepsForPage(page, progress, t).map((step) => step.state);

  it('makes the page current even when the class is further along', () => {
    expect(states(FlowStep.UNDERSTAND, FlowStep.REFLECT)).toEqual([
      'COMPLETE',
      'CURRENT',
      'COMPLETE',
      'COMPLETE',
      'UPCOMING',
    ]);
  });

  it('keeps steps past the page linked when the class has done them', () => {
    const steps = buildFlowStepsForPage(FlowStep.UNDERSTAND, FlowStep.REASSESS, t);
    expect(steps[2].isClickable).toBe(true);
    expect(steps[2].path).toBe('/myactivity');
    expect(steps[3].isClickable).toBe(false);
  });

  it('matches buildFlowSteps when the page is the class\'s own step', () => {
    expect(buildFlowStepsForPage(FlowStep.CHOOSE, FlowStep.CHOOSE, t)).toEqual(
      buildFlowSteps(FlowStep.CHOOSE, t),
    );
  });

  it('runs ahead of the class when the teacher is ahead of it', () => {
    expect(states(FlowStep.CHOOSE, FlowStep.UNDERSTAND)).toEqual([
      'COMPLETE',
      'COMPLETE',
      'CURRENT',
      'UPCOMING',
      'UPCOMING',
    ]);
  });
});

describe('resumePath', () => {
  it('resumes CHOOSE at the picked misconception\'s activities', () => {
    expect(resumePath(FlowStep.CHOOSE, 'm1')).toBe('/review/m1/activities');
  });

  it('falls back to the misconceptions without one', () => {
    expect(resumePath(FlowStep.CHOOSE, null)).toBe('/review');
  });

  it('ignores the misconception for other steps', () => {
    expect(resumePath(FlowStep.REASSESS, 'm1')).toBe('/upload-reassess');
  });
});

describe('buildPendingFlowSteps', () => {
  it('has no current step and nothing clickable', () => {
    const steps = buildPendingFlowSteps(t);
    expect(steps.every((step) => step.state === 'UPCOMING')).toBe(true);
    expect(steps.some((step) => step.isClickable)).toBe(false);
  });
});

describe('hasChosenActivity', () => {
  it.each([
    [FlowStep.ASSESS, false],
    [FlowStep.UNDERSTAND, false],
    [FlowStep.CHOOSE, false],
    [FlowStep.REASSESS, true],
    [FlowStep.REFLECT, true],
    [FlowStep.DONE, true],
  ])('%s → %s', (step, expected) => {
    expect(hasChosenActivity(step)).toBe(expected);
  });
});

describe('stepCta', () => {
  it.each([
    [FlowStep.ASSESS, '/upload-miu'],
    [FlowStep.UNDERSTAND, '/review'],
    [FlowStep.CHOOSE, '/review'],
    [FlowStep.REASSESS, '/upload-reassess'],
    [FlowStep.REFLECT, '/reflect'],
    [FlowStep.DONE, '/upload-miu'],
  ])('%s → %s', (step, path) => {
    expect(stepCta(step).path).toBe(path);
  });

  it('sends CHOOSE to the picked misconception\'s activities', () => {
    expect(stepCta(FlowStep.CHOOSE, 'm1')).toEqual({
      labelKey: 'dashboard.cta.CHOOSE',
      path: '/review/m1/activities',
    });
  });
});

describe('sortSessionsLatestFirst', () => {
  it('orders by week number when both have one, else by creation time', () => {
    const sorted = sortSessionsLatestFirst([
      session({ id: 'w8', weekNumber: 8, createdAt: '2026-10-20T00:00:00Z' }),
      session({ id: 'w9', weekNumber: 9, createdAt: '2026-10-01T00:00:00Z' }),
      session({ id: 'none-late', createdAt: '2026-10-30T00:00:00Z' }),
    ]);
    expect(sorted.map((s) => s.id)).toEqual(['none-late', 'w9', 'w8']);
  });
});

describe('sessionForWeek', () => {
  const earlier = session({ id: 'early', createdAt: '2026-10-12T15:00:00.000Z' });
  const later = session({ id: 'late', createdAt: '2026-10-14T15:00:00.000Z' });
  const lastWeek = session({ id: 'last', createdAt: '2026-10-07T15:00:00.000Z' });

  it("takes the week's latest session", () => {
    expect(sessionForWeek([earlier, lastWeek, later], '2026-10-12')?.id).toBe('late');
  });

  it('is null for a week with no session', () => {
    expect(sessionForWeek([earlier, later], '2026-10-19')).toBeNull();
  });

  // Uploaded today (week of Nov 9) for a week picked on Home (Oct 26).
  const backfilled = session({
    id: 'backfilled',
    weekStart: '2026-10-26',
    createdAt: '2026-11-11T04:40:29.528Z',
  });

  it('files a session under the week it was uploaded for', () => {
    expect(sessionForWeek([backfilled], '2026-10-26')?.id).toBe('backfilled');
  });

  it('keeps it out of the week it was created in', () => {
    expect(sessionForWeek([backfilled], '2026-11-09')).toBeNull();
  });
});

describe('isAwaitingResults', () => {
  it('waits on either upload while the pipeline has it', () => {
    expect(isAwaitingResults(session({ status: SessionStatus.DATA_INGESTED }))).toBe(true);
    expect(isAwaitingResults(session({ status: SessionStatus.REASSESS_INGESTED }))).toBe(true);
  });

  it('does not wait once results are in, or with no session', () => {
    expect(isAwaitingResults(session())).toBe(false);
    expect(isAwaitingResults(null)).toBe(false);
  });
});

describe('isHeldForReview', () => {
  it('holds a generated DRAFT session', () => {
    const draft = session({ status: SessionStatus.GENERATED, publishStatus: PublishStatus.DRAFT });
    expect(isHeldForReview(draft)).toBe(true);
    expect(isAwaitingResults(draft)).toBe(true);
  });

  it('releases a published session', () => {
    expect(
      isHeldForReview(session({ status: SessionStatus.GENERATED, publishStatus: PublishStatus.PUBLISHED })),
    ).toBe(false);
  });

  it('leaves sessions from before the review step visible', () => {
    const legacy = session({ status: SessionStatus.GENERATED, publishStatus: null });
    expect(isHeldForReview(legacy)).toBe(false);
    expect(isAwaitingResults(legacy)).toBe(false);
  });
});
