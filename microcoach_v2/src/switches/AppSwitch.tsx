import React from 'react';
import { useNavigate } from 'react-router-dom';
import { MicroCoachDataStatus, ScreenType } from '../lib/MicroCoachModels';
import { AssessmentType } from '../AWSAPI';
import { useAppOutletContext } from '../hooks/useAppOutletContext';
import { useLogOut } from '../hooks/useAuthActions';
import { useScreenSize } from '../hooks/useScreenSize';
import { useProfilePictureUrl } from '../hooks/useProfilePictureUrl';
import { useClassActivity } from '../hooks/useClassActivity';
import { useOpenClassSession } from '../hooks/useOpenClassSession';
import { FlowStep, stepCta } from '../lib/flowProgress';
import { currentSchoolWeek } from '../lib/weeks';
import AppContainer from '../containers/AppContainer';
import { HeaderVariant } from '../components/Header';
import AuthGuard from '../containers/AuthGuard';
import Landing from '../pages/Landing';
import Login from '../pages/Login';
import SignUpWizard from '../containers/SignUpWizard';
import ResetPassword from '../pages/ResetPassword';
import AuthCallback from '../pages/AuthCallback';
import Dashboard from '../pages/Dashboard';
import PastActivities from '../pages/PastActivities';
import Review from '../pages/Review';
import ChooseActivity from '../pages/ChooseActivity';
import MyActivity from '../pages/MyActivity';
import ActivityFlow from '../pages/ActivityFlow';
import Profile from '../pages/Profile';
import UploadFlow from '../containers/UploadFlow';
import Reflect from '../pages/Reflect';

/**
 * Maps a ScreenType to its page, wraps it in AuthGuard, and drops the result
 * into AppContainer. Mirrors central_v2's AppSwitch — the router only knows
 * URLs, this decides what a screen actually is.
 */

/**
 * Screens whose content doesn't depend on who the user is. They render while
 * the auth check is still in flight, so their own copy and imagery start
 * loading immediately rather than queueing behind it.
 *
 * Everything else requires a signed-in user: AuthGuard holds it during
 * LOADING (its content is the user's own data) and redirects a signed-out
 * visitor to the landing page. AuthGuard's other status redirects apply to
 * every screen either way.
 */
const PUBLIC_SCREENS = new Set<ScreenType>([
  ScreenType.LANDING,
  ScreenType.LOGIN,
  ScreenType.SIGNUP,
  ScreenType.PASSWORDRESET,
  // /auth is the Cognito redirect target. Its whole content is "hold on while
  // we finish", which does not depend on knowing who the user is — holding it
  // behind the auth check just showed a blank screen for the length of
  // validateUser before the message appeared.
  ScreenType.AUTH,
  // Every in-app screen is deliberately absent: they need a signed-in user, so
  // AuthGuard sends a signed-out visitor to /. During LOADING they render
  // their skeletons while the session resolves.
]);

// The wizard's own chrome: brand only, no auth links to a flow you are in.
const SIGNUP_SCREENS = new Set<ScreenType>([
  ScreenType.LOGIN,
  ScreenType.PASSWORDRESET,
  ScreenType.SIGNUP,
  // /auth is mid-signup: the Cognito redirect lands here while the account is
  // being finished. Offering Sign up / Log in there points at the flow the user
  // is already inside. Also drops the footer, matching the wizard steps.
  ScreenType.AUTH,
]);

// Screens whose header is the initials avatar and its account menu (HeaderVariant
// `avatar`): the sidebar screens, the MIU upload flow and Account Settings.
// CHANGE_PASSWORD has no frame of its own; it is entered from the account
// page, so it keeps that page's header.
const AVATAR_HEADER_SCREENS = new Set<ScreenType>([
  ScreenType.PROFILE,
  ScreenType.CHANGE_PASSWORD,
  ScreenType.DASHBOARD,
  ScreenType.PAST_ACTIVITIES,
  ScreenType.UPLOAD_MIU,
]);

// The Understand-to-Reflect flow: the avatar header plus the class switcher,
// so a teacher can jump between classes mid-flow (Misconceptions frames).
const FLOW_SCREENS = new Set<ScreenType>([
  ScreenType.REVIEW,
  ScreenType.CHOOSE_ACTIVITY,
  ScreenType.ACTIVITY_DETAIL,
  ScreenType.MY_ACTIVITY,
  // Reached from My Activity's Upload MIU files; Upload2 draws the switcher.
  ScreenType.UPLOAD_REASSESS,
  ScreenType.REFLECT,
]);

