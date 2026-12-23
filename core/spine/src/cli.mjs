import fs from 'node:fs';
import path from 'node:path';
import { cmdAnswer } from './answer.mjs';
import { gateCeiling } from './ceiling.mjs';
import { gateConclude } from './conclude.mjs';
import { makeCtx } from './ctx.mjs';
import { cmdDoctor } from './doctor.mjs';
import { CliError, fail } from './errors.mjs';
import { appendEvent } from './events.mjs';
import { appendLine, cleanStaleTmp } from './fs-atomic.mjs';
import { cmdHandoff } from './handoff.mjs';
import { cmdInit } from './init.mjs';
import { adoptsUnattributed, renderBoard, readFinishLine, rowsForRun } from './finish-line.mjs';
import { cmdMeter } from './meter.mjs';
import { cmdNext, gateRoute } from './next.mjs';
import { cmdOneHomeMigrate } from './one-home.mjs';
import { gateBuild } from './readiness.mjs';
import { cmdPack, openPackQuestions, packAppend } from './pack.mjs';
import { cmdPark } from './park.mjs';
import { cmdRecord } from './record.mjs';
import { redactInit, redactValue } from './redact.mjs';
import { cmdResume } from './resume.mjs';
import { redactFlushEvents } from './secrets.mjs';
import { route } from './router.mjs';
import { runCardWrite } from './run-card.mjs';
import { resolveSession } from './session.mjs';
import { registerSessionRun } from './sessions.mjs';
import { loadSettings } from './settings.mjs';
import { gateQueueCmd } from './gate-queue.mjs';
import { gateRunCmd } from './gate-run.mjs';
import { gateDecideCmd, gateResultsCmd } from './gate-verdict.mjs';
import { gatePushCmd, gateNightlyCmd, gateScheduleCmd } from './gate-schedule.mjs';
import { gateTrainCmd } from './gate-train.mjs';
import { gateStop } from './stopgate.mjs';
import { advanceRunStatus, cleanReason, loadState, newRunId, newState, runDir, selectRunId, takeOvers, unreadableRuns, writeState } from './state.mjs';
import { gateVerify } from './verify.mjs';
import { DO_IT_VERSION } from './version.mjs';

export const BOOL_FLAGS = new Set(['json', 'migrate', 'install', 'secrets', 'append', 'force', 'finalize', 'help', 'version', 'verbose', 'dry-run', 'take-over', 'resume', 'clean', 'status', 'apply', 'no-links', 'ledger', 'list-blockers', 'print']);
export const COMMANDS = ['init', 'start', 'next', 'record', 'gate', 'answer', 'handoff', 'resume', 'park', 'pack', 'status', 'meter', 'doctor', 'migrate'];

export function parseArgs(argv) {
  const out = { positionals: [], flags: {}, sets: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    // CONTRACT §11 A7: every token after the first bare `--` goes verbatim to the runner (never parsed as flags)
    if (a === '--') { out.passthrough = argv.slice(i + 1); break; }
    if (a === '-v') { out.flags.version = true; continue; }
    if (!a.startsWith('--')) { out.positionals.push(a); continue; }
    let name = a.slice(2);
    let value;
    const eq = name.indexOf('=');
    if (eq !== -1) { value = name.slice(eq + 1); name = name.slice(0, eq); }
    if (name === 'set') {
      if (value === undefined) { value = argv[i + 1]; i++; }
      out.sets.push(value === undefined ? '' : value);
      continue;
    }
    if (BOOL_FLAGS.has(name) && value === undefined) { out.flags[name] = true; continue; }
    if (value === undefined) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { value = next; i++; } else value = true;
    }
    out.flags[name] = value;
  }
  return out;
}

export function notImplemented(epic, what) {
  return { outcome: 'NOT_IMPLEMENTED', exit: 1, epic, command: what };
}

export function renderHuman(result) {
  const lines = ['OUTCOME: ' + result.outcome];
  if (Array.isArray(result.say)) lines.push(...result.say);
  for (const key of Object.keys(result)) {
    if (key === 'outcome' || key === 'say') continue;
    if (key === 'lines') { lines.push(...result[key]); continue; }
    const v = result[key];
    lines.push(key + ': ' + (typeof v === 'string' ? v : JSON.stringify(v)));
  }
  return lines.join('\n') + '\n';
}

