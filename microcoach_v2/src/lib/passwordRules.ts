// Password rules and Cognito error mapping, shared by Account Settings'
// password panel and the reset flow.

export type PasswordError =
  | 'REQUIRED'
  | 'MISMATCH'
  | 'SAME'
  | 'WRONG_OLD'
  | 'INVALID'
  | 'LIMIT'
  | 'OTHER';

export const PASSWORD_ERROR_KEY: Record<PasswordError, string> = {
  REQUIRED: 'profile.passwordRequired',
  MISMATCH: 'profile.passwordMismatch',
  SAME: 'profile.passwordSame',
  WRONG_OLD: 'profile.passwordWrongOld',
  INVALID: 'profile.passwordInvalid',
  LIMIT: 'profile.passwordLimit',
  OTHER: 'profile.passwordError',
};

// Cognito's exception names, mapped to what the teacher can act on.
export function passwordErrorFrom(error: unknown): PasswordError {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAuthorizedException') return 'WRONG_OLD';
  if (name === 'InvalidPasswordException' || name === 'InvalidParameterException') {
    return 'INVALID';
  }
  if (name === 'LimitExceededException' || name === 'TooManyRequestsException') {
    return 'LIMIT';
  }
  return 'OTHER';
}

// The rules the reset screen lists. Cognito only enforces the length
// (passwordPolicyCharacters is empty), so they are checked here too, or the
// list would promise more than is enforced.
export const PASSWORD_RULE_KEYS = ['reset.ruleLength', 'reset.ruleLetter', 'reset.ruleNumber'];
export function meetsPasswordRules(password: string): boolean {
  return password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
}