// The screens drawn over the fixed tiled band (AppContainer's PatternBackdrop).
const PATTERN_BACKDROP_SCREENS = new Set<ScreenType>([
  ScreenType.DASHBOARD,
  ScreenType.PAST_ACTIVITIES,
  ScreenType.REVIEW,
  ScreenType.CHOOSE_ACTIVITY,
  ScreenType.ACTIVITY_DETAIL,
  ScreenType.MY_ACTIVITY,
  ScreenType.UPLOAD_MIU,
  ScreenType.UPLOAD_REASSESS,
  ScreenType.REFLECT,
  // Login and the sign-up wizard (every /signup step is ScreenType.SIGNUP).
  ScreenType.LOGIN,
  ScreenType.PASSWORDRESET,
  ScreenType.SIGNUP,
  ScreenType.AUTH,
]);

const APP_CHROME_SCREENS = new Set<ScreenType>([
  ScreenType.PROFILE,
  ScreenType.CHANGE_PASSWORD,
  ScreenType.UPLOAD_MIU,
  ScreenType.UPLOAD_REASSESS,
  ScreenType.REFLECT,
  ScreenType.DASHBOARD,
  ScreenType.PAST_ACTIVITIES,
  ScreenType.REVIEW,
  ScreenType.CHOOSE_ACTIVITY,
  ScreenType.MY_ACTIVITY,
  ScreenType.ACTIVITY_DETAIL,
]);

interface AppSwitchProps {
  currentScreen: ScreenType;
}