export function dispatch(ctx, args) {
  const cmd = args.positionals[0];
  switch (cmd) {
    case 'init': return cmdInit(ctx, args);
    case 'start': return cmdStart(ctx, args);
    case 'status': return cmdStatus(ctx, args);
    case 'meter': return cmdMeter(ctx, args);
    case 'doctor': return cmdDoctor(ctx, args);
    case 'record': return cmdRecord(ctx, args);
    case 'gate': return cmdGate(ctx, args);
    case 'next': return cmdNext(ctx, args);
    case 'answer': return cmdAnswer(ctx, args);
    case 'handoff': return cmdHandoff(ctx, args);
    case 'resume': return cmdResume(ctx, args);
    case 'park': return cmdPark(ctx, args);
    case 'pack': return cmdPack(ctx, args);
    case 'migrate': return cmdOneHomeMigrate(ctx, args);
    default:
      throw fail('USAGE', 1, { message: 'unknown command', commands: COMMANDS });
  }
}

// In-process entry: no process globals are read or written, so tests and the
// built file share one code path. Returns { exit, stdout }, or a Promise of it for the asynchronous gate
// subcommands (`gate run`, `gate queue`, `gate push`: queue admission waits without blocking signals).
export function cliMain(argv, opts) {
  const args = parseArgs(argv);
  const json = !!args.flags.json;
  let result;
  let ctx = null;
  try {
    if (args.flags.version) {
      result = { outcome: 'VERSION', exit: 0, version: DO_IT_VERSION };
      return { exit: 0, stdout: json ? JSON.stringify(result) + '\n' : DO_IT_VERSION + '\n' };
    }
    if (!args.positionals.length || args.flags.help) {
      result = { outcome: 'USAGE', exit: args.flags.help ? 0 : 1, commands: COMMANDS };
    } else {
      // CP-03 R5-S1-M11: a hook stop names the host's cwd with --cwd and may run the spine from anywhere (the
      // hook spawns it from the plugin root, which always exists). The cwd's home is found from --cwd; when
      // that folder is gone or cannot be entered there is no cwd home, and the registry homes still gate.
      const stopCwd = args.positionals[0] === 'gate' && args.positionals[1] === 'stop' && typeof args.flags.cwd === 'string' && args.flags.cwd
        ? path.resolve((opts && opts.cwd) || '.', args.flags.cwd) : null;
      ctx = makeCtx({ cwd: stopCwd || (opts && opts.cwd), env: opts && opts.env });
      redactInit(ctx);
      result = dispatch(ctx, args);
    }
  } catch (e) {
    result = cliErrorResult(e);
  }
  if (result && typeof result.then === 'function') {
    return result.then((r) => cliFinish(r, ctx, json), (e) => cliFinish(cliErrorResult(e), ctx, json));
  }
  return cliFinish(result, ctx, json);
}

export function cliErrorResult(e) {
  if (e instanceof CliError) return { outcome: e.outcome, exit: e.exit, ...e.extra };
  return { outcome: 'INTERNAL_ERROR', exit: 1, message: String(e && e.message ? e.message : e) };
}

export function cliFinish(result, ctx, json) {
  const exit = typeof result.exit === 'number' ? result.exit : 0;
  result.exit = exit;
  if (ctx) {
    if (result.root === undefined) result.root = ctx.root;
    if (result.home === undefined) result.home = ctx.home;
  }
  // CP-03 R4-L4: redact after the outcome is decided. Every free-text field is redacted; the protocol
  // fields (outcome, exit) are the spine's own words and are never rewritten, so no secret value can turn
  // a STOP_REFUSED into something a host reads as "allowed".
  const shown = { ...redactValue(result), outcome: result.outcome, exit };
  const stdout = json ? JSON.stringify(shown) + '\n' : renderHuman(shown);
  if (ctx) redactFlushEvents(ctx, result);
  return { exit, stdout };
}

