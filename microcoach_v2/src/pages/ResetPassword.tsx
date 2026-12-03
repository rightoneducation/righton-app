import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '@mui/material/styles';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import AppContentRow from '../components/AppContentRow';
import SignUpStepper from '../components/SignUpStepper';
import VerificationCodeInput from '../components/VerificationCodeInput';
import { CODE_LENGTH } from '../lib/SignUpModels';
import { IAPIClients } from '../api';
import {
  PASSWORD_ERROR_KEY,
  PASSWORD_RULE_KEYS,
  PasswordError,
  meetsPasswordRules,
  passwordErrorFrom,
} from '../lib/passwordRules';
import { useMicroCoachDataState } from '../hooks/context/useMicroCoachDataContext';
import errorIcon from '../images/errorIcon.svg';
import {
  FORM_COLUMN,
  FieldErrorIcon,
  FieldRow,
  PasswordRulesPanel,
  SignUpColumn,
  SignUpCta,
  SignUpField,
  SignUpHeading,
  SignUpSubheading,
  ScreenSizeProps,
} from '../lib/styledcomponents/SignUpStyledComponents';
import { useAllReady, useI18nReady } from '../hooks/readiness';

/**
 * Password reset, as three steps on one route: the account email (Send emails
 * a Cognito code), the code, then the new password. Cognito checks the code
 * only together with the new password (confirmResetPassword), so a wrong code
 * surfaces at Reset and sends the teacher back to the code step.
 *
 * The frames give no separate URLs for the steps — they are drawn as the same
 * screen — so the step lives in local state rather than the router.
 *
 * Frame 3 keeps the verify heading and its instruction above the password
 * fields. That reads as design drift, but it is rendered as drawn rather than
 * silently reworded.
 */

type ResetStep = 'email' | 'verify' | 'password';
type SendStatus = 'idle' | 'sending' | 'sent' | 'error';
type PasswordFieldErrors = { next?: PasswordError; confirm?: PasswordError };

const STEP_NUMBER: Record<ResetStep, number> = { email: 1, verify: 2, password: 3 };
const STEP_TITLE_KEY: Record<ResetStep, string> = {
  email: 'reset.emailTitle',
  verify: 'signup.verifyTitle',
  password: 'reset.passwordTitle',
};

const CODE_ERRORS = new Set(['CodeMismatchException', 'ExpiredCodeException']);

interface ResetPasswordProps extends ScreenSizeProps {
  apiClients: IAPIClients;
  /**
   * Reached from Account Settings rather than from Login. The steps are the
   * same either way — the frames draw only the one flow — but the wizard
   * framing and the exit are not: someone already signed in is not part-way
   * through sign-up, and sending them to /login afterwards would strand them
   * on a login screen they are already past.
   */
  // Signed in, the email is already known: the code goes to it on entry and
  // the flow starts at the code step.
  isInSession?: boolean;
}

