/**
 * myRosterSchool — the signed-in teacher's school from the teacher roster.
 *
 * The app creates a teacher's MicroCoachUser row itself, right after signup
 * (UserAPIClient.createUser, used by both the email form and the Google flow),
 * and copies this school onto it. The roster is Admins-only in AppSync, so the
 * app can't read it directly; this resolver reads it on the caller's behalf.
 *
 * It takes no email argument on purpose: the email is looked up from the
 * caller's own Cognito identity, so a teacher can only ever learn their own
 * school, never anyone else's or whether an address is listed. The access
 * token AppSync sees carries no `email` claim, hence the AdminGetUser.
 *
 * Returns the school, or null when the caller has no roster row, the row has
 * no school, or the lookup fails (the app falls back to the email domain).
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import {
  CognitoIdentityProviderClient,
  AdminGetUserCommand,
} from '@aws-sdk/client-cognito-identity-provider';

const ROSTER_TABLE = process.env.API_MICROCOACHV2_MICROCOACHROSTERTEACHERTABLE_NAME;

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const cognito = new CognitoIdentityProviderClient({});

export const handler = async (event) => {
  // Cognito user-pool callers only; @auth(allow: private) enforces this too.
  const { username, issuer } = event.identity ?? {};
  if (!username || !issuer) return null;
  // issuer: https://cognito-idp.<region>.amazonaws.com/<userPoolId>
  const userPoolId = issuer.split('/').pop();

  try {
    const { UserAttributes = [] } = await cognito.send(new AdminGetUserCommand({
      UserPoolId: userPoolId,
      Username: username,
    }));
    const email = UserAttributes.find((a) => a.Name === 'email')?.Value?.trim().toLowerCase();
    if (!email) return null;

    // Same normalisation as the PreSignup trigger and seed:roster.
    const { Item } = await ddb.send(new GetCommand({
      TableName: ROSTER_TABLE,
      Key: { email },
    }));
    return Item?.school ?? null;
  } catch (error) {
    // A missing school must never block account creation.
    console.error('myRosterSchool lookup failed', error);
    return null;
  }
};