export function cmdStart(ctx, args) {
  const f = args.flags;
  if (typeof f.request !== 'string' || !f.request.trim()) throw fail('USAGE', 1, { message: 'start requires --request "<text>"' });
  const settings = loadSettings(ctx, args.sets);
  const runId = newRunId(ctx);
  const session = resolveSession(ctx, f);
  const size = f.size === undefined ? null : (/^\d+$/.test(String(f.size)) ? Number(f.size) : String(f.size));
  const state = newState(ctx, runId, {
    preset: typeof f.preset === 'string' ? f.preset : null,
    request: f.request,
    size,
    host: typeof f.host === 'string' ? f.host : settings.values.host.driver,
    owner: { session_id: session.id, cwd: ctx.cwd },
  });
  const routed = state.preset ? null : route(f.request);
  if (routed && routed.preset) {
    state.preset = routed.preset;
    if (state.size === null && routed.size !== null) state.size = routed.size;
  }
  fs.mkdirSync(path.join(runDir(ctx, runId), 'results'), { recursive: true });
  writeState(ctx, state);
  appendEvent(ctx, runId, { event: 'run_started', stage: state.stage, host: state.host, verdict: null });
  if (routed && routed.preset) {
    appendEvent(ctx, runId, { event: 'route', stage: state.stage, host: state.host, verdict: routed.preset, detail: { rule: routed.rule, model_call: false } });
  }
  const out = { outcome: 'STARTED', exit: 0, run_id: runId, status: state.status, preset: state.preset, root: ctx.root, home: ctx.home };
  // one-home CONTRACT 8: a draft Session Card in the ledger; conclude-it closes it. Never fails the start.
  const card = runCardWrite(ctx, state, session.id);
  if (card.card) out.ledger_card = card.card;
  if (card.error) out.ledger_card_error = card.error;
  // conclude-it closes the stub by x-do-it-run, read from DO_IT_RUN_ID. A host that sources an env file before each
  // command names it in DO_IT_ENV_FILE; the export then reaches every later command of the session.
  out.env = { DO_IT_RUN_ID: runId };
  if (typeof ctx.env.DO_IT_ENV_FILE === 'string' && ctx.env.DO_IT_ENV_FILE) {
    try { appendLine(ctx.env.DO_IT_ENV_FILE, 'export DO_IT_RUN_ID=' + runId); out.env_file = ctx.env.DO_IT_ENV_FILE; } catch (e) { out.env_file_error = String(e && e.message ? e.message : e); }
  }
  // the stop gate finds this run from any cwd the session stops in (CP-03 R3-S1-H7)
  const regErr = registerSessionRun(ctx, session.id, runId);
  if (regErr) out.session_registry_error = regErr;
  // an explicit id outranks the host's live one (2.1); say so, since only the recorded id is gated
  if (session.conflict) out.session_conflict = session.conflict;
  return out;
}

export function cmdStatus(ctx, args) {
  const runId = selectRunId(ctx, args.flags);
  const removed = cleanStaleTmp(runDir(ctx, runId)) + cleanStaleTmp(path.join(runDir(ctx, runId), 'results'));
  const state = loadState(ctx, runId);
  return {
    outcome: 'STATUS',
    exit: 0,
    run_id: runId,
    status: state.status,
    preset: state.preset,
    stage: state.stage,
    host: state.host,
    root: ctx.root,
    home: ctx.home,
    slices: state.slices,
    handoffs: state.handoffs,
    stop_refusals: state.stop_refusals,
    run_verdict: state.run_verdict === undefined ? null : state.run_verdict,
    last_take_over: takeOvers(state).pop() || null,
    board: renderBoard(rowsForRun(readFinishLine(ctx), runId, adoptsUnattributed(state))),
    stale_tmp_removed: removed,
    unreadable_runs: unreadableRuns(ctx),
  };
}

export const GATE_SUBCOMMANDS = ['verify', 'conclude', 'advance', 'build', 'stop', 'route', 'ceiling', 'escalate', 'run', 'results', 'decide', 'queue', 'push', 'train', 'nightly', 'schedule'];

