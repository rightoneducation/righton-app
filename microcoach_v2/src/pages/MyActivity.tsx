import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { alpha } from '@mui/material/styles';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import ChangeActivityDialog from '../components/ChangeActivityDialog';
import { FlowStepperBand } from '../components/FlowHeader';
import { FlowStep, Miu2State, miu2State } from '../lib/flowProgress';
import LoadingSlot from '../components/LoadingSlot';
import { SavedActivitySkeleton } from '../components/skeletons/ActivityFlowSkeletons';
import { IMicroCoachActivity } from '../api/Models/IMicroCoachActivity';
import { IMicroCoachMisconception } from '../api/Models/IMicroCoachMisconception';
import { MicroCoachDataStatus } from '../lib/MicroCoachModels';
import { activityTemplateCopy } from '../lib/activityTemplates';
import activityTimeRange from '../lib/activityTimeRange';
import {
  CardAction,
  DurationChip,
  NameRow,
} from '../lib/styledcomponents/ChooseActivityStyledComponents';
import {
  ActivityFlowColumn,
  ChangeActivityLink,
  CodeChip,
  MisconceptionBand,
  MisconceptionBandHead,
  MyActivityActions,
  MyActivityBody,
  MyActivityCardSurface,
  MyActivityHeading,
  MyActivityList,
  ScreenSizeProps,
  TemplateHeading,
  TemplateNameRow,
} from '../lib/styledcomponents/ActivityFlowStyledComponents';
import { UnderstandPage } from '../lib/styledcomponents/UnderstandStyledComponents';
import { useI18nReady } from '../hooks/readiness';
import { useSessionMisconceptions } from '../hooks/useSessionMisconceptions';
import { useSelectionPath } from '../hooks/useEffectiveSelection';
import { UseSessionsResult } from '../hooks/useSessions';
import { IPlanItemsState } from '../hooks/usePlanItems';
import MathTypography from '../components/MathTypography';

// One card's height: what the loading spinner holds open (Figma: 310).
const CARD_HEIGHT = 310;

interface SavedActivityCardProps {
  activity: IMicroCoachActivity;
  misconception: IMicroCoachMisconception;
  miu2: Miu2State;
  onChangeActivity: () => void;
}

function SavedActivityCard({
  activity,
  misconception,
  miu2,
  onChangeActivity,
}: SavedActivityCardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toFlow = useSelectionPath();
  const template = activityTemplateCopy(activity.activityType, t);
  const durationLabel = activityTimeRange(activity.content);
  const skillCode = misconception.skillContext?.focusSkill.code ?? null;

  return (
    <MyActivityCardSurface component="section" aria-labelledby={`saved-${activity.id}`}>
      <TemplateHeading>
        <NameRow>
          <TemplateNameRow>
            <Typography id={`saved-${activity.id}`} variant="appTitle" component="h2">
              {template.name}
            </Typography>
            <ChangeActivityLink onClick={onChangeActivity}>
              {t('activityFlow.changeActivity')}
            </ChangeActivityLink>
          </TemplateNameRow>
          {durationLabel && <DurationChip>{durationLabel}</DurationChip>}
        </NameRow>
        <Typography variant="uploadLabel">{template.subtitle}</Typography>
      </TemplateHeading>

      <MisconceptionBand>
        <MisconceptionBandHead>
          {skillCode && <CodeChip>{skillCode}</CodeChip>}
          <MathTypography variant="rubikBodyBold" component="h3" text={misconception.title} />
        </MisconceptionBandHead>
        <Typography variant="smallBodyText">{template.description}</Typography>
      </MisconceptionBand>

      <MyActivityActions>
        <CardAction
          disableElevation
          onClick={() => navigate(toFlow(`/activity/${activity.id}/before-class`))}
        >
          {t('chooseActivity.viewDetails')}
        </CardAction>
        {miu2 === Miu2State.NONE ? (
          <CardAction isPrimary disableElevation onClick={() => navigate(toFlow('/upload-reassess'))}>
            {t('myActivity.uploadMiu')}
          </CardAction>
        ) : (
          // Reflect has nothing to show until the results are published. A
          // disabled button fires no hover, so the tooltip sits on a span.
          <Tooltip
            title={miu2 === Miu2State.READY ? '' : t('weeklyProgress.status.AWAITING')}
            placement="top"
            arrow
          >
            <span>
              <CardAction
                isPrimary
                disableElevation
                disabled={miu2 !== Miu2State.READY}
                onClick={() => navigate(toFlow('/reflect'))}
                sx={(theme) => ({
                  width: '100%',
                  // As the My Activity button's grey.
                  '&.Mui-disabled': {
                    backgroundColor: alpha(theme.palette.designSystem.surface.ashyGray, 0.5),
                    color: theme.palette.designSystem.surface.white,
                  },
                })}
              >
                {t('myActivity.reflect')}
              </CardAction>
            </span>
          </Tooltip>
        )}
      </MyActivityActions>
    </MyActivityCardSurface>
  );
}