export default function AppSwitch({ currentScreen }: AppSwitchProps) {
  const { apiClients, user, classrooms, sessions, plan } =
    useAppOutletContext();
  const { saveActivity } = plan;

  const screenSize = useScreenSize();
  const { handleLogOut } = useLogOut(apiClients, user);
  const navigate = useNavigate();
  // The header avatar shows the teacher's picture when they have one.
  const profilePictureUrl = useProfilePictureUrl(
    apiClients,
    user.userProfile?.profilePicPath,
  );

  /*
   * The flow screens' class switcher does what Home's button does (dev QA
   * 2026-10-30): the class's row for this school week gives its step and
   * session, and the switch opens that step's page with that session. Picking
   * the class alone left the page in place on the class's latest session from
   * any week, which Home doesn't count as current (a finished Week 9 lit every
   * step for a class Home shows at Upload MIU 1).
   */
  const flowWeek = currentSchoolWeek();
  const { week } = useClassActivity(flowWeek);
  const openClassSession = useOpenClassSession();
  const switchFlowClass = (classId: string) => {
    const row = week.find((item) => item.classId === classId);
    const { path } = stepCta(row?.step ?? FlowStep.ASSESS, row?.selectedMisconceptionId);
    openClassSession({
      classId,
      sessionId: row?.sessionId ?? null,
      path,
      // The upload pre-fills the week it is for, as from Home.
      state: path.startsWith('/upload-') ? { weekStart: flowWeek } : undefined,
    });
  };

  /*
   * This used to clear the reducer by hand and never call handleLogOut, so the
   * Cognito session outlived the click and the next load re-authenticated
   * straight back in. handleLogOut does the local reset too — status, profile
   * and all — so the only thing left to add is the destination: the header's
   * control belongs to someone signing out deliberately, who wants the sign-in
   * screen rather than the marketing page handleLogOut lands its forced-logout
   * callers on. `replace` so Back cannot return to a screen that is now
   * unauthenticated.
   */
  const handleHeaderLogOut = async () => {
    await handleLogOut();
    navigate('/login', { replace: true });
  };

  let screenComponent;
  switch (currentScreen) {
    case ScreenType.LOGIN:
      screenComponent = (
        <Login
          apiClients={apiClients}
          screenSize={screenSize}
          signIn={user.signIn}
        />
      );
      break;
    case ScreenType.SIGNUP:
      screenComponent = (
        <SignUpWizard
          apiClients={apiClients}
          screenSize={screenSize}
          setSignedInUser={user.setSignedInUser}
          updateUserProfile={user.updateUserProfile}
        />
      );
      break;
    case ScreenType.AUTH:
      screenComponent = (
        <AuthCallback
          apiClients={apiClients}
          screenSize={screenSize}
          setSignedInUser={user.setSignedInUser}
          signOut={user.signOut}
        />
      );
      break;
    case ScreenType.PASSWORDRESET:
      screenComponent = (
        <ResetPassword apiClients={apiClients} screenSize={screenSize} />
      );
      break;
    case ScreenType.CHANGE_PASSWORD:
      // Same flow, entered by someone already signed in: it returns to the
      // profile rather than the login screen, and drops the wizard framing.
      screenComponent = (
        <ResetPassword apiClients={apiClients} screenSize={screenSize} isInSession />
      );
      break;
    case ScreenType.DASHBOARD:
      screenComponent = (
        <Dashboard screenSize={screenSize} classrooms={classrooms} />
      );
      break;
    case ScreenType.PAST_ACTIVITIES:
      screenComponent = (
        <PastActivities screenSize={screenSize} classrooms={classrooms} />
      );
      break;
    case ScreenType.REVIEW:
      screenComponent = (
        <Review screenSize={screenSize} sessions={sessions} plan={plan} />
      );
      break;
    case ScreenType.CHOOSE_ACTIVITY:
      screenComponent = (
        <ChooseActivity
          screenSize={screenSize}
          sessions={sessions}
          plan={plan}
          saveActivity={saveActivity}
        />
      );
      break;
    case ScreenType.ACTIVITY_DETAIL:
      screenComponent = (
        <ActivityFlow screenSize={screenSize} sessions={sessions} plan={plan} />
      );
      break;
    case ScreenType.UPLOAD_MIU:
    case ScreenType.UPLOAD_REASSESS: {
      const kind =
        currentScreen === ScreenType.UPLOAD_REASSESS
          ? AssessmentType.POST_PPQ
          : AssessmentType.PPQ;
      screenComponent = (
        <UploadFlow
          // Keyed so moving between the two uploads starts a fresh form.
          key={kind}
          kind={kind}
          apiClients={apiClients}
          screenSize={screenSize}
          classrooms={classrooms}
          sessions={sessions}
          plan={plan}
        />
      );
      break;
    }
    case ScreenType.REFLECT:
      screenComponent = (
        <Reflect screenSize={screenSize} sessions={sessions} plan={plan} />
      );
      break;
    case ScreenType.PROFILE:
      screenComponent = (
        <Profile
          apiClients={apiClients}
          screenSize={screenSize}
          updateUserProfile={user.updateUserProfile}
          onLogOut={handleHeaderLogOut}
        />
      );
      break;
    case ScreenType.MY_ACTIVITY:
      screenComponent = (
        <MyActivity screenSize={screenSize} sessions={sessions} plan={plan} />
      );
      break;
    case ScreenType.LANDING:
    default:
      screenComponent = (
        <Landing screenSize={screenSize} />
      );
  }

  /*
   * A flow page starts fresh for each class and session it shows: Back or
   * Forward between two classes on one path (/reflect?class=B ↔ ?class=C)
   * keeps the same route element, and with it page state such as an open
   * details modal for the other class. The uploads keep their form across a
   * class pick instead; their submit checks the session is the class's.
   */
  if (FLOW_SCREENS.has(currentScreen) && currentScreen !== ScreenType.UPLOAD_REASSESS) {
    screenComponent = (
      <React.Fragment
        key={`${classrooms.selectedClassroomId ?? ''}:${sessions.selectedSessionId ?? ''}`}
      >
        {screenComponent}
      </React.Fragment>
    );
  }

  const usesAppChrome = APP_CHROME_SCREENS.has(currentScreen);
  const isSignUp = SIGNUP_SCREENS.has(currentScreen);

  let headerVariant: HeaderVariant = 'public';
  if (AVATAR_HEADER_SCREENS.has(currentScreen) || FLOW_SCREENS.has(currentScreen)) {
    headerVariant = 'avatar';
  }
  else if (usesAppChrome) headerVariant = 'app';
  else if (isSignUp) headerVariant = 'signup';

  return (
    <AppContainer
      headerVariant={headerVariant}
      onLogOut={handleHeaderLogOut}
      classrooms={classrooms.classrooms}
      selectedClassroomId={classrooms.selectedClassroomId}
      onSelectClassroom={
        FLOW_SCREENS.has(currentScreen) ? switchFlowClass : classrooms.selectClassroom
      }
      profilePictureUrl={profilePictureUrl}
      areClassesLoading={
        classrooms.status === MicroCoachDataStatus.LOADING ||
        classrooms.status === MicroCoachDataStatus.IDLE
      }
      // The sign-up frames carry no footer either.
      showFooter={!usesAppChrome && !isSignUp}
      showClassSwitcher={FLOW_SCREENS.has(currentScreen)}
      showPatternBackdrop={PATTERN_BACKDROP_SCREENS.has(currentScreen)}
      showHelp={
        currentScreen === ScreenType.UPLOAD_MIU ||
        currentScreen === ScreenType.UPLOAD_REASSESS
      }
    >
      <AuthGuard
        handleLogOut={handleLogOut}
        setUserStatus={user.setUserStatus}
        requiresAuth={!PUBLIC_SCREENS.has(currentScreen)}
      >
        {screenComponent}
      </AuthGuard>
    </AppContainer>
  );
}