export function cmdGate(ctx, args) {
  const sub = args.positionals[1];
  switch (sub) {
    case 'verify': return gateVerify(ctx, args);
    case 'conclude': return gateConclude(ctx, args);
    case 'advance': return gateAdvance(ctx, args);
    case 'build': return gateBuild(ctx, args);
    case 'stop': return gateStop(ctx, args);
    case 'route': return gateRoute(ctx, args);
    case 'ceiling': return gateCeiling(ctx, args);
    case 'escalate': return gateEscalate(ctx, args);
    // test gates (resumable test gates, CONTRACT §3, §11 A7): run-free, never selectRunId, no .do-it/ needed
    case 'run': return gateRunCmd(ctx, args);
    case 'results': return gateResultsCmd(ctx, args);
    case 'decide': return gateDecideCmd(ctx, args);
    case 'queue': return gateQueueCmd(ctx, args);
    case 'push': return gatePushCmd(ctx, args);
    case 'train': return gateTrainCmd(ctx, args);
    case 'nightly': return gateNightlyCmd(ctx, args);
    case 'schedule': return gateScheduleCmd(ctx, args);
    default:
      throw fail('USAGE', 1, { message: 'gate needs a subcommand', subcommands: GATE_SUBCOMMANDS });
  }
}

export function gateAdvance(ctx, args) {
  const to = args.flags.to;
  if (typeof to !== 'string') throw fail('USAGE', 1, { message: 'gate advance requires --to STATUS' });
  const runId = selectRunId(ctx, args.flags);
  const state = loadState(ctx, runId);
  const moved = advanceRunStatus(ctx, state, to);
  return { outcome: 'ADVANCED', exit: 0, run_id: runId, from: moved.from, status: moved.to };
}

// gate escalate --reason "<text>": hand a run that already waits on the owner (NEEDS_HUMAN, with an open
// owner-pack question) or has FAILED over to the owner for good. It starts only from a status that already
// does not gate a stop, so it never switches a gate off (CP-03 R3-S1-H6); the reason is kept in the event.
export const ESCALATE_FROM = ['NEEDS_HUMAN', 'FAILED'];
export function gateEscalate(ctx, args) {
  const f = args.flags;
  // CP-03 R6-S1-L4: the same reason rule as every status that ends the gate (no placeholder, no invisible text)
  const reason = cleanReason(f.reason);
  if (!reason) throw fail('USAGE', 1, { message: 'gate escalate requires --reason "<why the owner must take the run>" (a placeholder or invisible text is no reason)' });
  const runId = selectRunId(ctx, f);
  const state = loadState(ctx, runId);
  if (!ESCALATE_FROM.includes(state.status)) {
    throw fail('TRANSITION_REFUSED', 1, { from: state.status, to: 'ESCALATED', allowed_from: ESCALATE_FROM, message: 'gate escalate starts only from a run that already waits on the owner or has failed' });
  }
  const open = openPackQuestions(ctx, runId);
  if (state.status === 'NEEDS_HUMAN' && !open.length) {
    throw fail('TRANSITION_REFUSED', 1, { from: state.status, to: 'ESCALATED', message: 'no open owner-pack question: nothing hands the run to the owner' });
  }
  // CP-03 R4-S1-H8: ESCALATED is terminal, so the owner must find it waiting in the pack. From FAILED with no
  // open question, the reason itself becomes one (and the failure's recorded cause goes with it).
  let question = null;
  if (state.status === 'FAILED' && !open.length) {
    const cause = state.status_reason && state.status_reason.status === 'FAILED' ? state.status_reason.reason : null;
    const added = packAppend(ctx, runId, [{
      kind: 'escalation',
      source: 'gate-escalate',
      text: 'The run failed and was escalated to you: ' + reason + (cause ? ' (recorded cause: ' + cause + ')' : '') + '. Restart it, or close it with its open rows as residuals?',
      options: ['restart run', 'close with residuals'],
      recommendation: 'restart run',
      default: null,
      reversible: true,
    }]);
    if (!added.length && !openPackQuestions(ctx, runId).length) {
      throw fail('TRANSITION_REFUSED', 1, { from: state.status, to: 'ESCALATED', message: 'the escalation question could not be written to the owner pack' });
    }
    question = added.length ? added[0].n : null;
  }
  const from = state.status;
  state.status = 'ESCALATED';
  state.status_reason = { status: 'ESCALATED', reason, stage: state.stage, at: ctx.now() };
  writeState(ctx, state);
  appendEvent(ctx, runId, { event: 'escalated', stage: state.stage, host: state.host, verdict: 'ESCALATED', detail: { from, reason, ...(question ? { question } : {}) } });
  return { outcome: 'ESCALATED', exit: 0, run_id: runId, from, status: 'ESCALATED', reason, ...(question ? { pack_question: question } : {}) };
}
