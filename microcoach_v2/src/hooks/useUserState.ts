import { useCallback, useMemo } from 'react';
import { IAPIClients, IUser } from '../api';
import { UserStatusType } from '../lib/MicroCoachModels';
import { UnconfirmedUserError } from '../api/APIClients/auth/UnconfirmedUserError';
import {
  useMicroCoachDataDispatch,
  useMicroCoachDataState,
} from './context/useMicroCoachDataContext';

const NO_PROFILE_ERROR = 'We could not find your account. Please sign up.';
// Same text whether or not the account exists, so it names no one; the Google
// hint covers a teacher whose email is registered there instead (the PreSignUp
// trigger allows one sign-in method per email).
const BAD_CREDENTIALS_ERROR =
  'That email or password was not recognised. If you signed up with Google, use Continue with Google.';

// Exported so Login can recognise (and clear) this one message as the user
// starts typing, without matching on a copy of the string.
export const EMPTY_CREDENTIALS_ERROR = 'Enter your email and password.';

// 'unconfirmed' is its own outcome, not an error: the credentials were right,
// the account just never verified, so Login offers a fresh code rather than
// a message. An error carries its message for Login to show: kept out of the
// global store so it cannot outlive the page that shows it.
export type SignInResult =
  | { status: 'ok'; profile: IUser }
  | { status: 'unconfirmed' }
  | { status: 'error'; message: string };

export interface IUserState {
  userProfile: IUser | null;
  userStatus: UserStatusType;
  // Credential login: authenticates against Cognito, then sets state on success.
  // Requires email + password, so it is only for the email/password form.
  // Resolves to the outcome — callers navigate on 'ok', offer a fresh code on
  // 'unconfirmed', and show the message on 'error'.
  signIn: (user: IUser) => Promise<SignInResult>;
  // State transition only, for callers who are ALREADY authenticated — the
  // Google return leg, the on-load session restore, the end of the signup
  // wizard. Those profiles carry no password and must not be re-authenticated.
  setSignedInUser: (profile: IUser, status?: UserStatusType) => void;
  signOut: () => void;
  // Edit the signed-in user's own profile; merges onto the current value.
  updateUserProfile: (changes: Partial<IUser>) => void;
  // Google federation succeeded but no backend User row exists yet — carry the
  // name across into the signup wizard.
  advanceGoogleSignUp: (firstName: string, lastName: string) => void;
  setUserStatus: (status: UserStatusType) => void;
}

export function useUserState(apiClients: IAPIClients): IUserState {
  const { userProfile, userStatus } = useMicroCoachDataState();
  const dispatch = useMicroCoachDataDispatch();

  const setUserStatus = useCallback(
    (status: UserStatusType) => {
      dispatch({ type: 'SET_USER_STATUS', payload: status });
    },
    [dispatch],
  );

  const signIn = useCallback(
    async (user: IUser): Promise<SignInResult> => {
      if (!user || !user.email || !user.password) {
        console.error('email or password not present for sign in');
        return { status: 'error', message: EMPTY_CREDENTIALS_ERROR };
      }
      try {
        /*
         * loginAndRetrieveUserProfile rather than awsSignIn: awsSignIn only
         * authenticates and returns no profile, which forced callers to invent
         * one from form values. This resolves the session and reads the real
         * User row, so state gets `id` / `cognitoId` and nothing fabricated.
         */
        const profile = await apiClients.user.loginAndRetrieveUserProfile(
          user.email,
          user.password,
        );
        if (!profile) {
          // Cognito accepted the credentials but no User row is linked to that
          // identity — a half-finished signup, not a wrong password.
          console.error('Signed in but no user profile found');
          return { status: 'error', message: NO_PROFILE_ERROR };
        }
        dispatch({ type: 'SET_USER_PROFILE', payload: profile });
        dispatch({ type: 'SET_USER_STATUS', payload: UserStatusType.LOGGEDIN });
        return { status: 'ok', profile };
      } catch (e) {
        if (e instanceof UnconfirmedUserError) {
          // No message: Login answers this with the verify dialog.
          return { status: 'unconfirmed' };
        }
        console.error('Sign in call failed with:');
        console.error(e);
        return { status: 'error', message: BAD_CREDENTIALS_ERROR };
      }
    },
    [apiClients, dispatch],
  );

  const setSignedInUser = useCallback(
    (profile: IUser, status: UserStatusType = UserStatusType.LOGGEDIN) => {
      dispatch({ type: 'SET_USER_PROFILE', payload: profile });
      dispatch({ type: 'SET_USER_STATUS', payload: status });
    },
    [dispatch],
  );

  const signOut = useCallback(() => {
    dispatch({ type: 'CLEAR_USER_PROFILE' });
    dispatch({ type: 'SET_USER_STATUS', payload: UserStatusType.LOGGEDOUT });
  }, [dispatch]);

  const updateUserProfile = useCallback(
    (changes: Partial<IUser>) => {
      dispatch({ type: 'UPDATE_USER_PROFILE', payload: changes });
    },
    [dispatch],
  );

  const advanceGoogleSignUp = useCallback(
    (firstName: string, lastName: string) => {
      dispatch({
        type: 'UPDATE_USER_PROFILE',
        payload: { firstName, lastName },
      });
      dispatch({
        type: 'SET_USER_STATUS',
        payload: UserStatusType.GOOGLE_SIGNUP,
      });
    },
    [dispatch],
  );

  return useMemo(
    () => ({
      userProfile,
      userStatus,
      signIn,
      setSignedInUser,
      signOut,
      updateUserProfile,
      advanceGoogleSignUp,
      setUserStatus,
    }),
    [
      userProfile,
      userStatus,
      signIn,
      setSignedInUser,
      signOut,
      updateUserProfile,
      advanceGoogleSignUp,
      setUserStatus,
    ],
  );
}

export default useUserState;
