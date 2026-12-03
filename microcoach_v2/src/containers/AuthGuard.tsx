import React, { ReactElement, useEffect } from 'react';
import { Navigate, useMatch, useSearchParams } from 'react-router-dom';
import { UserStatusType } from '../lib/MicroCoachModels';
import { IUserState } from '../hooks/useUserState';
import { useMicroCoachDataState } from '../hooks/context/useMicroCoachDataContext';
import { LoginLocationState } from '../pages/Login';

interface AuthGuardProps {
  children: ReactElement;
  handleLogOut: () => void;
  setUserStatus: IUserState['setUserStatus'];
  /**
   * Whether this screen's content actually depends on knowing who the user is.
   * Public screens render immediately while the check is still in flight —
   * blocking them would keep their own fetches (copy, imagery) from starting,
   * which is what turns independent work into a waterfall.
   */
  requiresAuth: boolean;
}

// Route guard mirroring central_v2's AuthGuard: switches on userStatus and
// handles the Google OAuth error surfaced on the /auth callback. Rendered
// inside AppContainer, so anything returned here replaces the body only.
export default function AuthGuard({
  children,
  handleLogOut,
  setUserStatus,
  requiresAuth,
}: AuthGuardProps) {
  const { userStatus } = useMicroCoachDataState();
  const [search] = useSearchParams();

  const isAuthPage = Boolean(useMatch('/auth'));
  const isLoginPage = Boolean(useMatch('/login'));
  /*
   * Exact match on purpose: `/signup` is the wizard's entry, not the whole
   * flow. Every redirect below must target a location that satisfies its own
   * condition — a guard that sends you somewhere it will then reject renders
   * <Navigate> forever and the page comes up blank. The corollary is that
   * nothing here may redirect to a wizard-internal URL (`/signup/verify` and
   * friends); the steps own those, and each one already returns to `/signup`
   * when the state it needs was never collected.
   *
   * Widening this to '/signup/*' would also break the last step: SignUpSelect
   * signs the user in from a mount effect, so LOGGEDIN's keep-out below would
   * fire while they are still on /signup/select.
   */
  const isSignupPage = Boolean(useMatch('/signup'));

  // Google OAuth failure (e.g. duplicate account) comes back as ?error_description
  const errorDescription = search.get('error_description');

  // These three transitions used to run during render, which writes to the
  // provider while a child is rendering — React warns, and with plain state it
  // would also render one frame against the stale status. Effects instead; the
  // redirects below still render immediately.
  useEffect(() => {
    if (!errorDescription) return;
    setUserStatus(UserStatusType.LOGGEDOUT);
  }, [errorDescription, setUserStatus]);

  useEffect(() => {
    if (userStatus === UserStatusType.INCOMPLETE) handleLogOut();
  }, [userStatus, handleLogOut]);

  // To /login, not /signup: it is the screen that shows sign-in errors (handed
  // over in the redirect's state, so the message ends with the page), and
  // the PreSignUp trigger's Google rejection tells them to log in with email.
  if (errorDescription) {
    const authError: LoginLocationState = {
      authError: errorDescription.split('|', 2)[1] ?? errorDescription,
    };
    return <Navigate to="/login" replace state={authError} />;
  }

  switch (userStatus) {
    // Render in place rather than redirect, matching central_v2's
    // `case GOOGLE_SIGNUP: break`. The screen the user is on IS the handler:
    // Cognito lands them on /auth, and AuthCallback writes the backend row from
    // there. Redirecting to /signup unmounted it before it could run, and the
    // condition that sent them there (no row) was never cleared — so the Google
    // button just looped.
    case UserStatusType.GOOGLE_SIGNUP:
      return children;
    // Nothing assigns GOOGLE_SIGNIN any more — validateUser resolves a Google
    // user with a row straight to LOGGEDIN. Kept as a no-op rather than a
    // redirect: this case used to eject them from whatever page they loaded.
    case UserStatusType.GOOGLE_SIGNIN:
      return children;
    case UserStatusType.GOOGLE_ERROR:
      return <Navigate to="/signup" replace />;
    case UserStatusType.INCOMPLETE:
      return <Navigate to="/" replace />;
    case UserStatusType.LOADING:
      // Every screen renders while the session resolves. Public screens do not
      // depend on the answer. In-app screens show their static parts and their
      // skeletons: their data hooks wait on the user id, so nothing loads or
      // redirects until it is known (every redirect waits on a READY answer).
      // A signed-out visitor is sent to / once the answer is LOGGEDOUT. This
      // used to hold in-app screens blank for the whole check.
      return children;
    case UserStatusType.LOGGEDOUT:
      // In-app screens need an account; send the visitor to the landing page.
      // `/` is public, so this redirect cannot loop, and `replace` keeps Back
      // from returning to the protected URL. Auth pages + landing pass through.
      if (requiresAuth) return <Navigate to="/" replace />;
      return children;
    case UserStatusType.LOGGEDIN:
    default:
      // Signed in → keep users off the auth pages, into the app. The landing
      // page stays reachable; its Get Started leads to /dashboard (dev QA
      // 2026-10-30). /dashboard matches none of these, so the redirect cannot
      // loop.
      return isAuthPage || isLoginPage || isSignupPage ? (
        <Navigate to="/dashboard" replace />
      ) : (
        children
      );
  }
}
