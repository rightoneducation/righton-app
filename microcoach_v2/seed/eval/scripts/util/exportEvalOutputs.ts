
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import { MaskOptionEnum } from '../../types';

const RUNS_ROOT = path.resolve(__dirname, '../../runs');

export interface RunOptions {
  classroomId: string;
  classroomName: string;
  sessionId: string;
  sessionLabel: string;
  amplifyEnv: string;
  condition?: MaskOptionEnum;
  /** Optional `--version` tag. Groups runs for comparison; changes nothing the pipeline does. */
  version?: string;
}

export interface CallTrace {
  resolvedPrompt?: string;
  model?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null;
  subCalls?: Array<{
    label: string;
    model: string;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null;
    fellBack?: boolean;
    reason?: string;
    /** The model itself could not be used (retired, renamed, not on this key). */
    modelUnavailable?: boolean;
  }>;
  [key: string]: any;
}

function gitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

/**
 * Sub-call labels NextStepOption records when one of its in-pipeline guards
 * fires (see its index.mjs). Collected into the manifest's `guardFires` so
 * /preview and the run report show how often generation leaned on them.
 */
const GUARD_LABELS = new Set(['answerable-fallback', 'retry-incomplete-system', 'math-normalized', 'label-in-text', 'retry-takeaway-length', 'retry-output-cap', 'retry-placeholder', 'placeholder-left', 'final-check-flagged', 'final-check-skipped', 'final-check-repaired', 'final-check-unrepaired', 'retry-false-claim', 'retry-underived-value', 'retry-rationale-claim', 'rationale-rewrite', 'case-text-cleaned', 'case-result-left', 'runaway-text-cut', 'math-text-unwrapped', 'math-paren-unescaped']);

export interface GuardFire {
  call: string;
  label: string;
  /** What the guard saw: the replaced instruction, or whether the retry fixed it. */
  detail: string;
}

export function guardFire(call: string, sc: Record<string, any>): GuardFire {
  let detail = `"${sc.before ?? ''}"`;
  if (sc.label === 'retry-incomplete-system') detail = sc.fixed ? 'fixed by the retry' : 'still incomplete after the retry';
  if (sc.label === 'math-normalized') detail = `${(sc.before ?? []).length} → ${(sc.after ?? []).length} expressions`;
  if (sc.label === 'retry-placeholder') detail = sc.fixed ? 'fixed by the retry' : 'not fixed by the retry';
  if (sc.label === 'placeholder-left') detail = 'a placeholder symbol is still in the stored discussion';
  if (sc.label === 'retry-output-cap') detail = `${sc.call}: ${sc.fixed ? 'fixed by the retry' : 'hit the cap again'}`;
  if (sc.label === 'retry-takeaway-length') detail = `${sc.before} → ${sc.after} characters${sc.fixed ? '' : ', still over the limit'}`;
  if (sc.label === 'final-check-flagged') detail = (sc.flags ?? []).map((f: any) => `${f.id}: "${f.text}" (${f.why})`).join(' | ');
  if (sc.label === 'case-text-cleaned') detail = `${sc.where}: "${sc.before}" → "${sc.after}"`;
  if (sc.label === 'case-result-left') detail = `${sc.where}: "${sc.text}"`;
  if (sc.label === 'runaway-text-cut') detail = `${sc.before} → ${sc.after} characters: "${sc.text}"`;
  if (sc.label === 'final-check-skipped') detail = `started too late, at ${sc.atSeconds} s`;
  if (sc.label === 'label-in-text') detail = `${(sc.lines ?? []).length} label(s) moved out of student text`;
  return { call, label: sc.label, detail };
}

const slug = (s: string) =>
  (s || 'unknown').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);

export class RunCapture {
  readonly dir: string;
  readonly runId: string;
  private seq = 0;
  private readonly startedAt = Date.now();
  private readonly opts: RunOptions;

  /** Aggregated across every model call in this run. */
  private tokens = { prompt: 0, completion: 0, total: 0 };
  private models = new Set<string>();
  private fallbacks: Array<{ call: string; label: string; reason?: string }> = [];
  private unavailableModels: Array<{ call: string; label: string; model: string; reason?: string }> = [];
  private guardFires: GuardFire[] = [];
  private extras: Record<string, any> = {};

  constructor(opts: RunOptions) {
    this.opts = opts;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const cond = `-${slug(opts.condition ?? MaskOptionEnum.NONE)}`;
    // Version sits before the timestamp so runs still sort chronologically
    // within a version, and untagged runs keep their existing id shape.
    const ver = opts.version ? `-${slug(opts.version)}` : '';
    this.runId = `${slug(opts.classroomName)}-${slug(opts.sessionLabel)}${cond}${ver}-${stamp}`;
    this.dir = path.join(RUNS_ROOT, this.runId);
    fs.mkdirSync(path.join(this.dir, 'calls'), { recursive: true });
    fs.mkdirSync(path.join(this.dir, 'prompts'), { recursive: true });
    fs.mkdirSync(path.join(this.dir, 'inputs'), { recursive: true });
  }

  private write(rel: string, data: unknown) {
    const body = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    fs.writeFileSync(path.join(this.dir, rel), body);
  }