interface MyActivityProps extends ScreenSizeProps {
  sessions: UseSessionsResult;
  plan: IPlanItemsState;
}

/**
 * My Activity (/myactivity, InflowScreens/MyActivity): the activity saved for the
 * class. View activity details revisits it from Before class; after running
 * it, Upload MIU files is the next step. Change activity confirms first
 * (MyActivity_Modal), then goes back to Select Activity.
 *
 * The page renders at once; only the cards wait on the plan and its activities.
 */
export default function MyActivity({ screenSize, sessions, plan }: MyActivityProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toFlow = useSelectionPath();
  const isI18nReady = useI18nReady();
  const { misconceptions, status: misconceptionsStatus } = useSessionMisconceptions(
    sessions.selectedSession,
  );
  // The misconception whose saved activity is being changed; null when closed.
  const [changingId, setChangingId] = React.useState<string | null>(null);

  if (!isI18nReady) return null;

  const isPending = (status: MicroCoachDataStatus) =>
    status === MicroCoachDataStatus.LOADING || status === MicroCoachDataStatus.IDLE;
  const isLoading = isPending(plan.status) || isPending(misconceptionsStatus);
  const hasFailed =
    plan.status === MicroCoachDataStatus.ERROR ||
    misconceptionsStatus === MicroCoachDataStatus.ERROR;
  // Select activity saves in the background and comes straight here, so a
  // failed save (rolled back by usePlanItems) is reported here. A failed load
  // sets the status to ERROR instead, so an error on a READY plan is a save.
  const saveFailed = plan.status === MicroCoachDataStatus.READY && !!plan.error;

  const saved = plan.planItems.flatMap((item) => {
    if (item.status !== 'SAVED') return [];
    const misconception = misconceptions.find((entry) => entry.id === item.misconceptionId);
    const activity = misconception?.nextStepActivities.find(
      (entry) => entry.id === item.activityId,
    );
    return misconception && activity ? [{ misconception, activity }] : [];
  });

  const content = (() => {
    if (hasFailed) {
      return (
        <Typography
          variant="rubikBody"
          role="alert"
          sx={{ color: 'designSystem.status.errorStroke' }}
        >
          {t('myActivity.loadError')}
        </Typography>
      );
    }
    if (saved.length === 0) {
      return (
        <Typography variant="rubikBody" sx={{ color: 'designSystem.surface.ashyGray' }}>
          {t('myActivity.empty')}
        </Typography>
      );
    }
    return (
      <MyActivityList>
        {saved.map(({ misconception, activity }) => (
          <SavedActivityCard
            key={activity.id}
            activity={activity}
            misconception={misconception}
            miu2={miu2State(sessions.selectedSession)}
            onChangeActivity={() => setChangingId(misconception.id)}
          />
        ))}
      </MyActivityList>
    );
  })();

  return (
    <UnderstandPage screenSize={screenSize}>
      <ActivityFlowColumn>
        <FlowStepperBand
          screenSize={screenSize}
          sessions={sessions}
          plan={plan}
          page={FlowStep.CHOOSE}
        />

        {/* Above the heading, so the heading-to-card gap stays the frame's. */}
        {saveFailed && (
          <Typography
            variant="rubikBody"
            role="alert"
            sx={{ color: 'designSystem.status.errorStroke' }}
          >
            {t('myActivity.saveError')}
          </Typography>
        )}

        <MyActivityBody>
          <MyActivityHeading>
            <Typography variant="appTitle" component="h1">
              {t('myActivity.title')}
            </Typography>
            <Typography variant="uploadLabel">{t('myActivity.intro')}</Typography>
          </MyActivityHeading>

          <LoadingSlot
            isLoading={isLoading}
            minHeight={CARD_HEIGHT}
            label={t('myActivity.loading')}
            skeleton={<SavedActivitySkeleton />}
          >
            {content}
          </LoadingSlot>
        </MyActivityBody>
      </ActivityFlowColumn>

      <ChangeActivityDialog
        open={changingId !== null}
        onCancel={() => setChangingId(null)}
        onConfirm={() => navigate(toFlow(`/review/${changingId}/activities`))}
      />
    </UnderstandPage>
  );
}
