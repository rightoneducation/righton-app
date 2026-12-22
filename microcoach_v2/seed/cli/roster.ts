/**
 * roster.ts — maintain the teacher roster (MicroCoachRosterTeacher) that the
 * Cognito PreSignup trigger checks before allowing a signup.
 *
 *   yarn seed:roster --env <dev|testtwo|main> add <email> [--school <name>]
 *   yarn seed:roster --env <dev|testtwo|main> remove <email>
 *   yarn seed:roster --env <dev|testtwo|main> list
 *   yarn seed:roster --env <dev|testtwo|main> import-users [--dry-run]
 *
 * `school` is copied onto the teacher's MicroCoachUser row when their account
 * is created (the myRosterSchool query). `import-users` adds every existing
 * MicroCoachUser email with that user's current school, so teachers who
 * already have accounts are on the roster before the gate goes live. Existing
 * roster rows are left as they are; to change a school, remove and re-add.
 *
 * Emails are trimmed and lowercased here, exactly as the trigger does, because
 * the trigger looks the email up by key. Removing an email stops new signups
 * only: an account that already exists keeps working.
 *
 * Writes go through the AWS CLI rather than an SDK so the seed adds no dependency.
 */

import { execFileSync } from 'child_process';

const MODEL = 'MicroCoachRosterTeacher';
const REGION = process.env.AWS_REGION ?? 'us-east-1';

// Amplify env → AppSync API id. Keep in step with ROSTER_TABLES in the
// PreSignup trigger (amplify/backend/function/microcoachv2bb9ce5a2PreSignup/src/custom.js).
const API_IDS: Record<string, string> = {
  dev: 'virrpxwlvvgprntind5ze4vqxy',
  testtwo: 'ykig3gucxbcgpfehnuhg4xcoyq',
  main: '7y33nmqubrhejdib3ureoww4de',
};

const arg = (name: string): string | null => {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : null;
};
const DRY_RUN = process.argv.includes('--dry-run');

const ENV = arg('--env');
if (!ENV || !API_IDS[ENV]) {
  console.error(`--env is required: one of ${Object.keys(API_IDS).join(', ')}`);
  process.exit(1);
}
const table = (model: string) => `${model}-${API_IDS[ENV]}-${ENV}`;

const normalize = (email: string) => email.trim().toLowerCase();

// Positional args: everything that isn't a flag or a flag's value.
const FLAGS_WITH_VALUES = new Set(['--env', '--school']);
const positional = process.argv.slice(2).filter((a, i, all) =>
  !a.startsWith('--') && !FLAGS_WITH_VALUES.has(all[i - 1]));
const [command, emailArg] = positional;

type Item = Record<string, any>;

function aws(args: string[]): any {
  const out = execFileSync('aws', ['dynamodb', ...args, '--region', REGION, '--output', 'json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.trim() ? JSON.parse(out) : {};
}

function scanAll(tableName: string, projection: string): Item[] {
  const items: Item[] = [];
  let start: any = null;
  do {
    const res = aws([
      'scan', '--table-name', tableName, '--projection-expression', projection,
      ...(start ? ['--exclusive-start-key', JSON.stringify(start)] : []),
    ]);
    items.push(...(res.Items ?? []));
    start = res.LastEvaluatedKey ?? null;
  } while (start);
  return items;
}

/** Puts the row unless the email is already listed. Returns whether it wrote. */
function addEmail(raw: string, school?: string | null): boolean {
  const email = normalize(raw);
  if (!email.includes('@')) throw new Error(`Not an email: "${raw}"`);
  const now = new Date().toISOString();
  const item: Item = {
    email: { S: email },
    __typename: { S: MODEL },
    createdAt: { S: now },
    updatedAt: { S: now },
    ...(school?.trim() ? { school: { S: school.trim() } } : {}),
  };
  try {
    aws([
      'put-item', '--table-name', table(MODEL), '--item', JSON.stringify(item),
      '--condition-expression', 'attribute_not_exists(email)',
    ]);
    return true;
  } catch (error: any) {
    if (String(error.stderr ?? error.message).includes('ConditionalCheckFailedException')) return false;
    throw error;
  }
}

function main() {
  switch (command) {
    case 'add': {
      if (!emailArg) throw new Error('add needs an email');
      const added = addEmail(emailArg, arg('--school'));
      console.log(added ? `Added ${normalize(emailArg)} (${ENV})` : `${normalize(emailArg)} is already on the roster (${ENV})`);
      break;
    }
    case 'remove': {
      if (!emailArg) throw new Error('remove needs an email');
      aws(['delete-item', '--table-name', table(MODEL), '--key', JSON.stringify({ email: { S: normalize(emailArg) } })]);
      console.log(`Removed ${normalize(emailArg)} (${ENV})`);
      break;
    }
    case 'list': {
      const rows = scanAll(table(MODEL), 'email, school')
        .map((r) => ({ email: r.email.S as string, school: (r.school?.S ?? '') as string }))
        .sort((a, b) => a.email.localeCompare(b.email));
      rows.forEach((r) => console.log(r.school ? `${r.email}  ·  ${r.school}` : r.email));
      console.log(`${rows.length} on the roster (${ENV})`);
      break;
    }
    case 'import-users': {
      // email → school; the first row seen wins if an email repeats.
      const users = new Map<string, string | null>();
      scanAll(table('MicroCoachUser'), 'email, school')
        .filter((u) => u.email?.S)
        .forEach((u) => {
          const email = normalize(u.email.S);
          if (!users.has(email)) users.set(email, u.school?.S ?? null);
        });
      const emails = [...users.keys()].sort();
      if (DRY_RUN) {
        emails.forEach((e) => console.log(users.get(e) ? `${e}  ·  ${users.get(e)}` : e));
        console.log(`[dry run] ${emails.length} user emails would be added (${ENV})`);
        break;
      }
      let added = 0;
      for (const email of emails) if (addEmail(email, users.get(email))) added += 1;
      console.log(`${added} added, ${emails.length - added} already listed (${ENV})`);
      break;
    }
    default:
      console.error('Usage: yarn seed:roster --env <dev|testtwo|main> <add|remove|list|import-users> [email] [--school X] [--dry-run]');
      process.exit(1);
  }
}

main();
