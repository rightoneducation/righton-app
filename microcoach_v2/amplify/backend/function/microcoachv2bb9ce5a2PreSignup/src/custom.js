/**
 * Two rules, in this order:
 *
 * 1. Roster: only emails on the MicroCoachRosterTeacher table may create an
 * account. Checked here, not in the app, because PreSignUp can't be bypassed:
 * it covers the email form, a first Google sign-in, and direct Cognito SignUp
 * calls with the public client id. A failed lookup refuses the signup (fails
 * closed). The table is read directly rather than through `amplify update
 * function` resource access: this trigger lives in the auth stack and the API
 * depends on auth, so that access would make the two stacks circular.
 *
 * 2. One account per email: whichever sign-in method an email registered with
 * first is the only one it can use.
 *
 * Cognito gives a Google sign-in (`google_<id>`) and an email/password user
 * different subs, so without this the same teacher gets two User rows and two
 * sets of classrooms. Linking was considered and rejected: it only works
 * Google → native, and linking here fails the first Google sign-in. Instead the
 * second method is refused, in both directions, the same way central_v2's
 * PreSignup trigger refuses duplicates.
 *
 * Errors are `CODE|message`: the app shows the half after the `|` (AuthGuard for
 * the Google redirect, awsSignUp for the email form). Leave off the final
 * period: Cognito appends one ("PreSignUp failed with error <message>.").
 *
 * PreSignUp runs whenever a Cognito user is about to be created, so a first
 * Google sign-in from /login is covered as well as one from /signup. Admin-created
 * users (PreSignUp_AdminCreateUser) pass through untouched, roster included.
 */
const {
  CognitoIdentityProviderClient,
  ListUsersCommand,
  AdminDeleteUserCommand,
} = require('@aws-sdk/client-cognito-identity-provider');
const { DynamoDBClient, GetItemCommand } = require('@aws-sdk/client-dynamodb');

const client = new CognitoIdentityProviderClient({});
const dynamo = new DynamoDBClient({});

// Amplify env → roster table (`<Model>-<AppSync apiId>-<env>`). Keep in step
// with the table ARNs in ../custom-policies.json and API_IDS in
// seed/cli/roster.ts when an env is added.
const ROSTER_TABLES = {
  dev: 'MicroCoachRosterTeacher-virrpxwlvvgprntind5ze4vqxy-dev',
  testtwo: 'MicroCoachRosterTeacher-ykig3gucxbcgpfehnuhg4xcoyq-testtwo',
  main: 'MicroCoachRosterTeacher-7y33nmqubrhejdib3ureoww4de-main',
};

// Signups the roster gates. AdminCreateUser is left to admins.
const ROSTER_GATED = ['PreSignUp_SignUp', 'PreSignUp_ExternalProvider'];

const isGoogleUser = (user) => user.Username.toLowerCase().startsWith('google_');

const isOnRoster = async (email) => {
  try {
    const TableName = ROSTER_TABLES[process.env.ENV];
    if (!TableName) throw new Error(`No roster table for env "${process.env.ENV}"`);
    const { Item } = await dynamo.send(new GetItemCommand({
      TableName,
      Key: { email: { S: email } },
    }));
    return Boolean(Item);
  } catch (error) {
    // Logged for CloudWatch; the teacher gets the coded message, not the SDK's.
    console.error('Roster lookup failed', error);
    throw new Error("ROSTER_CHECK_FAILED|We couldn't check your email right now. Please try again");
  }
};

exports.handler = async (event) => {
  const email = event.request.userAttributes.email?.trim().toLowerCase();

  // First, so an unlisted email never reaches the abandoned-user cleanup below.
  // No email means no roster match.
  if (ROSTER_GATED.includes(event.triggerSource) && !(email && await isOnRoster(email))) {
    throw new Error("NOT_ON_ROSTER|This email address isn’t on the approved teacher roster. Please check your email address or contact your pilot coordinator for assistance");
  }

  if (!email) return event;

  const { Users = [] } = await client.send(new ListUsersCommand({
    UserPoolId: event.userPoolId,
    // Quotes in an email would break the filter expression; such an address
    // cannot match an existing user anyway.
    Filter: `email = "${email.replace(/"/g, '')}"`,
  }));
  const google = Users.filter(isGoogleUser);
  const native = Users.filter((user) => !isGoogleUser(user));

  if (event.triggerSource === 'PreSignUp_ExternalProvider') {
    if (native.some((user) => user.UserStatus === 'CONFIRMED')) {
      throw new Error('EMAIL_ACCOUNT_EXISTS|This email already has an account. Log in with your email and password');
    }
    // An email signup that never confirmed its code proved nothing about the
    // address; Google has. Clear it rather than lock the email out of both
    // methods.
    const abandoned = native.filter((user) => user.UserStatus === 'UNCONFIRMED');
    await Promise.all(abandoned.map((user) => client.send(new AdminDeleteUserCommand({
      UserPoolId: event.userPoolId,
      Username: user.Username,
    }))));
  }

  if (event.triggerSource === 'PreSignUp_SignUp' && google.length > 0) {
    throw new Error('GOOGLE_ACCOUNT_EXISTS|This email is registered with Google. Use Continue with Google');
  }

  return event;
};