export default function ResetPassword({
  apiClients,
  screenSize,
  isInSession = false,
}: ResetPasswordProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const navigate = useNavigate();
  const isReady = useAllReady(useI18nReady());

  const returnTo = isInSession ? '/profile' : '/login';
  // replace: the flow is finished, so Back should not re-enter it.
  const leaveFlow = () => navigate(returnTo, { replace: true });

  const { userProfile } = useMicroCoachDataState();
  const sessionEmail = isInSession ? userProfile?.email ?? '' : '';

  const [step, setStep] = React.useState<ResetStep>(
    isInSession ? 'verify' : 'email',
  );
  const [email, setEmail] = React.useState('');
  const [isEmailErrored, setIsEmailErrored] = React.useState(false);
  const [code, setCode] = React.useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [hasCodeError, setHasCodeError] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<PasswordFieldErrors>({});
  // Send and Resend share one status: "sent" shows only once Cognito has
  // accepted the request, and its rate limit makes failure routine.
  const [sendStatus, setSendStatus] = React.useState<SendStatus>('idle');
  const [sendError, setSendError] = React.useState<PasswordError>('OTHER');
  const [resetError, setResetError] = React.useState<PasswordError | null>(null);
  const [isResetting, setIsResetting] = React.useState(false);

  const username = (isInSession ? sessionEmail : email).trim();

  const sendCode = React.useCallback(
    async (to: string): Promise<boolean> => {
      setSendStatus('sending');
      try {
        await apiClients.auth.awsResetPassword(to);
        setSendStatus('sent');
        return true;
      } catch (error) {
        // Most often LimitExceededException; log it so other causes (a
        // Google-only account has no password to reset) stay visible.
        console.error('Reset code error', error);
        setSendError(passwordErrorFrom(error));
        setSendStatus('error');
        return false;
      }
    },
    [apiClients],
  );

  // In session the code goes out on entry, once: the ref keeps StrictMode's
  // second mount from sending another.
  const hasSentOnEntry = React.useRef(false);
  React.useEffect(() => {
    if (!isInSession || !sessionEmail || hasSentOnEntry.current) return;
    hasSentOnEntry.current = true;
    sendCode(sessionEmail);
  }, [isInSession, sessionEmail, sendCode]);

  if (!isReady) return null;

  const handleSend = async () => {
    if (!username) {
      setIsEmailErrored(true);
      return;
    }
    if (await sendCode(username)) {
      // The code step starts clean; "sent" there belongs to Resend.
      setSendStatus('idle');
      setStep('verify');
    }
  };

  const handleVerify = () => {
    if (code.filter(Boolean).length < CODE_LENGTH) {
      setHasCodeError(true);
      return;
    }
    setHasCodeError(false);
    setStep('password');
  };

  const handleReset = async () => {
    const errors: PasswordFieldErrors = {};
    if (!password) errors.next = 'REQUIRED';
    else if (!meetsPasswordRules(password)) errors.next = 'INVALID';
    if (!confirm) errors.confirm = 'REQUIRED';
    else if (confirm !== password) errors.confirm = 'MISMATCH';
    setFieldErrors(errors);
    setResetError(null);
    if (Object.keys(errors).length > 0) return;

    setIsResetting(true);
    try {
      await apiClients.auth.awsConfirmResetPassword({
        username,
        confirmationCode: code.join(''),
        newPassword: password,
      });
      leaveFlow();
    } catch (error) {
      console.error('Reset password error', error);
      const name = (error as { name?: string } | null)?.name ?? '';
      if (CODE_ERRORS.has(name)) {
        setCode(Array(CODE_LENGTH).fill(''));
        setHasCodeError(true);
        setStep('verify');
      } else {
        const reason = passwordErrorFrom(error);
        if (reason === 'INVALID') setFieldErrors({ next: reason });
        else setResetError(reason);
      }
    } finally {
      setIsResetting(false);
    }
  };

  const firstFieldError = fieldErrors.next ?? fieldErrors.confirm;

  const handleContinue = {
    email: handleSend,
    verify: handleVerify,
    password: handleReset,
  }[step];

  const errorAdornment = (show: boolean) =>
    show ? (
      <InputAdornment position="end">
        <FieldErrorIcon src={errorIcon} alt="" />
      </InputAdornment>
    ) : undefined;

  // accentBlue, as the sign-up flow's own error lines.
  const errorLine = (text: string) => (
    <Typography
      variant="rubikLabel"
      role="alert"
      sx={{ color: 'designSystem.foreground.accentBlue', textAlign: 'center' }}
    >
      {text}
    </Typography>
  );

  const busyLabel = (isBusy: boolean, label: string) =>
    isBusy ? (
      <CircularProgress
        size={20}
        aria-label={label}
        sx={{ color: 'designSystem.surface.white' }}
      />
    ) : (
      label
    );

  return (
    // Same shell as the sign-up steps: fills the body under the header and
    // sits 125 off the bottom; the 140 above the heading is the stepper's row.
    // Three sibling blocks — heading, form, Continue — 48 apart, flex-start.
    <AppContentRow
      screenSize={screenSize}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        flexGrow: 1,
        pb: '125px',
      }}
    >
      <SignUpColumn
        screenSize={screenSize}
        width={640}
        sx={{
          flexGrow: 1,
          justifyContent: 'flex-start',
          gap: `${theme.sizing.space8}px`,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          {/* 140 tall (space14 + space4 — no single token) and centred, so the
              heading lands 140 below the header. The row stays when the
              stepper is hidden, so both variants share that position. */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: `${theme.sizing.space14 + theme.sizing.space4}px`,
            }}
          >
            {/* The three reset steps map onto the stepper's three. Signed in,
                the flow starts at the code with no wizard framing. */}
            {!isInSession && <SignUpStepper current={STEP_NUMBER[step]} />}
          </Box>
          <SignUpHeading>
            {t(isInSession ? 'reset.title' : 'signup.welcome')}
          </SignUpHeading>
        </Box>

        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: '100%',
            // The column is 640 only so the heading fits on one line; the form
            // under it stays on the 500 Figma column.
            maxWidth: FORM_COLUMN,
            gap: `${theme.sizing.space5}px`,
          }}
        >
          {!isInSession && (
            <SignUpSubheading>{t(STEP_TITLE_KEY[step])}</SignUpSubheading>
          )}

          <Typography
            variant="rubikBody"
            sx={{ color: 'designSystem.surface.darkBlue', textAlign: 'center' }}
          >
            {t(step === 'email' ? 'reset.emailBody' : 'signup.verifyBody')}
          </Typography>

          {step === 'email' && (
            <>
              <SignUpField
                type="email"
                autoFocus
                isError={isEmailErrored}
                endAdornment={errorAdornment(isEmailErrored)}
                placeholder={t('signup.email')}
                inputProps={{
                  'aria-label': t('signup.email'),
                  'aria-invalid': isEmailErrored,
                }}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setIsEmailErrored(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleSend();
                }}
              />
              {sendStatus === 'error' &&
                errorLine(
                  t(sendError === 'LIMIT' ? 'profile.passwordLimit' : 'reset.sendError'),
                )}
            </>
          )}

          {step === 'verify' && (
            <>
              <VerificationCodeInput
                autoFocus
                code={code}
                hasError={hasCodeError}
                onCodeChange={(next) => {
                  setCode(next);
                  setHasCodeError(false);
                }}
              />
              {hasCodeError && errorLine(t('signup.codeError'))}

              <Stack useFlexGap alignItems="center" spacing={`${theme.sizing.space1}px`}>
                <Button
                  variant="text"
                  disabled={sendStatus === 'sending' || !username}
                  onClick={() => sendCode(username)}
                  sx={{
                    ...theme.typography.rubikBody,
                    color: 'designSystem.surface.darkBlue',
                    textTransform: 'none',
                    textDecoration: 'underline',
                  }}
                >
                  {t('signup.resend')}
                </Button>
                {sendStatus === 'sent' && (
                  <Typography
                    variant="smallBodyText"
                    role="status"
                    sx={{ color: 'designSystem.status.success' }}
                  >
                    {t('signup.resendSent')}
                  </Typography>
                )}
                {sendStatus === 'error' && (
                  <Typography
                    variant="smallBodyText"
                    role="alert"
                    sx={{ color: 'designSystem.foreground.accentBlue' }}
                  >
                    {t('signup.resendError')}
                  </Typography>
                )}
              </Stack>

            </>
          )}

          {step === 'password' && (
            <>
              {/* Figma pairs these at 242 each, like the first/last name row,
                  rather than the 500-wide single fields used elsewhere. */}
              <FieldRow screenSize={screenSize}>
                <SignUpField
                  type="password"
                  isError={Boolean(fieldErrors.next)}
                  endAdornment={errorAdornment(Boolean(fieldErrors.next))}
                  placeholder={t('reset.newPassword')}
                  inputProps={{
                    'aria-label': t('reset.newPassword'),
                    'aria-invalid': Boolean(fieldErrors.next),
                  }}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, next: undefined }));
                  }}
                />
                <SignUpField
                  type="password"
                  isError={Boolean(fieldErrors.confirm)}
                  endAdornment={errorAdornment(Boolean(fieldErrors.confirm))}
                  placeholder={t('reset.confirmPassword')}
                  inputProps={{
                    'aria-label': t('reset.confirmPassword'),
                    'aria-invalid': Boolean(fieldErrors.confirm),
                  }}
                  value={confirm}
                  onChange={(event) => {
                    setConfirm(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, confirm: undefined }));
                  }}
                />
              </FieldRow>
              {/* The new password's error first: fixing it may fix the match. */}
              {firstFieldError && errorLine(t(PASSWORD_ERROR_KEY[firstFieldError]))}
              {resetError && errorLine(t(PASSWORD_ERROR_KEY[resetError]))}

              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'center',
                  width: '100%',
                }}
              >
                <PasswordRulesPanel>
                  <Typography variant="rubikBody" sx={{ display: 'block' }}>
                    {t('reset.rulesTitle')}
                  </Typography>
                  <Stack component="ul" sx={{ m: 0, pl: 2 }}>
                    {PASSWORD_RULE_KEYS.map((key) => (
                      <Typography
                        key={key}
                        component="li"
                        variant="rubikBody"
                        sx={{ display: 'list-item' }}
                      >
                        {t(key)}
                      </Typography>
                    ))}
                  </Stack>
                </PasswordRulesPanel>
              </Box>
            </>
          )}
        </Box>

        <Box sx={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
          <SignUpCta
            disableElevation
            disabled={sendStatus === 'sending' || isResetting}
            onClick={handleContinue}
          >
            {step === 'email' &&
              busyLabel(sendStatus === 'sending', t('reset.sendCode'))}
            {step === 'verify' && t('signup.verify')}
            {step === 'password' && busyLabel(isResetting, t('reset.reset'))}
          </SignUpCta>
        </Box>
      </SignUpColumn>
    </AppContentRow>
  );
}