  /** The unmasked graph payload — scoring ground truth. */
  writeSnapshot(snapshot: unknown) {
    this.write('kg-snapshot.json', snapshot);
  }

  /** What was actually injected into the prompts (differs from the snapshot only when a condition is applied). */
  writeInjected(payload: unknown) {
    this.write('kg-injected.json', payload);
  }

  /**
   * Record one Lambda call. Pulls `_trace` out of the response when present so the
   * resolved prompt lands in prompts/ as readable text rather than escaped JSON.
   */
  recordCall(name: string, input: unknown, output: any) {
    const n = String(++this.seq).padStart(2, '0');
    const trace: CallTrace | undefined = output?._trace;

    if (trace?.model) this.models.add(trace.model);

    const addUsage = (u: CallTrace['usage']) => {
      if (!u) return;
      this.tokens.prompt += u.prompt_tokens ?? 0;
      this.tokens.completion += u.completion_tokens ?? 0;
      this.tokens.total += u.total_tokens ?? 0;
    };

    const subCalls = trace?.subCalls ?? [];
    for (const sc of subCalls) {
      if (sc.model) this.models.add(sc.model);
      addUsage(sc.usage);
      if (sc.fellBack) this.fallbacks.push({ call: name, label: sc.label, reason: sc.reason });
      if (sc.modelUnavailable) this.unavailableModels.push({ call: name, label: sc.label, model: sc.model, reason: sc.reason });
      if (GUARD_LABELS.has(sc.label)) this.guardFires.push(guardFire(name, sc));
    }
    // GenMisconception makes one model call, so it reports what it dropped in its
    // output rather than as a sub-call.
    for (const r of output?.rejected ?? []) {
      if (r.reason === 'explanationCutOff') {
        this.guardFires.push({ call: name, label: 'explanation-cut-off', detail: `Q${r.questionNumber}${r.letter} under "${r.misconception}"` });
      }
    }
    // A Lambda that makes a single model call reports usage at the top level with no
    // subCalls. Counting only subCalls silently zeroed those out of every manifest.
    if (subCalls.length === 0) addUsage(trace?.usage);

    this.write(`calls/${n}-${name}.json`, { name, at: new Date().toISOString(), input, output });
    if (trace?.resolvedPrompt) {
      this.write(`prompts/${n}-${name}.txt`, trace.resolvedPrompt);
    }
    // NextStepOption's closing discussion and its review are separate calls with
    // their own prompts.
    if (trace?.discussionPrompt) this.write(`prompts/${n}-${name}-discussion.txt`, trace.discussionPrompt);
    if (trace?.reviewPrompt) this.write(`prompts/${n}-${name}-review.txt`, trace.reviewPrompt);
  }

  /** Anything worth putting in the manifest that isn't derived from calls. */
  note(key: string, value: any) {
    this.extras[key] = value;
  }

  /** A call's input, saved before it runs: a call that fails or hangs records nothing else. */
  saveInput(name: string, input: unknown) {
    this.write(`inputs/${name}.json`, input);
  }

  writeOutput(nextSteps: unknown) {
    this.write('output.json', nextSteps);
  }

  finish(summary: Record<string, any> = {}) {
    const manifest = {
      runId: this.runId,
      startedAt: new Date(this.startedAt).toISOString(),
      finishedAt: new Date().toISOString(),
      wallClockMs: Date.now() - this.startedAt,
      gitSha: gitSha(),
      amplifyEnv: this.opts.amplifyEnv,
      condition: this.opts.condition ?? MaskOptionEnum.NONE,
      version: this.opts.version ?? null,
      classroomId: this.opts.classroomId,
      classroomName: this.opts.classroomName,
      sessionId: this.opts.sessionId,
      sessionLabel: this.opts.sessionLabel,
      models: [...this.models].sort(),
      tokens: this.tokens,
      modelCalls: this.seq,
      silentFallbacks: this.fallbacks,
      // A configuration fault, not a quality signal: the step it belongs to did not
      // run. Kept apart from silentFallbacks so it can't be missed among them.
      modelUnavailable: this.unavailableModels,
      guardFires: this.guardFires,
      ...this.extras,
      ...summary,
    };
    this.write('manifest.json', manifest);
    if (this.unavailableModels.length) {
      const models = [...new Set(this.unavailableModels.map((u) => u.model))].join(', ');
      const steps = [...new Set(this.unavailableModels.map((u) => u.label))].join(', ');
      console.error(`\n✗ MODEL UNAVAILABLE in this run: ${models} (${this.unavailableModels.length} call(s); skipped: ${steps}). ${this.unavailableModels[0].reason ?? ''}\n  Those steps did not run, so the output is not what the pipeline is meant to produce. Change the model in the Lambda's util/config.json before using this run.\n`);
    }
    return manifest;
  }
}

/** Disabled capture — same surface, writes nothing. Keeps call sites branch-free. */
export class NoopCapture {
  readonly dir = '(capture disabled)';
  readonly runId = '';
  writeSnapshot() {}
  writeInjected() {}
  recordCall() {}
  saveInput() {}
  note() {}
  writeOutput() {}
  finish() { return null as any; }
}

export type Capture = RunCapture | NoopCapture;
