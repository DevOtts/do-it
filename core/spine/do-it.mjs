#!/usr/bin/env node
// do-it spine: built by core/spine/build.mjs from core/spine/src. Do not edit.
import cp from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EMBEDDED_SCHEMAS = {"answers.schema.json":{"$id":"do-it-answers/1","title":"answers.json: the parsed owner reply, deterministic (no timestamps)","type":"object","required":["pack_id","answers","pending","complete"],"properties":{"pack_id":{"type":"string","minLength":1},"complete":{"type":"boolean"},"pending":{"type":"array","items":{"type":"integer","minimum":1}},"answers":{"type":"array","items":{"type":"object","required":["n","answer","source","free_text"],"properties":{"n":{"type":"integer","minimum":1},"answer":{"type":"string"},"source":{"enum":["reply","recommendation","default"]},"free_text":{"type":"boolean"}},"additionalProperties":false}}},"additionalProperties":false},"do-it-state.1.schema.json":{"$id":"do-it-state/1","title":"do-it run state (written only by the spine)","type":"object","required":["schema","run_id","preset","request","status","size","host","stage","slices","gates","handoffs","stop_refusals","review","created_at","updated_at"],"properties":{"schema":{"const":"do-it-state/1"},"run_id":{"type":"string","minLength":1},"preset":{"type":["string","null"]},"request":{"type":"string"},"status":{"enum":["INTAKE","PLANNING","AWAIT_RATIFY","BUILDING","VERIFYING","REVIEWING","FIXING","DEPLOYING","PROVING","CONCLUDING","DONE","NEEDS_HUMAN","PARKED","BLOCKED","FAILED","PARTIAL_FAILURE","ROLLED_BACK","ESCALATED"]},"size":{"type":["integer","string","null"]},"host":{"type":["string","null"]},"stage":{"type":["string","null"]},"slices":{"type":"array","items":{"type":"object","required":["id","status"],"properties":{"id":{"type":"string","minLength":1},"lane":{"type":["string","null"]},"tier":{"type":["string","null"]},"wave":{"type":["string","null"]},"status":{"type":"string"},"attempts":{"type":"integer","minimum":0},"escalations":{"type":"integer","minimum":0}}}},"gates":{"type":"object"},"handoffs":{"type":"integer","minimum":0},"stop_refusals":{"type":"integer","minimum":0},"review":{"type":"object","required":["round","exit"],"properties":{"round":{"type":"integer","minimum":0},"exit":{"type":["string","null"]}}},"created_at":{"type":"string","minLength":1},"updated_at":{"type":"string","minLength":1},"ceiling":{"type":["string","object","null"]},"park":{"type":["object","null"]},"handoff_state":{"type":["string","object","null"]},"run_verdict":{"enum":["DONE_ALL_VERIFIED","DONE_WITH_RESIDUALS","BLOCKED","NEEDS_RESET","USAGE_LIMIT",null]},"deploy":{"type":["object","null"]},"last_journal":{"type":["string","null"]}}},"events.schema.json":{"$id":"do-it-event/1","title":"events.jsonl row (trace fields frozen for v2 exporters)","type":"object","required":["ts","run_id","slice_id","stage","persona","tier","model","host","event","parent_id","verdict"],"properties":{"ts":{"type":"string","minLength":1},"run_id":{"type":"string","minLength":1},"slice_id":{"type":["string","null"]},"stage":{"type":["string","null"]},"persona":{"type":["string","null"]},"tier":{"type":["string","null"]},"model":{"type":["string","null"]},"host":{"type":["string","null"]},"event":{"type":"string","minLength":1},"parent_id":{"type":["string","null"]},"verdict":{"type":["string","null"]},"detail":{"type":["object","string","null"]}},"additionalProperties":false},"finish-line.schema.json":{"$id":"do-it-finish-line/1","title":"finish-line.json: rows that must all become terminal","type":"object","required":["rows"],"properties":{"rows":{"type":"array","items":{"type":"object","required":["id","kind","state"],"properties":{"id":{"type":"string","minLength":1},"kind":{"enum":["wave","package","dod"]},"state":{"enum":["OPEN","DONE","PARKED","BLOCKED"]},"evidence":{"type":["string","null"]},"owner_question":{"type":["string","null"]},"reason":{"type":["string","null"]},"archived_to":{"type":["string","null"]},"run_id":{"type":["string","null"]}}}}}},"gate-manifest.1.schema.json":{"$id":"do-it-gate-manifest/1","title":"rtg-manifest/1: the per-run manifest a gate run hands to its runner adapter (names, paths, digests, HMACs; never a value)","type":"object","required":["schema","run_id","scope","leg","clean","runner","lines","components","hashes","wide_patterns","wide_hits","wide_all","tree","dirty","never","env_names","env_files"],"additionalProperties":false,"properties":{"schema":{"const":"rtg-manifest/1"},"run_id":{"type":"string","pattern":"^g-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4}$"},"scope":{"enum":["edit","push","train","nightly"]},"leg":{"type":"string","minLength":1},"clean":{"type":"boolean"},"runner":{"enum":["jest","pytest","vitest"]},"lines":{"type":"array","items":{"type":"string","minLength":1}},"argv_sha":{"type":"string","pattern":"^[0-9a-f]{64}$"},"components":{"type":"object","additionalProperties":false,"properties":{"gate":{"type":"string","pattern":"^[0-9a-f]{64}$"},"core":{"type":"string","pattern":"^[0-9a-f]{64}$"},"installed":{"type":["string","null"],"pattern":"^[0-9a-f]{64}$"},"env":{"type":"string","pattern":"^[0-9a-f]{64}$"},"platform":{"type":["string","null"],"pattern":"^[0-9a-f]{64}$"}}},"hashes":{"type":"object","additionalProperties":{"type":"string","pattern":"^([0-9a-f]{64}|-)$"}},"wide_patterns":{"type":"object","required":["node","python"],"additionalProperties":false,"properties":{"node":{"type":"string"},"python":{"type":"string"}}},"wide_hits":{"type":"array","items":{"type":"string"}},"wide_all":{"type":"boolean"},"tree":{"type":"string","pattern":"^[0-9a-f]{64}$"},"dirty":{"type":"array","items":{"type":"string"}},"never":{"type":"array","items":{"type":"string"}},"env_names":{"type":"array","items":{"type":"string"}},"env_files":{"type":"array","items":{"type":"string"}},"platform_expect":{"type":["array","null"],"items":{"type":"string"}},"store_dir":{"type":["string","null"]},"reason":{"type":["string","null"]}}},"gate-result.1.schema.json":{"$id":"do-it-gate-result/1","title":"gate results store row (one canonical JSON line of results.jsonl)","type":"object","required":["schema","type","run_id","at","crc"],"additionalProperties":false,"properties":{"schema":{"const":"do-it-gate-result/1"},"type":{"enum":["start","finish","run_start","run_end","clean"]},"run_id":{"type":"string","pattern":"^g-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4}$"},"at":{"type":"string","pattern":"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,9})?Z$"},"file":{"type":"string","minLength":1},"leg":{"type":"string","minLength":1,"pattern":"^[A-Za-z0-9_.:-]+$"},"scope":{"enum":["edit","push","train","nightly"]},"key":{"type":"string","pattern":"^[0-9a-f]{64}$"},"components":{"type":"object","additionalProperties":false,"properties":{"gate":{"type":"string","pattern":"^[0-9a-f]{64}$"},"runner":{"type":"string","pattern":"^[0-9a-f]{64}$"},"core":{"type":"string","pattern":"^[0-9a-f]{64}$"},"installed":{"type":"string","pattern":"^[0-9a-f]{64}$"},"env":{"type":"string","pattern":"^[0-9a-f]{64}$"},"platform":{"type":"string","pattern":"^[0-9a-f]{64}$"},"deps":{"type":"string","pattern":"^[0-9a-f]{64}$"},"class":{"enum":["NARROW","WIDE"]},"tree":{"type":"string","pattern":"^[0-9a-f]{64}$"}}},"result":{"enum":["PASS","FAIL","SKIPPED","DESELECTED"]},"retried":{"type":"boolean"},"counts":{"type":"object","required":["passed","failed","skipped","pending"],"additionalProperties":false,"properties":{"passed":{"type":"integer","minimum":0},"failed":{"type":"integer","minimum":0},"skipped":{"type":"integer","minimum":0},"pending":{"type":"integer","minimum":0}}},"exec_error":{"type":"boolean"},"duration_ms":{"type":"integer","minimum":0},"failure_ref":{"type":["string","null"],"pattern":"^failures/[0-9a-f]{64}\\.txt$"},"clean":{"type":"boolean"},"tree_dirty":{"type":"boolean"},"tainted":{"type":"boolean"},"reason":{"type":["string","null"]},"verdict":{"type":"string","pattern":"^[A-Z][A-Z_]*$"},"pid":{"type":"integer","minimum":1},"pid_start":{"type":["string","null"]},"crc":{"type":"string","pattern":"^[0-9a-f]{16}$"}}},"it-result.1.schema.json":{"$id":"it-result/1","title":"Result file every stage writes as its last act","type":"object","required":["schema","stage","run_id","status","exit_code"],"properties":{"schema":{"const":"it-result/1"},"stage":{"enum":["prompt-it","plan-it","build-it","review-it","deploy-it","conclude-it","reconcile-it"]},"run_id":{"type":"string","minLength":1},"slice_id":{"type":["string","null"]},"version":{"type":["string","null"]},"head_sha":{"type":["string","null"]},"status":{"enum":["ok","needs_human","blocked","failed","context_reset","usage_limit"]},"exit_code":{"type":"integer","minimum":0,"maximum":3},"verdicts":{"type":"array","items":{"type":"object","required":["row","verdict"],"properties":{"row":{"type":"string","minLength":1},"verdict":{"enum":["VERIFIED","IMPLEMENTED-NOT-VERIFIED","BLOCKED"]},"evidence":{"type":["string","null"]},"real":{"type":"boolean"}}}},"reason":{"type":["string","null"]},"run_verdict":{"enum":["DONE_ALL_VERIFIED","DONE_WITH_RESIDUALS","BLOCKED","NEEDS_RESET","USAGE_LIMIT",null]},"next":{"type":["object","null"]},"pending_human":{"type":["object","null"]},"artifacts":{"type":"array","items":{"type":"object","required":["path"],"properties":{"path":{"type":"string"},"kind":{"type":["string","null"]},"sha256":{"type":["string","null"]}}}},"resume":{"type":["object","null"]},"tokens":{"type":["object","null"]},"rollback":{"type":"boolean"},"legs":{"type":"array","items":{"type":"object","required":["leg","state"],"properties":{"leg":{"type":"string","minLength":1},"state":{"enum":["DEPLOYED_VERIFIED","DEPLOYED_UNVERIFIED","HELD","FAILED","NEEDS_HUMAN","ROLLED_BACK","ROLLBACK_FAILED"]},"evidence":{"type":["string","null"]},"compensate":{"type":["string","object","array","null"]}}}}}},"ledger.schema.json":{"$id":"do-it-ledger/1","title":"ledger.json: latest verdict and evidence per DoD row","type":"object","required":["schema","run_id","rows"],"properties":{"schema":{"const":"do-it-ledger/1"},"run_id":{"type":"string","minLength":1},"rows":{"type":"array","items":{"type":"object","required":["row","verdict","evidence","evidence_sha256","real","recorded_at","updated_at"],"properties":{"row":{"type":"string","minLength":1},"verdict":{"enum":["VERIFIED","IMPLEMENTED-NOT-VERIFIED","BLOCKED"]},"evidence":{"type":["string","null"]},"evidence_path":{"type":["string","null"]},"evidence_sha256":{"type":["string","null"]},"real":{"type":"boolean"},"reason":{"type":["string","null"]},"recorded_at":{"type":"string","minLength":1},"updated_at":{"type":"string","minLength":1}}}}}},"owner-pack.schema.json":{"$id":"do-it-owner-pack/1","title":"owner-pack.json: the single set of questions for the human","type":"object","required":["pack_id","run_id","questions","created_at"],"properties":{"pack_id":{"type":["string","null"]},"run_id":{"type":"string","minLength":1},"created_at":{"type":"string","minLength":1},"questions":{"type":"array","items":{"type":"object","required":["n","kind","text","options","recommendation","default","reversible"],"properties":{"n":{"type":"integer","minimum":1},"kind":{"type":"string","minLength":1},"text":{"type":"string","minLength":1},"options":{"type":"array","items":{"type":"string"}},"recommendation":{"type":["string","null"]},"default":{"type":["string","null"]},"reversible":{"type":"boolean"},"source":{"type":"string","minLength":1},"status":{"enum":["withdrawn"]},"withdrawn_at":{"type":"string"},"withdrawn_reason":{"type":"string"}},"additionalProperties":false}}},"additionalProperties":false},"readiness.schema.json":{"$id":"do-it-readiness/1","title":"plan/READINESS.json: the verdict that lets a build start (G-8)","type":"object","required":["decisions","preflight"],"properties":{"decisions":{"type":["array","object"]},"preflight":{"type":"object","required":["passed"],"properties":{"passed":{"type":"boolean"}}},"credentials":{"type":"array","items":{"type":"string","minLength":1}},"owner_dependent_slices":{"type":"integer","minimum":0},"review_checkpoints":{"type":"object","required":["schema","count","checkpoints"],"properties":{"schema":{"const":"review-checkpoints/1"},"count":{"type":"integer","minimum":0},"level":{"enum":["none","light","standard","heightened","full"]},"checkpoints":{"type":"array","items":{"type":"object","required":["id","kind","evidence"],"properties":{"id":{"type":"string","pattern":"^CP-\\d{2}$"},"kind":{"enum":["phase","wave","adversarial","pre-merge","pre-release"]},"evidence":{"type":"string","minLength":1},"at":{"type":"string"},"review":{"type":"string"},"blocks":{"type":"string"},"gates":{"type":"array","minItems":1,"items":{"enum":["dependents","promotion","merge","release"]}},"covers":{"type":"array","items":{"type":"string","minLength":1}}}}}}},"slices":{"type":"array","items":{"type":"object","required":["id"],"properties":{"id":{"type":"string","minLength":1},"lane":{"type":["string","null"]},"tier":{"type":["string","null"]},"class":{"enum":["deterministic","gather","implementation","hard",null]},"depends_on":{"type":"array","items":{"type":"string"}},"wave":{"type":["string","null"]},"depends_on_owner_answer":{"type":"boolean"}}}}}},"settings.schema.json":{"$id":"do-it-settings/1","title":"do-it settings (workspace, global or merged)","type":"object","additionalProperties":false,"properties":{"version":{"const":1},"interaction":{"type":"object","additionalProperties":false,"properties":{"owner_pack":{"enum":["auto","native","html","markdown"]},"fallback":{"type":"array","items":{"enum":["native","html","markdown"]}}}},"host":{"type":"object","additionalProperties":false,"properties":{"driver":{"type":"string","minLength":1},"alias":{"type":["string","null"]}}},"isolation":{"type":"object","additionalProperties":false,"properties":{"driver":{"type":"string","minLength":1}}},"state":{"type":"object","properties":{"backend":{"type":"string","minLength":1}},"additionalProperties":{"type":"object"}},"secrets":{"type":"object","additionalProperties":false,"properties":{"provider":{"enum":["file","env","aws-secrets-manager","onepassword","1password"]},"ref":{"type":"string"}}},"handoff":{"type":"object","additionalProperties":false,"properties":{"mode":{"enum":["auto","ask"]},"max_per_run":{"type":"integer","minimum":1}}},"review":{"type":"object","additionalProperties":false,"properties":{"max_rounds":{"type":"integer","minimum":1},"cost_cap_tokens":{"type":"integer","minimum":1}}},"tiers":{"type":"object","additionalProperties":false,"properties":{"T1":{"type":"string"},"T2":{"type":"string"},"T3":{"type":"string"}}},"ceilings":{"type":"object","additionalProperties":false,"properties":{"warn_tokens":{"type":"integer","minimum":0},"warn_pct":{"type":"number","minimum":0,"maximum":100},"block_tokens":{"type":"integer","minimum":0},"block_pct":{"type":"number","minimum":0,"maximum":100}}},"stop_gate":{"type":"object","additionalProperties":false,"properties":{"patience":{"type":"integer","minimum":0}}},"observability":{"type":"object","additionalProperties":false,"properties":{"provider":{"type":"string","minLength":1}}},"gates":{"type":"object","additionalProperties":false,"properties":{"on_push":{"type":["string","null"],"minLength":1},"on_train_complete":{"type":["string","null"],"minLength":1},"nightly":{"type":["string","null"],"minLength":1},"peak_mb":{"type":["integer","null"],"minimum":1},"reuse":{"type":"object","additionalProperties":false,"properties":{"core":{"type":"array","items":{"type":"string"}},"always_run":{"type":"array","items":{"type":"string"}},"never_reuse":{"type":"array","items":{"type":"string"}},"env":{"type":"array","items":{"type":"string"}},"env_files":{"type":"array","items":{"type":"string"}}}},"inert":{"type":"array","items":{"type":"string"}},"queue":{"type":"object","additionalProperties":false,"properties":{"budget_pct":{"type":["integer","null"],"minimum":1,"maximum":90},"timeout_s":{"type":["integer","null"],"minimum":1},"swap_used_max_mb":{"type":["integer","null"],"minimum":0}}}}}}},"token-meter.schema.json":{"$id":"do-it-token-meter/1","title":"token-meter.jsonl row: the event fields plus usage fields","type":"object","required":["ts","run_id","slice_id","stage","persona","tier","model","host","event","parent_id","verdict","tokens_in","tokens_out","cache_read","cache_write","estimated","source"],"properties":{"ts":{"type":"string","minLength":1},"run_id":{"type":"string","minLength":1},"slice_id":{"type":["string","null"]},"stage":{"type":["string","null"]},"persona":{"type":["string","null"]},"tier":{"type":["string","null"]},"model":{"type":["string","null"]},"host":{"type":["string","null"]},"event":{"type":"string","minLength":1},"parent_id":{"type":["string","null"]},"verdict":{"type":["string","null"]},"tokens_in":{"type":["integer","null"],"minimum":0},"tokens_out":{"type":["integer","null"],"minimum":0},"cache_read":{"type":["integer","null"],"minimum":0},"cache_write":{"type":["integer","null"],"minimum":0},"estimated":{"type":"boolean"},"source":{"enum":["provider","estimate","unknown"]},"extra":{"type":["object","null"]}},"additionalProperties":false}};

// ---- paths/do-it-paths.mjs ----
// do-it-paths: where every *-it stage keeps its files in a project (one-home CONTRACT sections 2-5).
// Canonical source: do-it core/paths/do-it-paths.mjs. Companions vendor this file BYTE-IDENTICAL;
// change it only here, then re-copy. Zero dependencies, Node >= 18, no writes except ensureDir.
// Names no host: a host adapter maps its own project variable to DO_IT_PROJECT_DIR.




const DO_IT_PATHS_VERSION = '1.3.0';
const DO_IT_STAGES = ['prompt', 'plan', 'build', 'review', 'deploy', 'conclude', 'reconcile'];

// stage -> kind -> { sub: path under home, legacy: old folder names (priority order), readOnly: legacy names never written }
// kind '' is the stage folder itself.
const DO_IT_LAYOUT = {
  prompt: { '': { sub: 'prompt', legacy: [] } },
  plan: { '': { sub: 'plan', legacy: ['.plan-it'] } },
  build: {
    '': { sub: 'build', legacy: [] },
    state: { sub: 'build/state', legacy: ['.taskstate'], checkoutLocal: true },
    reports: { sub: 'build/reports', legacy: ['.build-it-reports', '.fable-it-reports'], readOnly: ['.fable-it-reports'] },
  },
  review: {
    '': { sub: 'review', legacy: [] },
    state: { sub: 'review/state', legacy: ['.review-it'] },
  },
  deploy: { '': { sub: 'deploy', legacy: ['.deploy-it'] } },
  conclude: { '': { sub: 'conclude', legacy: ['.conclude-it'] } },
  reconcile: { '': { sub: 'reconcile', legacy: [] } },
};

// Stage folders other writers share: only these entries (the stage owner's own files) make the new folder "in use".
// The spine keeps READINESS.json, DECISIONS.md, reviews/ and more in plan/, which must not pull plan-it off .plan-it/.
// A stage without an entry here: any entry counts.
const DO_IT_OWNED_ENTRIES = {
  plan: { names: ['state.json', 'SHARED-CONTEXT.md', 'SQUAD-BRIEF.md', 'brand.json', 'archive', 'done', 'steps'], suffixes: ['.state.json'] },
};

function dipRealpath(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}

function dipEnv(opts) {
  return (opts && opts.env) || process.env;
}

function dipGit(dir, env) {
  try {
    const out = cp.execFileSync('git', ['rev-parse', '--show-toplevel', '--git-common-dir'], {
      cwd: dir,
      env: { ...process.env, ...env },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).split('\n');
    if (!out[0] || !out[1]) return null;
    const top = dipRealpath(out[0].trim());
    const common = dipRealpath(path.resolve(dir, out[1].trim()));
    const main = path.basename(common) === '.git' ? path.dirname(common) : top;
    return { top, main: dipRealpath(main) };
  } catch {
    return null;
  }
}

// The anchor (CONTRACT 2): explicit opts.project, else DO_IT_PROJECT_DIR, else opts.cwd, else process.cwd().
// Amendment A5: DO_IT_PROJECT_DIR anchors only when cwd is outside git or in the SAME repository as the project.
// When cwd is in another repository (a nested or sibling repo after a `cd`), cwd's repository wins, so every repo
// keeps its own home (D7). An explicit opts.project always wins (callers that name a repo on purpose).
// Returns { project, cwd, git: {top, main} | null, cwdGit: {top, main} | null }.
function resolveProject(opts = {}) {
  const env = dipEnv(opts);
  const cwd = dipRealpath(opts.cwd || process.cwd());
  const raw = opts.project || env.DO_IT_PROJECT_DIR || cwd;
  let project = dipRealpath(path.resolve(cwd, raw));
  let git = dipGit(project, env);
  let cwdGit = cwd === project ? git : dipGit(cwd, env);
  if (!opts.project && project !== cwd && cwdGit && (!git || git.main !== cwdGit.main)) {
    project = cwd;
    git = cwdGit;
  }
  return { project, cwd, git, cwdGit };
}

function dipBase(info) {
  return info.git ? info.git.main : info.project;
}

// CONTRACT 2: DO_IT_HOME (resolved against the project) is the home itself; else <main checkout>/.do-it; else <project>/.do-it.
function doItHome(opts = {}) {
  return dipHome(resolveProject(opts), dipEnv(opts));
}

function dipHome(info, env) {
  if (env.DO_IT_HOME) return dipRealpath(path.resolve(info.project, env.DO_IT_HOME));
  return path.join(dipBase(info), '.do-it');
}

// The checkout that owns checkout-local files (build state): the checkout of the current directory when it belongs to
// the same repository as the project (a worktree of it), else the project's own checkout, else the project.
function dipCheckout(info) {
  if (info.git && info.cwdGit && info.cwdGit.main === info.git.main) return info.cwdGit.top;
  return info.git ? info.git.top : info.project;
}

function dipEntry(stage, kind) {
  const s = DO_IT_LAYOUT[stage];
  if (!s) throw new TypeError('do-it-paths: unknown stage ' + JSON.stringify(stage) + ' (one of ' + DO_IT_STAGES.join(', ') + ')');
  const e = s[kind || ''];
  if (!e) throw new TypeError('do-it-paths: stage ' + stage + ' has no kind ' + JSON.stringify(kind) + ' (kinds: ' + Object.keys(s).map((k) => k || '(none)').join(', ') + ')');
  return e;
}

function dipStageDir(info, env, stage, kind) {
  const e = dipEntry(stage, kind);
  if (e.checkoutLocal && !env.DO_IT_HOME) return path.join(dipCheckout(info), '.do-it', e.sub);
  return path.join(dipHome(info, env), e.sub);
}

// The one-line notices a stage prints once per run when stageDirActive answers a legacy folder.
const DO_IT_NOTICE_LEGACY = 'legacy folder <dir> in use — run do-it migrate';
const DO_IT_NOTICE_NESTED = 'sub-project plan folder <dir> in use (do-it migrate leaves nested plan folders in place)';

function dipInside(child, parent) {
  return child.startsWith(parent + path.sep);
}

// Amendment A4: sub-projects keep their own .plan-it (<repo>/docs/.plan-it). For stage plan the NEAREST .plan-it
// walking up from cwd wins. The walk stops below the project's main checkout (or project) when cwd is inside it,
// else below cwd's own checkout toplevel; the root .plan-it itself is the ordinary legacy folder.
function dipNestedPlan(info) {
  const base = dipBase(info);
  const stop = dipInside(info.cwd, base) ? base : (info.cwdGit ? info.cwdGit.top : null);
  if (!stop || !dipInside(info.cwd, stop)) return null;
  for (let d = info.cwd; dipInside(d, stop); d = path.dirname(d)) {
    const p = path.join(d, '.plan-it');
    if (dipIsDir(p)) return p;
  }
  return null;
}

function dipLegacy(info, stage, kind) {
  const e = dipEntry(stage, kind);
  const base = e.checkoutLocal ? dipCheckout(info) : dipBase(info);
  const out = e.legacy.map((name) => path.join(base, name));
  if (stage === 'plan' && !kind) {
    const nested = dipNestedPlan(info);
    if (nested) out.unshift(nested);
  }
  return out;
}

// CONTRACT 4: the new location of a stage folder. kind: undefined | 'state' | 'reports' (where the stage has one).
function stageDir(stage, opts = {}) {
  return dipStageDir(resolveProject(opts), dipEnv(opts), stage, opts.kind);
}

// CONTRACT 4: the old folders of a stage, priority order, for READ fallback. Build state is checkout-local, so its
// old folder (.taskstate) is looked up in the same checkout as the new one.
function legacyDirs(stage, opts = {}) {
  return dipLegacy(resolveProject(opts), stage, opts.kind);
}

function dipIsDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

// A stage folder is in use when it holds at least one entry the stage owner wrote (see DO_IT_OWNED_ENTRIES).
function dipInUse(dir, stage) {
  if (!dipIsDir(dir)) return false;
  const own = DO_IT_OWNED_ENTRIES[stage];
  const mine = (n) => !own || own.names.includes(n) || own.suffixes.some((s) => n.endsWith(s));
  try { return fs.readdirSync(dir).some(mine); } catch { return false; }
}

// CONTRACT 5: the ONE folder readers and writers use, decided per stage folder, never per file.
//   new folder in use                    -> { dir: new, legacy: false }
//   else first existing writable legacy  -> { dir: legacy, legacy: true }
//   else                                 -> { dir: new, legacy: false }
// A legacy name that is a link to the new folder (left by `do-it migrate`) counts as the new folder.
// readOnly lists existing legacy folders that are read but never written (.fable-it-reports).
// Plan only (A4): a sub-project .plan-it nearest to cwd wins over everything -> { dir, legacy: true, nested: true }.
function stageDirActive(stage, opts = {}) {
  const info = resolveProject(opts);
  const env = dipEnv(opts);
  const e = dipEntry(stage, opts.kind);
  const dir = dipStageDir(info, env, stage, opts.kind);
  if (stage === 'plan' && !opts.kind) {
    const nested = dipNestedPlan(info);
    if (nested) return { dir: nested, legacy: true, nested: true, readOnly: [] };
  }
  const legacy = dipLegacy(info, stage, opts.kind);
  const ro = e.readOnly || [];
  const readOnly = legacy.filter((p) => ro.includes(path.basename(p)) && dipIsDir(p) && dipRealpath(p) !== dipRealpath(dir));
  if (dipInUse(dir, stage)) return { dir, legacy: false, readOnly };
  for (const p of legacy) {
    if (ro.includes(path.basename(p)) || !dipIsDir(p)) continue;
    if (dipRealpath(p) === dipRealpath(dir)) return { dir, legacy: false, readOnly };
    return { dir: p, legacy: true, readOnly };
  }
  return { dir, legacy: false, readOnly };
}

// The notice for an active folder ({dir, legacy, nested} from stageDirActive), or null for a new folder.
function stageNotice(active) {
  if (!active || !active.legacy) return null;
  return (active.nested ? DO_IT_NOTICE_NESTED : DO_IT_NOTICE_LEGACY).replace('<dir>', active.dir);
}

// CONTRACT 5 locks: a lock file (RUNLOCK, router.lock) is held when it exists in the new folder OR any legacy folder.
// Returns the held path, or null.
function heldLock(stage, file, opts = {}) {
  const info = resolveProject(opts);
  const dirs = [dipStageDir(info, dipEnv(opts), stage, opts.kind), ...dipLegacy(info, stage, opts.kind)];
  for (const d of dirs) {
    const p = path.join(d, file);
    try { fs.lstatSync(p); return p; } catch { /* not here */ }
  }
  return null;
}

// CONTRACT 4/8: the session-history ledger, <main checkout or project>/.agents/history. Ignores DO_IT_HOME.
function ledgerDir(opts = {}) {
  return path.join(dipBase(resolveProject(opts)), '.agents', 'history');
}

// The only write: create a folder (and parents) when missing. Returns the folder.
function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ---- answer.mjs ----
function answersPath(ctx, runId) { return path.join(runDir(ctx, runId), 'answers.json'); }
function renderRecordPath(ctx, runId) { return path.join(runDir(ctx, runId), 'owner-pack.render.json'); }

function loadPackChecked(ctx, runId) {
  const pack = readJsonIfExists(packPath(ctx, runId));
  if (!pack) throw fail('NO_PACK', 1, { run_id: runId, message: 'no owner-pack.json for this run' });
  const errors = validateSchema(loadSchemaFile('owner-pack.schema.json'), pack);
  if (errors.length) throw fail('PACK_INVALID', 1, { errors });
  return pack;
}

// Adversarial guard: the pack on disk must still be the one the owner was shown.
function packGuard(ctx, runId, pack) {
  const current = packIdOf(pack.questions);
  const rec = readJsonIfExists(renderRecordPath(ctx, runId));
  let shown = rec ? rec.pack_id : null;
  if (rec && rec.file && fs.existsSync(rec.file) && fs.statSync(rec.file).isFile()) {
    const text = readText(rec.file);
    const m = /name="pack-id" content="([0-9a-f]+)"/.exec(text) || /<!-- pack-id: ([0-9a-f]+) -->/.exec(text);
    if (m) shown = m[1];
  }
  if (pack.pack_id !== current || (shown !== null && shown !== current)) {
    throw fail('PACK_CHANGED', 1, { run_id: runId, pack_id: current, shown_pack_id: shown, message: 'owner-pack.json changed after it was rendered; render it again' });
  }
  return current;
}

function emit(ctx, runId, state, event, verdict, detail) {
  appendEvent(ctx, runId, { event, stage: state.stage, host: state.host, verdict, detail });
}

function readAnswers(ctx, runId) {
  const doc = readJsonIfExists(answersPath(ctx, runId));
  return doc && Array.isArray(doc.answers) ? doc.answers : [];
}

function cmdAnswer(ctx, args) {
  const f = args.flags;
  const hasReply = typeof f.reply === 'string';
  const hasRender = f.render !== undefined && f.render !== false;
  if (!hasReply && !hasRender && !f.finalize) throw fail('USAGE', 1, { message: 'answer needs --reply "<text>", --render MODE or --finalize' });
  const runId = selectRunId(ctx, f);
  const state = loadState(ctx, runId);
  const pack = loadPackChecked(ctx, runId);
  if (!pack.questions.some((q) => q.status !== 'withdrawn')) return { outcome: 'NO_QUESTIONS', exit: 0, run_id: runId };
  if (hasReply || f.finalize) return answerApply(ctx, runId, state, pack, f, hasReply);
  return answerRender(ctx, runId, state, pack, f);
}

// Withdrawn questions stay in owner-pack.json (and in its id) but are never asked or counted.
function activePack(pack) {
  return { ...pack, questions: pack.questions.filter((q) => q.status !== 'withdrawn') };
}

function answerApply(ctx, runId, state, fullPack, f, hasReply) {
  const packId = packGuard(ctx, runId, fullPack);
  const pack = activePack(fullPack);
  const byN = new Map(pack.questions.map((q) => [q.n, q]));
  const existing = readAnswers(ctx, runId).filter((a) => byN.has(a.n));
  const have = new Map(existing.map((a) => [a.n, a]));
  const added = [];
  const ignored = [];
  const defaultsApplied = [];

  if (hasReply) {
    const parsed = parseReply(f.reply, pack.questions);
    const unparsed = parsed.errors[0];
    if (unparsed) throw fail('ANSWER_INVALID', 1, { message: 'cannot parse reply token ' + JSON.stringify(unparsed.token), token: unparsed.token });
    for (const it of parsed.items) {
      if (!byN.has(it.n)) throw fail('ANSWER_UNKNOWN_QUESTION', 1, { n: it.n, message: 'no question ' + it.n + ' in this pack', known: pack.questions.map((q) => q.n) });
    }
    for (const n of (parsed.except ? parsed.except.numbers : [])) {
      if (!byN.has(n)) throw fail('ANSWER_UNKNOWN_QUESTION', 1, { n, message: 'no question ' + n + ' in this pack', known: pack.questions.map((q) => q.n) });
    }
    const fresh = [];
    for (const it of parsed.items) {
      const q = byN.get(it.n);
      if (it.free_text) { fresh.push({ n: it.n, answer: it.answer, source: 'reply', free_text: true }); continue; }
      if (q.options.length && !q.options.includes(it.answer)) {
        throw fail('ANSWER_INVALID', 1, { n: it.n, given: it.answer, allowed: q.options, message: 'question ' + it.n + ' accepts: ' + q.options.join(', ') });
      }
      fresh.push({ n: it.n, answer: it.answer, source: 'reply', free_text: false });
    }
    if (parsed.except) {
      const skip = new Set(parsed.except.numbers);
      const explicit = new Set(fresh.map((r) => r.n));
      for (const q of pack.questions) {
        if (skip.has(q.n) || explicit.has(q.n)) continue;
        if (q.recommendation === null || q.recommendation === undefined) continue;
        fresh.push({ n: q.n, answer: q.recommendation, source: 'recommendation', free_text: false });
      }
    }
    // first valid reply per question wins (A5)
    for (const r of fresh) {
      if (have.has(r.n)) { if (have.get(r.n).answer !== r.answer) ignored.push(r.n); continue; }
      have.set(r.n, r);
      added.push(r.n);
    }
  }

  if (f.finalize) {
    for (const q of pack.questions) {
      if (have.has(q.n)) continue;
      if (!q.reversible || q.kind === 'owner-gate' || q.default === null || q.default === undefined) continue;
      have.set(q.n, { n: q.n, answer: q.default, source: 'default', free_text: false });
      defaultsApplied.push(q.n);
      added.push(q.n);
    }
  }

  const answers = Array.from(have.values()).sort((a, b) => a.n - b.n);
  const pending = pack.questions.map((q) => q.n).filter((n) => !have.has(n));
  const complete = pending.length === 0;
  const doc = { pack_id: packId, answers, pending, complete };
  const errors = validateSchema(loadSchemaFile('answers.schema.json'), doc);
  if (errors.length) throw fail('ANSWER_INVALID', 1, { errors });
  const text = JSON.stringify(doc, null, 2) + '\n';
  const file = answersPath(ctx, runId);
  const before = fs.existsSync(file) ? readText(file) : null;
  if (before !== text) atomicWrite(file, text, { cap: STATE_READ_CAP });
  for (const n of added) {
    const a = have.get(n);
    emit(ctx, runId, state, a.source === 'default' ? 'default_applied' : 'answer_recorded', a.source, { n, answer: a.answer, source: a.source });
  }
  const base = { run_id: runId, answers, pending, answers_file: file };
  if (ignored.length) base.ignored = ignored;
  if (!complete) return { outcome: 'PENDING', exit: 2, ...base };
  if (!added.length && before !== null) return { outcome: 'ANSWER_NOOP', exit: 0, status: state.status, ...base };
  let status = state.status;
  if (status === 'NEEDS_HUMAN') status = advanceRunStatus(ctx, state, 'BUILDING').to;
  return { outcome: 'ANSWERED', exit: 0, status, ...base };
}

function renderTo(ctx, runId, mode, file, content) {
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) throw new Error('target is a directory: ' + path.basename(file));
  atomicWrite(file, content);
  return file;
}

function answerRender(ctx, runId, state, fullPack, f) {
  const pack = activePack(fullPack);
  const settings = loadSettings(ctx, []).values;
  const nativeMax = f['native-max'] === undefined ? 4 : Number(f['native-max']);
  if (!Number.isInteger(nativeMax) || nativeMax < 0) throw fail('USAGE', 1, { message: '--native-max must be a non-negative integer' });
  const requested = f.render === true ? settings.interaction.owner_pack : String(f.render);
  if (!['auto', 'native', 'html', 'markdown'].includes(requested)) throw fail('USAGE', 1, { message: 'unknown render mode', allowed: ['auto', 'native', 'html', 'markdown'] });
  const fallback = settings.interaction.fallback;
  let chain;
  if (requested === 'auto') chain = fallback.slice();
  else chain = [requested, ...fallback.filter((m) => m !== requested && m !== 'native')];
  if (!chain.includes('markdown')) chain.push('markdown');
  const packId = packIdOf(fullPack.questions);
  const dir = runDir(ctx, runId);
  for (const mode of chain) {
    if (mode === 'native') {
      if (!nativeEligible(pack, nativeMax)) continue;
      const payload = renderNative(pack);
      atomicWriteJson(renderRecordPath(ctx, runId), { mode, file: null, pack_id: packId });
      emit(ctx, runId, state, 'pack_rendered', mode, { mode, pack_id: packId, questions: pack.questions.length });
      return { outcome: 'AWAITING_REPLY', exit: 2, run_id: runId, mode, pack_id: packId, payload };
    }
    const file = path.join(dir, mode === 'html' ? 'owner-pack.html' : 'owner-pack.md');
    const content = mode === 'html' ? renderHtml({ ...pack, pack_id: packId }) : renderMarkdown({ ...pack, pack_id: packId });
    try {
      renderTo(ctx, runId, mode, file, content);
    } catch (e) {
      emit(ctx, runId, state, 'render_failed', mode, { mode, error: String(e && e.message ? e.message : e) });
      continue;
    }
    atomicWriteJson(renderRecordPath(ctx, runId), { mode, file, pack_id: packId });
    emit(ctx, runId, state, 'pack_rendered', mode, { mode, file, pack_id: packId, questions: pack.questions.length });
    return { outcome: 'AWAITING_REPLY', exit: 2, run_id: runId, mode, file, pack_id: packId };
  }
  throw fail('RENDER_FAILED', 1, { run_id: runId, message: 'no renderer could write the owner pack' });
}

// ---- ceiling.mjs ----
// G-5, ruling D4: absolute tokens or window percent, whichever fires first.
function ceilingLevel(ceilings, ctxTokens, windowTokens) {
  const pct = (ctxTokens / windowTokens) * 100;
  if (ctxTokens >= ceilings.block_tokens || pct >= ceilings.block_pct) {
    return { level: 'BLOCKED', by: ctxTokens >= ceilings.block_tokens ? 'absolute' : 'percent', pct };
  }
  if (ctxTokens >= ceilings.warn_tokens || pct >= ceilings.warn_pct) {
    return { level: 'WARN', by: ctxTokens >= ceilings.warn_tokens ? 'absolute' : 'percent', pct };
  }
  return { level: 'OK', by: null, pct };
}

function ceilingNumber(flags, name) {
  const raw = flags[name];
  if (raw === undefined || !/^\d+$/.test(String(raw)) || Number(raw) <= 0) throw fail('USAGE', 1, { message: 'gate ceiling requires --ctx-tokens N and --window W as positive integers' });
  return Number(raw);
}

function handoffWritten(state) {
  const h = state.handoff_state;
  return !!(h && typeof h === 'object' && h.path && fs.existsSync(h.path));
}

// `next` refuses while the ceiling block stands; it clears only when the fresh
// conductor calls `resume`. Nothing is written here.
function ceilingBlock(_ctx, state) {
  if (state.ceiling !== 'BLOCKED') return null;
  return {
    outcome: 'CEILING_BLOCKED',
    exit: 3,
    run_id: state.run_id,
    action: 'NONE',
    handoff_written: handoffWritten(state),
    message: handoffWritten(state) ? 'handoff written; start a fresh conductor and call resume' : 'write a handoff (do-it handoff) before continuing',
  };
}

function gateCeiling(ctx, args) {
  const runId = selectRunId(ctx, args.flags);
  const state = loadState(ctx, runId);
  const ctxTokens = ceilingNumber(args.flags, 'ctx-tokens');
  const windowTokens = ceilingNumber(args.flags, 'window');
  const ceilings = loadSettings(ctx, args.sets).values.ceilings;
  const r = ceilingLevel(ceilings, ctxTokens, windowTokens);
  const pct = Math.round(r.pct * 10) / 10;
  const keep = state.ceiling === 'BLOCKED' ? 'BLOCKED' : r.level;
  if (state.ceiling !== keep) {
    state.ceiling = keep;
    writeState(ctx, state);
    appendEvent(ctx, runId, { event: 'ceiling_' + r.level.toLowerCase(), stage: state.stage, host: state.host, verdict: r.level, detail: { ctx_tokens: ctxTokens, window: windowTokens, pct, by: r.by } });
  }
  const base = { run_id: runId, ctx_tokens: ctxTokens, window: windowTokens, pct, by: r.by, ceiling: state.ceiling };
  if (r.level === 'BLOCKED') return { outcome: 'CEILING_BLOCKED', exit: 3, ...base, handoff_written: handoffWritten(state) };
  return { outcome: r.level === 'WARN' ? 'CEILING_WARN' : 'CEILING_OK', exit: 0, ...base };
}

// ---- cli.mjs ----
const BOOL_FLAGS = new Set(['json', 'migrate', 'install', 'secrets', 'append', 'force', 'finalize', 'help', 'version', 'verbose', 'dry-run', 'take-over', 'resume', 'clean', 'status', 'apply', 'no-links', 'ledger', 'list-blockers', 'print']);
const COMMANDS = ['init', 'start', 'next', 'record', 'gate', 'answer', 'handoff', 'resume', 'park', 'pack', 'status', 'meter', 'doctor', 'migrate'];

function parseArgs(argv) {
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

function notImplemented(epic, what) {
  return { outcome: 'NOT_IMPLEMENTED', exit: 1, epic, command: what };
}

function renderHuman(result) {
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

function dispatch(ctx, args) {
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
function cliMain(argv, opts) {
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

function cliErrorResult(e) {
  if (e instanceof CliError) return { outcome: e.outcome, exit: e.exit, ...e.extra };
  return { outcome: 'INTERNAL_ERROR', exit: 1, message: String(e && e.message ? e.message : e) };
}

function cliFinish(result, ctx, json) {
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

function cmdStart(ctx, args) {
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

function cmdStatus(ctx, args) {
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

const GATE_SUBCOMMANDS = ['verify', 'conclude', 'advance', 'build', 'stop', 'route', 'ceiling', 'escalate', 'run', 'results', 'decide', 'queue', 'push', 'train', 'nightly', 'schedule'];

function cmdGate(ctx, args) {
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

function gateAdvance(ctx, args) {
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
const ESCALATE_FROM = ['NEEDS_HUMAN', 'FAILED'];
function gateEscalate(ctx, args) {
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

// ---- conclude.mjs ----
// G-13: close only with every row accounted, no live worker, no pending wake.
function computeRunVerdict(ledger, fl) {
  const rows = ledger.rows;
  if (!rows.length) return 'DONE_WITH_RESIDUALS';
  if (rows.some((r) => r.verdict !== 'VERIFIED')) return 'DONE_WITH_RESIDUALS';
  if (fl.rows.some((r) => r.state !== 'DONE')) return 'DONE_WITH_RESIDUALS';
  return 'DONE_ALL_VERIFIED';
}

function gateConclude(ctx, args) {
  const runId = selectRunId(ctx, args.flags);
  const state = loadState(ctx, runId);
  const reverified = verifyEvidence(ctx, runId, state);
  const ledger = readLedger(ctx, runId);
  const fl = rowsForRun(readFinishLine(ctx), runId, adoptsUnattributed(state));
  const reasons = [];

  const inLedger = new Set(ledger.rows.map((r) => r.row));
  const unaccounted = fl.rows.filter((r) => {
    if (inLedger.has(r.id)) return false;
    if (r.state === 'DONE' && r.evidence) return false;
    if (r.state === 'PARKED' && r.owner_question) return false;
    if (r.state === 'BLOCKED' && r.reason) return false;
    return true;
  }).map((r) => r.id);
  if (unaccounted.length) reasons.push({ reason: 'unaccounted_row', ids: unaccounted });

  const live = state.slices.filter((s) => s.status === 'RUNNING').map((s) => s.id);
  if (live.length) reasons.push({ reason: 'live_worker', ids: live });

  const wake = readJsonIfExists(path.join(ctx.home, 'runs', runId, 'wake.json'));
  if (wake && wake.status === 'scheduled') reasons.push({ reason: 'pending_wake', ids: wake.id ? [String(wake.id)] : [] });

  const legs = (state.deploy && state.deploy.legs) || [];
  if (legs.some((l) => l.state !== 'DEPLOYED_VERIFIED') || state.status === 'PARTIAL_FAILURE' || state.status === 'ROLLED_BACK') {
    reasons.push({ reason: 'deploy_not_reverified', ids: legs.filter((l) => l.state !== 'DEPLOYED_VERIFIED').map((l) => l.leg) });
  }
  if (reasons.length) {
    appendEvent(ctx, runId, { event: 'conclude_refused', verdict: reasons[0].reason, detail: { reasons } });
    throw fail('CONCLUDE_REFUSED', 1, { run_id: runId, reason: reasons[0].reason, ids: reasons[0].ids, reasons });
  }

  const runVerdict = computeRunVerdict(ledger, fl);
  state.status = 'DONE';
  state.run_verdict = runVerdict;
  state.stage = 'conclude-it';
  writeState(ctx, state);
  const taken = takeOvers(state);
  appendEvent(ctx, runId, { event: 'concluded', stage: 'conclude-it', host: state.host, verdict: runVerdict, ...(taken.length ? { detail: { take_overs: taken } } : {}) });
  const residuals = ledger.rows.filter((r) => r.verdict !== 'VERIFIED').map((r) => r.row);
  return { outcome: 'CONCLUDED', exit: 0, run_id: runId, status: 'DONE', run_verdict: runVerdict, residuals, reverified: reverified.map((c) => c.row), take_overs: taken };
}

// ---- ctx.mjs ----
function realpathSafe(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}

function gitInfo(cwd, env) {
  try {
    const out = cp.execFileSync('git', ['rev-parse', '--show-toplevel', '--git-common-dir'], {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).split('\n');
    const top = realpathSafe(out[0].trim());
    const common = realpathSafe(path.resolve(cwd, out[1].trim()));
    const main = path.basename(common) === '.git' ? path.dirname(common) : top;
    return { top, main: realpathSafe(main) };
  } catch {
    return null;
  }
}

// Home rule (ruling D7, one-home CONTRACT 2): computed by core/paths/do-it-paths.mjs. DO_IT_HOME wins; else the
// main checkout of the project's git repository (so every worktree shares one .do-it/); else the project folder.
// The project is DO_IT_PROJECT_DIR (set by a host adapter) or the working directory. cwd, git and repo stay those
// of the working directory: owner checks, evidence paths and .gitignore are about where the command runs.
function makeCtx(opts) {
  const env = opts.env || process.env;
  const cwd = realpathSafe(opts.cwd || process.cwd());
  const info = resolveProject({ cwd, env });
  const git = info.cwdGit;
  const home = doItHome({ cwd, env });
  const root = env.DO_IT_HOME ? home : (info.git ? info.git.main : info.project);
  // the checkout that holds the project's home: the working directory's own checkout when it belongs to the
  // project's repository (equal to repo when no DO_IT_PROJECT_DIR is set), else the project's checkout
  const projectRepo = info.git ? (git && git.main === info.git.main ? git.top : info.git.top) : info.project;
  return {
    cwd,
    env,
    git,
    repo: git ? git.top : cwd,
    projectRepo,
    root,
    home,
    userHome: env.HOME || os.homedir(),
    now: () => new Date().toISOString(),
  };
}

// ---- doctor.mjs ----
function cmdDoctor(ctx, args) {
  const f = args.flags;
  if (f.install) return typeof f.host === 'string' ? cmdInstallCompanions(ctx, args) : cmdInstall(ctx, args);
  // Amendment 9: the old copy-only migration (D12) is retired. It copies nothing and points at the command that moves.
  if (f.migrate) {
    return {
      outcome: 'MIGRATE_RETIRED',
      exit: 2,
      message: 'doctor --migrate is retired and copies nothing. Use `do-it migrate` (dry run: prints every move) and then `do-it migrate --apply`.',
      use: 'do-it migrate',
    };
  }
  if (f.secrets) return doctorSecrets(ctx, args);
  const loaded = loadSettings(ctx, args.sets);
  const settings = {};
  for (const e of loaded.entries) settings[e.key] = { value: e.value, source: e.source };
  return {
    outcome: 'DOCTOR_OK',
    exit: 0,
    version: DO_IT_VERSION,
    node: process.version,
    root: ctx.root,
    home: ctx.home,
    repo: ctx.repo,
    files: loaded.files,
    entries: loaded.entries,
    gate_stages: GATES_STAGES.map((st) => gatesStage(loaded.values, st)),
    settings,
  };
}

// ---- errors.mjs ----
class CliError extends Error {
  constructor(outcome, exit, extra) {
    super(outcome);
    this.outcome = outcome;
    this.exit = exit;
    this.extra = extra || {};
  }
}

function fail(outcome, exit, extra) {
  return new CliError(outcome, exit === undefined ? 1 : exit, extra);
}

// ---- events.mjs ----
const EVENT_FIELDS = ['ts', 'run_id', 'slice_id', 'stage', 'persona', 'tier', 'model', 'host', 'event', 'parent_id', 'verdict'];

function eventsPath(ctx, runId) {
  return path.join(ctx.home, 'runs', runId, 'events.jsonl');
}

// Frozen row: exactly the 11 trace fields; `detail` is added only when given.
function buildEventRow(ctx, runId, fields) {
  const row = {};
  for (const k of EVENT_FIELDS) row[k] = fields[k] === undefined ? null : fields[k];
  row.ts = fields.ts || ctx.now();
  row.run_id = runId;
  if (fields.detail !== undefined) row.detail = fields.detail;
  return row;
}

function appendEvent(ctx, runId, fields) {
  const row = buildEventRow(ctx, runId, fields);
  const errors = validateSchema(loadSchemaFile('events.schema.json'), row);
  if (errors.length) throw fail('EVENT_INVALID', 1, { errors });
  appendJsonLine(eventsPath(ctx, runId), row);
  return row;
}

// ---- evidence.mjs ----
function normalizeRel(p) {
  return path.normalize(String(p)).replace(/^\.\//, '');
}

function insideDir(real, base) {
  const rel = path.relative(base, real);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Evidence forms (D15): a path under the repo, `result:<file>` under runs/<id>/results/,
// or `sha256:<hex>` naming an entry in the result's artifacts[] whose file hashes to it.
// The spine re-reads the file; it never trusts mtime or the model's claim.
function resolveEvidence(ctx, runId, evidence, artifacts) {
  if (typeof evidence !== 'string' || !evidence.trim()) return { ok: false, reason: 'empty' };
  const ev = evidence.trim();
  const arts = Array.isArray(artifacts) ? artifacts : [];
  if (ev.startsWith('sha256:')) {
    const hex = ev.slice(7).toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(hex)) return { ok: false, reason: 'bad_sha256' };
    const art = arts.find((a) => a && typeof a.sha256 === 'string' && a.sha256.toLowerCase().replace(/^sha256:/, '') === hex && a.path);
    if (!art) return { ok: false, reason: 'no_matching_artifact' };
    const inner = resolveEvidence(ctx, runId, art.path, []);
    if (!inner.ok) return { ok: false, reason: 'artifact_file_' + inner.reason };
    if (inner.sha256 !== hex) return { ok: false, reason: 'artifact_hash_differs' };
    return { ...inner, kind: art.kind || null };
  }
  let abs;
  let bases;
  let stored = ev;
  if (ev.startsWith('result:')) {
    const resultsDir = path.join(ctx.home, 'runs', runId, 'results');
    abs = path.resolve(resultsDir, ev.slice(7));
    bases = [resultsDir];
  } else {
    abs = path.resolve(ctx.repo, ev);
    bases = [ctx.repo, ctx.home];
    stored = normalizeRel(ev);
  }
  let real;
  try {
    real = fs.realpathSync(abs);
  } catch {
    return { ok: false, reason: 'missing' };
  }
  const baseReals = bases.map((b) => { try { return fs.realpathSync(b); } catch { return b; } });
  if (!baseReals.some((b) => insideDir(real, b))) return { ok: false, reason: 'outside_repo' };
  let st;
  try { st = fs.statSync(real); } catch { return { ok: false, reason: 'missing' }; }
  if (!st.isFile()) return { ok: false, reason: 'not_a_file' };
  const art = arts.find((a) => a && a.path && normalizeRel(a.path) === stored);
  return { ok: true, path: stored, abs: real, sha256: sha256File(real), mtime_ms: st.mtimeMs, kind: art ? art.kind || null : null };
}

// ---- finish-line.mjs ----
// finish-line.json: the board of rows that must all become terminal (CONTRACT section 2).
// States: OPEN, DONE (the closed state, needs evidence), PARKED (needs owner_question),
// BLOCKED (needs reason).
const BOARD_CAP = 1200;

function finishLinePath(ctx) {
  return path.join(ctx.home, 'finish-line.json');
}

// CP-03 R5-S1-L4: a board that cannot be read is a named refusal (FINISH_LINE_UNREADABLE, with the file and
// the cause, never its content), not an INTERNAL_ERROR, so `next` after a park tells the agent what to fix.
function readFinishLine(ctx, opts) {
  const file = finishLinePath(ctx);
  let fl;
  try { fl = readJsonRegular(file, STATE_READ_CAP); } catch (e) {
    const error = String(e && e.code ? e.code + ': ' + e.message : (e && e.message) || e);
    throw fail('FINISH_LINE_UNREADABLE', 1, { file, error, message: 'finish-line.json cannot be read (' + error + '); restore it from git or fix it by hand, then run the command again' });
  }
  if (!fl || !Array.isArray(fl.rows)) {
    // CP-03 R5-S1-L2: on the stop path a board that parses but is not { rows: [...] } is as unknown as one
    // that does not parse (A16 fails closed); a missing board is still an empty one
    if (opts && opts.strict && fs.existsSync(file)) {
      const error = 'EBOARD: rows is not a list in ' + file;
      throw fail('FINISH_LINE_UNREADABLE', 1, { file, error, message: 'finish-line.json cannot be read (' + error + '); restore it from git or fix it by hand, then run the command again' });
    }
    return { rows: [] };
  }
  // CP-03 R6-S1-L3: on the stop path every row must be a row (an object with a string id and state); a null or
  // a number in rows is as unknown as a garbled board, never an INTERNAL_ERROR or an empty board
  if (opts && opts.strict) {
    const bad = fl.rows.findIndex((r) => !r || typeof r !== 'object' || Array.isArray(r) || typeof r.id !== 'string' || typeof r.state !== 'string');
    if (bad !== -1) {
      const error = 'EBOARD: row ' + bad + ' is not an object with a string id and state in ' + file;
      throw fail('FINISH_LINE_UNREADABLE', 1, { file, error, message: 'finish-line.json cannot be read (' + error + '); restore it from git or fix it by hand, then run the command again' });
    }
  }
  return fl;
}

function writeFinishLine(ctx, fl) {
  const errors = validateSchema(loadSchemaFile('finish-line.schema.json'), fl);
  if (errors.length) throw fail('FINISH_LINE_INVALID', 1, { errors });
  atomicWriteJson(finishLinePath(ctx), fl);
}

// A row's identity is (run_id, id): row ids are namespaced per run, so two runs of one preset (or two
// plans with the same slice ids) each get their own rows (CP-03 S1-H1). A row written before run_id
// existed has none. Only a legacy run (state with no owner object, written by 1.0.x) may adopt such a
// row; a 1.1 run never does, or a 1.0.x board's rows would stand in for the run's own and it would
// seed nothing (CP-03 R2-S1-H3). `adopt` is false unless the caller passes adoptsUnattributed(state).
// A legacy run that `resume` later bound to a session keeps adopting (owner.adopted_legacy, CP-03 R3-L7).
function adoptsUnattributed(state) {
  if (!state) return false;
  const o = state.owner;
  return !(o && typeof o === 'object') || o.adopted_legacy === true;
}

function findRow(fl, id, runId, adopt) {
  const rid = runId || null;
  if (rid) {
    const own = fl.rows.find((r) => r.id === id && r.run_id === rid);
    if (own) return own;
    if (!adopt) return null;
  }
  return fl.rows.find((r) => r.id === id && !r.run_id) || null;
}

function hasRow(fl, id, runId, adopt) {
  return !!findRow(fl, id, runId, adopt);
}

function finishLineUpsert(fl, id, patch, runId, adopt) {
  let row = findRow(fl, id, runId, adopt);
  if (!row) {
    row = { id, kind: 'dod', state: 'OPEN', evidence: null, owner_question: null, reason: null, archived_to: null };
    if (runId) row.run_id = runId;
    fl.rows.push(row);
  } else if (runId && !row.run_id) {
    row.run_id = runId;
  }
  Object.assign(row, patch);
  return row;
}

// The rows one run answers for: its own, plus unattributed rows of an older board only when the run may
// adopt them. Every caller passes adoptsUnattributed(state), the same rule seeding uses: next, status,
// handoff, conclude and both stop paths (CP-03 R3-S1-M6). A 1.1 run therefore never answers for, and is
// never held by, a 1.0.x row that `record` would refuse to let it close; a legacy run still counts them.
function rowsForRun(fl, runId, includeUnattributed) {
  return { rows: fl.rows.filter((r) => r.run_id === runId || (includeUnattributed && !r.run_id)) };
}

function nonEmpty(v) {
  return typeof v === 'string' && v.trim() !== '';
}

// Terminal = closed with evidence, or PARKED with a question, or BLOCKED with a reason.
function rowTerminal(row) {
  if (row.state === 'DONE') return nonEmpty(row.evidence);
  if (row.state === 'PARKED') return nonEmpty(row.owner_question);
  if (row.state === 'BLOCKED') return nonEmpty(row.reason);
  return false;
}

function rowClosed(row) {
  return row.state === 'DONE' && nonEmpty(row.evidence);
}

// A package row (a slice) closes by itself once every one of its case rows
// (`T-<slice>-<n>`) is terminal: DONE when all are DONE, else BLOCKED naming the
// ones that are not. A package with no case rows, or with one still open, is left alone.
// Case rows count only for the package of the same run (rows are namespaced per run). An unattributed
// row (an older board) pairs only with an unattributed package, or with the legacy run named by
// `legacyRunId` (the one run allowed to adopt it): a 1.1 package never closes on a 1.0.x case row.
function sameRun(pkg, c, legacyRunId) {
  if ((pkg.run_id || null) === (c.run_id || null)) return true;
  if (!legacyRunId) return false;
  return (!c.run_id && pkg.run_id === legacyRunId) || (!pkg.run_id && c.run_id === legacyRunId);
}

function autoClosePackages(fl, legacyRunId) {
  const closed = [];
  for (const pkg of fl.rows) {
    if (pkg.kind !== 'package' || pkg.state !== 'OPEN' || pkg.id.includes(':')) continue;
    const re = new RegExp('^T-' + pkg.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-\\d');
    const cases = fl.rows.filter((r) => r.kind === 'dod' && sameRun(pkg, r, legacyRunId) && re.test(r.id));
    if (!cases.length || !cases.every(rowTerminal)) continue;
    const notDone = cases.filter((r) => r.state !== 'DONE');
    if (notDone.length) {
      pkg.state = 'BLOCKED';
      pkg.reason = 'auto-closed: ' + notDone.length + ' of ' + cases.length + ' case rows not DONE: ' + notDone.map((r) => r.id + ' ' + r.state).join(', ');
    } else {
      pkg.state = 'DONE';
      pkg.evidence = 'auto-closed: all ' + cases.length + ' case rows DONE (' + cases.map((r) => r.id).join(', ') + ')';
      pkg.reason = null;
    }
    closed.push(pkg.id);
  }
  return closed;
}

function openRows(fl) {
  return fl.rows.filter((r) => !rowTerminal(r));
}

// Signature of row states: any change in it is progress for the stop-gate.
function rowsSignature(fl) {
  return fl.rows.map((r) => r.id + '=' + r.state + (rowTerminal(r) ? '+' : '-')).join('|');
}

function clip(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '~' : t;
}

// Roughly 300 tokens, never more than BOARD_CAP characters, deterministic.
function renderBoard(fl) {
  const rows = fl.rows;
  const closed = rows.filter(rowClosed);
  const parked = rows.filter((r) => r.state === 'PARKED');
  const blocked = rows.filter((r) => r.state === 'BLOCKED');
  const open = rows.filter((r) => !rowClosed(r) && r.state !== 'PARKED' && r.state !== 'BLOCKED');
  const build = (detail) => {
    const lines = ['FINISH LINE: ' + closed.length + ' of ' + rows.length + ' closed'];
    if (open.length) lines.push('OPEN (' + open.length + '): ' + open.map((r) => r.id).join(' '));
    if (parked.length) lines.push('PARKED (' + parked.length + '): ' + parked.map((r) => r.id + (detail ? ' [' + clip(r.owner_question, detail) + ']' : '')).join('; '));
    if (blocked.length) lines.push('BLOCKED (' + blocked.length + '): ' + blocked.map((r) => r.id + (detail ? ' [' + clip(r.reason, detail) + ']' : '')).join('; '));
    return lines.join('\n');
  };
  for (const detail of [40, 16, 0]) {
    const text = build(detail);
    if (text.length <= BOARD_CAP) return text;
  }
  // very large boards: keep the counts and as many ids as fit
  let text = build(0);
  while (text.length > BOARD_CAP - 24) {
    const cut = text.lastIndexOf(' ', BOARD_CAP - 30);
    text = text.slice(0, cut > 0 ? cut : BOARD_CAP - 30);
  }
  return text + ' ... (truncated)';
}

// ---- fs-atomic.mjs ----
const TMP_PATTERN = /\.tmp-\d+-[0-9a-f]{8}$/;

// temp file in the same directory, fsync, rename. opts.faultAfterTmp is the
// DO_IT_FAULT=after_tmp test hook: stop after the temp file is durable.
// CP-03 R7-S1-M14: opts.cap refuses, before anything touches disk, a write the spine could not read back
// through its own capped reader. The previous file stays intact and the error is STATE_TOO_LARGE.
function atomicWrite(file, data, opts) {
  const buf = typeof data === 'string' ? Buffer.from(redactText(data), 'utf8') : data;
  assertWithinCap(file, buf.length, opts && opts.cap);
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, '.' + path.basename(file) + '.tmp-' + process.pid + '-' + crypto.randomBytes(4).toString('hex'));
  const fd = fs.openSync(tmp, 'w', (opts && opts.mode) || 0o666);
  try {
    let off = 0;
    while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (opts && opts.faultAfterTmp) throw fail('FAULT_INJECTED', 1, { fault: 'after_tmp' });
  fs.renameSync(tmp, file);
  try {
    const dfd = fs.openSync(dir, 'r');
    try { fs.fsyncSync(dfd); } finally { fs.closeSync(dfd); }
  } catch {
    // directory fsync is best effort
  }
}

// JSON is redacted value by value (keys untouched, R5-S1-L3), then written as bytes so it is not redacted again.
function jsonBytes(value) {
  return Buffer.from(JSON.stringify(redactJsonValues(value), null, 2) + '\n', 'utf8');
}

// Every JSON file the spine writes is read back through readJsonIfExists/readJsonRegular, capped at
// STATE_READ_CAP unless the caller names a tighter cap (the session registry: REGISTRY_READ_CAP).
function atomicWriteJson(file, value, opts) {
  atomicWrite(file, jsonBytes(value), { cap: STATE_READ_CAP, ...(opts || {}) });
}

function assertWithinCap(file, size, cap) {
  if (cap && size > cap) {
    throw fail('STATE_TOO_LARGE', 1, { file, bytes: size, cap, message: path.basename(file) + ' would be ' + size + ' bytes, above the ' + cap + '-byte read cap; nothing was written' });
  }
}

// CP-03 R6-S1-M13: every append goes through appendRegular. Opening a FIFO for writing blocks until a reader
// appears, which no timer inside the spine can break; O_NONBLOCK makes a reader-less FIFO fail with ENXIO at
// once, and anything that is not a regular file (FIFO, device, socket, directory, symlink) is refused.
function appendRegular(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let st = null;
  try { st = fs.lstatSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (st && !st.isFile()) throw codedError('ENOTREG', 'not a regular file (' + fileKind(st) + '): ' + file);
  const c = fs.constants;
  const flags = c.O_WRONLY | c.O_APPEND | c.O_CREAT | (c.O_NONBLOCK || 0) | (c.O_NOFOLLOW || 0);
  const fd = fs.openSync(file, flags, 0o666);
  try {
    if (!fs.fstatSync(fd).isFile()) throw codedError('ENOTREG', 'not a regular file: ' + file);
    const buf = Buffer.from(text, 'utf8');
    let off = 0;
    while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
  } finally {
    fs.closeSync(fd);
  }
}

// RTG L1 (PRD-1 D4): one O_APPEND write per record, no redaction (the bytes carry a CRC computed by the caller).
// The file must be a regular file (FIFO-safe as appendRegular). When the file's last byte is not LF (a torn tail
// left by a crash) the buffer is prefixed with LF inside the SAME write, so the fragment cannot swallow the record.
// The caller bounds the buffer size; this returns { written, expected } and never retries a short write, except
// that a short write is followed by a lone LF so the next record starts on a fresh line.
function appendRecord(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let st = null;
  try { st = fs.lstatSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (st && !st.isFile()) throw codedError('ENOTREG', 'not a regular file (' + fileKind(st) + '): ' + file);
  const c = fs.constants;
  const flags = c.O_RDWR | c.O_APPEND | c.O_CREAT | (c.O_NONBLOCK || 0) | (c.O_NOFOLLOW || 0);
  let fd;
  let readable = true;
  try {
    fd = fs.openSync(file, flags, 0o666);
  } catch (e) {
    // RTG V2 (T-V2-03): a write-only file (mode 0200) still takes appends; its tail cannot be read, so the torn-tail
    // repair is skipped (a torn fragment then voids at most the next line's parse, which the scan reports as corrupt).
    if (!e || e.code !== 'EACCES') throw e;
    fd = fs.openSync(file, c.O_WRONLY | c.O_APPEND | (c.O_NONBLOCK || 0) | (c.O_NOFOLLOW || 0));
    readable = false;
  }
  try {
    const fst = fs.fstatSync(fd);
    if (!fst.isFile()) throw codedError('ENOTREG', 'not a regular file: ' + file);
    let out = buf;
    let prefixed = false;
    if (readable && fst.size > 0) {
      const last = Buffer.alloc(1);
      const got = fs.readSync(fd, last, 0, 1, fst.size - 1);
      if (got === 1 && last[0] !== 0x0a) { out = Buffer.concat([Buffer.from('\n'), buf]); prefixed = true; }
    }
    const written = fs.writeSync(fd, out, 0, out.length);
    if (written !== out.length) { try { fs.writeSync(fd, Buffer.from('\n'), 0, 1); } catch { /* best effort */ } }
    return { written, expected: out.length, prefixed };
  } finally {
    fs.closeSync(fd);
  }
}

// RTG L1 (PRD-1 D7, D8): create `file` exactly once with `buf`: temp file (exclusive, `mode`), fsync, then link(2)
// onto the final name, so a reader never sees partial bytes and concurrent first-writers converge on one winner.
// Returns true when this call created the file, false when it already existed (left untouched).
function writeFileOnce(file, buf, mode) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, '.' + path.basename(file) + '.tmp-' + process.pid + '-' + crypto.randomBytes(4).toString('hex'));
  const fd = fs.openSync(tmp, 'wx', mode === undefined ? 0o644 : mode);
  try {
    let off = 0;
    while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.linkSync(tmp, file);
    return true;
  } catch (e) {
    if (e.code === 'EEXIST') return false;
    throw e;
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* already gone */ }
  }
}

function appendLine(file, line) {
  appendRegular(file, redactText(line) + '\n');
}

function appendJsonLine(file, value) {
  appendRegular(file, JSON.stringify(redactJsonValues(value)) + '\n');
}

// CP-03 R5-S1-M10: a FIFO, a device or an endless file must never hang the spine. readRegularFile reads only a
// regular file, at most `cap` bytes. opts.noFollow refuses a symlink outright (lstat; the session registry
// never follows one); otherwise a symlink is followed but must still end at a regular file.
// Errors carry a code (ENOENT, ENOTREG, EFBIG, ...) and never quote the file's content.
const REGISTRY_READ_CAP = 64 * 1024;
const STATE_READ_CAP = 16 * 1024 * 1024;
// CP-03 R8-S1-M15: what the spine ACCEPTS into a state (or board) it seeds leaves 1 MiB of headroom under the
// read cap, so the run's own later bookkeeping (stop refusals, signatures, statuses) never meets the cap.
// Sizes are measured as written: jsonBytes, after redaction.
const STATE_HEADROOM = 1024 * 1024;
const STATE_ACCEPT_CAP = STATE_READ_CAP - STATE_HEADROOM;
// files the spine hashes or copies whole (results, evidence, migrated files) and append-only logs
const BULK_READ_CAP = 256 * 1024 * 1024;

function fileKind(st) {
  if (st.isSymbolicLink()) return 'symlink';
  if (st.isFIFO()) return 'fifo';
  if (st.isDirectory()) return 'directory';
  if (st.isSocket()) return 'socket';
  if (st.isCharacterDevice() || st.isBlockDevice()) return 'device';
  return 'other';
}

function codedError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function readRegularFile(file, cap, opts) {
  const st = opts && opts.noFollow ? fs.lstatSync(file) : fs.statSync(file);
  if (!st.isFile()) throw codedError('ENOTREG', 'not a regular file (' + fileKind(st) + '): ' + file);
  if (st.size > cap) throw codedError('EFBIG', 'larger than ' + cap + ' bytes: ' + file);
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0) | (opts && opts.noFollow ? (fs.constants.O_NOFOLLOW || 0) : 0);
  const fd = fs.openSync(file, flags);
  try {
    if (!fs.fstatSync(fd).isFile()) throw codedError('ENOTREG', 'not a regular file: ' + file);
    const buf = Buffer.alloc(Math.min(cap, Math.max(st.size, 0)) + 1);
    let n = 0;
    for (;;) {
      const got = fs.readSync(fd, buf, n, buf.length - n, null);
      if (!got) break;
      n += got;
      if (n > cap) throw codedError('EFBIG', 'larger than ' + cap + ' bytes: ' + file);
      if (n === buf.length) break;
    }
    return buf.subarray(0, n);
  } finally {
    fs.closeSync(fd);
  }
}

// JSON from a regular file; a parse error is reported without the file's content.
function readJsonRegular(file, cap, opts) {
  let bytes;
  try { bytes = readRegularFile(file, cap, opts); } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  try { return JSON.parse(bytes.toString('utf8')); } catch { throw codedError('EJSON', 'not valid JSON: ' + file); }
}

// CP-03 R6-S1-M13: the spine reads no file but through readRegularFile (a source lint holds this).
function readText(file, cap) {
  return readRegularFile(file, cap || STATE_READ_CAP).toString('utf8');
}

// null when absent; a parse error is a SyntaxError as before; a FIFO or a device is ENOTREG, never a hang.
function readJsonIfExists(file) {
  let text;
  try {
    text = readText(file, STATE_READ_CAP);
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  return JSON.parse(text);
}

function cleanStaleTmp(dir) {
  let removed = 0;
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return 0; }
  for (const name of names) {
    if (TMP_PATTERN.test(name)) {
      try { fs.unlinkSync(path.join(dir, name)); removed++; } catch { /* ignore */ }
    }
  }
  return removed;
}

// ---- gate-fingerprint.mjs ----
// Fingerprint and invalidation (resumable test gates, epic F1; PRD-1 D16-D24, CONTRACT §2.2-§2.3, §4.6, §11 A1, A5, A6).
// Builds the rtg-key/1 manifest of a test file. Every unknown input yields key null (the file runs, G-1). Env values never
// leave this module except as salted HMACs (G-6).

const GATE_FP_NODE_EXT = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'];
const GATE_FP_RESOLVE_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json'];
// CONTRACT §4.6 Node pattern plus the A17 extension (any sync or async fs read API, and any import of the fs module),
// written in pieces so the spine's raw-read source lint does not flag the literals. A22: `glob` never matches the
// `global…` words (globals, global-require, globalThis, globalSetup) and `git ` needs a word start (not `digit `);
// every other token stays a substring, the fail-closed direction.
const GATE_FP_WIDE_NODE = 'read' + 'FileSync|readdirSync|glob(?!al)|execSync|spawnSync|execFileSync|child_process|\\bgit '
  + '|readFile|readdir|readlink|readSync|existsSync|statSync|accessSync|opendir|open' + 'Sync|create' + 'ReadStream'
  + '|fs\\.promises|fs\\.open\\b|[\'"`](?:node:)?fs(?:/promises)?[\'"`]|fs-extra|graceful-fs'
  // A29 (CP-04): process spawns that can read the tree without a `child_process` token in the closure (a wrapper package
  // under node_modules, which the closure does not walk), and a bare `exec(` (destructured or promisified), not `re.exec(`.
  + '|\\bspawn\\b|\\bexecFile\\b|(?<![.\\w$])exec\\s*\\(|execa|tinyexec|nano-spawn|cross-spawn|shelljs|simple-git|isomorphic-git|nodegit|[\'"`]zx(?:/[\\w-]+)?[\'"`]'
  // A31 (CP-04 r2, R2-C): read APIs and spawn wrappers that were missing: Node's built-in sqlite and the sqlite drivers,
  // dotenv (its `config({ path })` reads a tracked env file), supertest's `.attach(` (uploads a file from disk), and the
  // `@actions/exec` / `child-process-promise` spawn wrappers.
  + '|node:sqlite|DatabaseSync|better-sqlite3|[\'"`]sqlite3?[\'"`]|\\bdotenv\\b|\\.attach\\s*\\(|@actions/exec|child-process-promise';
// §4.6 Python list (A22: A17-py file reads; `glob` not the `global` keyword or globals(); A29: sqlite3, zipfile, tarfile,
// configparser, shelve, dbm, h5py, dotenv, csv readers; A31: xml readers, sqlalchemy and its connect factory, duckdb, torch/joblib
// load, pkg_resources, doctest.testfile, tomli, and the GitPython / sh / plumbum spawn wrappers); byte-identical to the pytest
// adapter's DEFAULT_WIDE_PY (one SQLAlchemy name is split only because the G-12 scan reads it as a host name). Loading forms (import_module, exec, runpy, sys.modules writes…) are the adapter's AST scan.
const GATE_FP_WIDE_PY = String.raw`open\(|subprocess|Path\(|glob(?!al)|os\.listdir|scandir|os\.f?walk\b|read_text|read_bytes|iterdir|importlib\.resources|importlib_resources|pkgutil|shutil|\bread_(?:csv|json|parquet|excel|table|pickle|feather|hdf|fwf|xml|html|orc|sas|spss|stata|sql)\b|\b(?:np|numpy)\.(?:load|loadtxt|genfromtxt|fromfile|memmap)\b|\bjson\.load\b|\byaml\.(?:safe_|full_|unsafe_)?load(?:_all)?\b|\b(?:pickle|marshal|tomllib|toml)\.load\b|os\.path\.(?:exists|lexists|isfile|isdir|islink|getsize|getmtime)\b|\bos\.(?:stat|lstat|access)\b|\b(?:sqlite3|zipfile|tarfile|configparser|shelve|dbm|h5py)\b|ConfigParser|dotenv|\bcsv\.(?:reader|DictReader)\b|ElementTree|\bET\.(?:parse|iterparse)\b|\blxml\b|minidom|\bxml\.(?:sax|dom)\b|sqlalchemy|create_` + 'engin' + String.raw`e|duckdb|\b(?:torch|joblib)\.load\b|pkg_resources|doctest\.testfile|\btomli\b|(?:^|\n)[ \t]*(?:import|from)[ \t]+(?:git|sh|plumbum)\b|\bgit\.Repo\b|plumbum`;
const GATE_FP_WIDE_DIGEST = sha256Bytes('rtg-wide/1\n' + GATE_FP_WIDE_NODE + '\n' + GATE_FP_WIDE_PY + '\n').slice(0, 16);
const GATE_FP_LOCKS = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'poetry.lock', 'uv.lock', 'Pipfile.lock'];
const GATE_FP_ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

// Per-runner descriptor table (D19 config files, D24 selection-only flags dropped from the runner line).
const GATE_FP_RUNNERS = {
  jest: {
    runtime: 'node',
    configs: [/^jest\.config\.(js|ts|cjs|mjs|json)$/, /^package\.json$/, /^babel\.config\.[^/]+$/, /^\.babelrc[^/]*$/, /^\.swcrc$/],
    drop: ['--filter', '--runTestsByPath', '--json', '--outputFile', '--reporters', '--testPathPattern'],
    dropValue: ['--filter', '--outputFile', '--reporters', '--testPathPattern'],
    bool: ['--ci', '--runInBand', '-i', '--silent', '--verbose', '--json', '--runTestsByPath', '--detectOpenHandles', '--forceExit', '--passWithNoTests', '--coverage', '--no-cache', '--watchAll=false'],
  },
  vitest: {
    runtime: 'node',
    configs: [/^vitest\.config\.[^/]+$/, /^vite\.config\.[^/]+$/, /^vitest\.workspace\.[^/]+$/, /^package\.json$/],
    drop: ['--reporter', '--outputFile', '--run'],
    dropValue: ['--reporter', '--outputFile'],
    bool: ['--run', '--silent', '--coverage', '--no-threads', '--passWithNoTests'],
  },
  pytest: {
    runtime: 'python',
    configs: [/^pyproject\.toml$/, /^pytest\.ini$/, /^setup\.cfg$/, /^tox\.ini$/],
    drop: ['--do-it-manifest', '--json-report', '--json-report-file', '-q', '-v'],
    dropValue: ['--do-it-manifest', '--json-report-file'],
    bool: ['-q', '-v', '-x', '-s', '--json-report'],
  },
};

function gateFpLog(opts) {
  return (opts && opts.log) || ((m) => process.stderr.write(m + '\n'));
}

function gateFpGit(repo, args, env) {
  return cp.execFileSync('git', args, {
    cwd: repo, env: { ...(env || process.env), GIT_OPTIONAL_LOCKS: '0' }, maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function gateFpSplitZ(buf) {
  return buf.toString('utf8').split('\0').filter((s) => s !== '');
}

// == manifest assembly (D16) ==
function gateFpSortLines(lines) {
  return lines.slice().sort((a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')));
}

function gateFpLineText(fields) {
  return fields.map(String).join('\t');
}

function gateFpEncodable(fields) {
  return fields.every((f) => typeof f === 'string' && !/[\t\n\r]/.test(f) && f.isWellFormed());
}

// gateKeyAssemble(spineLines, adapterLines): each line is an array of fields. Returns {key, manifest, lines} or
// {key: null, reason: 'path-unencodable'}.
function gateKeyAssemble(spineLines, adapterLines) {
  const all = [...(spineLines || []), ...(adapterLines || [])];
  for (const l of all) if (!Array.isArray(l) || !gateFpEncodable(l.map(String))) return { key: null, reason: 'path-unencodable', manifest: null };
  const texts = gateFpSortLines(all.map(gateFpLineText));
  const manifest = 'rtg-key/1\n' + texts.map((t) => t + '\n').join('');
  return { key: sha256Bytes(Buffer.from(manifest, 'utf8')), manifest, lines: texts };
}

// argv minus selection-only flags, in original order, joined by NUL, hashed (D24, research table #19).
function gateFpRunnerLine(name, version, argv, drop) {
  const d = drop || GATE_FP_RUNNERS[name] || { drop: [], dropValue: [], bool: [] };
  const dropSet = new Set(d.drop || []);
  const dropValue = new Set(d.dropValue || []);
  const bool = new Set(d.bool || []);
  const kept = [];
  const args = argv || [];
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (a.startsWith('-')) {
      const flag = a.includes('=') ? a.slice(0, a.indexOf('=')) : a;
      if (dropSet.has(flag)) {
        if (!a.includes('=') && dropValue.has(flag) && i + 1 < args.length && !String(args[i + 1]).startsWith('-')) i++;
        continue;
      }
      kept.push(a);
      continue;
    }
    // positional: a test path when it does not follow a flag that may take a value (unknown flags keep their value)
    const prev = i > 0 ? String(args[i - 1]) : '';
    const prevTakesValue = prev.startsWith('-') && !prev.includes('=') && !bool.has(prev) && !dropSet.has(prev);
    if (!prevTakesValue) continue;
    kept.push(a);
  }
  return ['runner', name + '@' + version, sha256Bytes(Buffer.from(kept.join('\0'), 'utf8'))];
}

function gateFpComponents(lines) {
  const texts = lines.map(gateFpLineText);
  const by = (tag) => lines.filter((l) => l[0] === tag);
  const one = (tag) => { const l = by(tag)[0]; return l ? l : null; };
  const out = {};
  if (one('gate')) out.gate = one('gate')[1];
  if (one('runner')) out.runner = sha256Bytes(gateFpLineText(one('runner')));
  if (one('core')) out.core = one('core')[1];
  if (one('installed')) out.installed = one('installed')[1];
  out.env = sha256Bytes(gateFpSortLines(by('env').map(gateFpLineText)).map((t) => t + '\n').join(''));
  if (one('platform')) out.platform = sha256Bytes(gateFpLineText(one('platform')));
  if (one('class')) out.class = one('class')[1];
  if (one('tree')) out.tree = one('tree')[1];
  out.deps = sha256Bytes(gateFpSortLines(by('dep').map(gateFpLineText)).map((t) => t + '\n').join(''));
  void texts;
  return out;
}

// == file hashing (D18) ==
const gateFpStatCache = new Map();

function gateFpWideBits(rel, bytes) {
  const ext = path.extname(rel).toLowerCase();
  const text = GATE_FP_NODE_EXT.includes(ext) || ext === '.py' ? bytes.toString('utf8') : '';
  const nodeHit = GATE_FP_NODE_EXT.includes(ext) && new RegExp(GATE_FP_WIDE_NODE).test(text);
  const pyHit = ext === '.py' && new RegExp(GATE_FP_WIDE_PY).test(text);
  return [nodeHit ? 1 : 0, pyHit ? 1 : 0];
}

// Hash of the on-disk bytes (through symlinks) with the in-process stat cache. Returns {sha, wide} or {sha: '-'}.
function gateFpHashDisk(abs, rel) {
  let st;
  try { st = fs.statSync(abs, { bigint: true }); } catch { return { sha: '-', wide: [0, 0] }; }
  if (!st.isFile()) return { sha: '-', wide: [0, 0], notFile: true };
  const ck = [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].join(':');
  const hit = gateFpStatCache.get(ck);
  if (hit && hit.rel === rel) return { sha: hit.sha, wide: hit.wide };
  let bytes;
  try { bytes = readRegularFile(abs, BULK_READ_CAP); } catch { return { sha: '-', wide: [0, 0], unreadable: true }; }
  const out = { sha: sha256Bytes(bytes), wide: gateFpWideBits(rel, bytes) };
  gateFpStatCache.set(ck, { ...out, rel });
  return out;
}

function gateFpStatCacheClear() {
  gateFpStatCache.clear();
}

// Repo-relative realpath of a member (D18): symlinks resolved; outside the repository => @outside/{sha256(abs)};
// a missing tail is resolved through its deepest existing ancestor.
function gateFpRealRel(repo, rel) {
  const root = fs.realpathSync(repo);
  const abs = path.resolve(root, rel);
  let base = abs;
  const rest = [];
  let real = null;
  for (;;) {
    try { real = fs.realpathSync(base); break; } catch { /* walk up */ }
    const parent = path.dirname(base);
    if (parent === base) break;
    rest.unshift(path.basename(base));
    base = parent;
  }
  const full = real ? path.join(real, ...rest) : abs;
  const r = path.relative(root, full);
  if (!r || r.startsWith('..') || path.isAbsolute(r)) return { rel: '@outside/' + sha256Bytes(full), abs: full, outside: true };
  return { rel: r.split(path.sep).join('/'), abs: full, outside: false };
}

function gateFpHashPath(repo, rel, table) {
  const rr = gateFpRealRel(repo, rel);
  if (!rr.outside && table && table.hashes && Object.prototype.hasOwnProperty.call(table.hashes, rr.rel)) {
    return { path: rr.rel, sha: table.hashes[rr.rel], wide: (table.wide && table.wide[rr.rel]) || [0, 0] };
  }
  const h = gateFpHashDisk(rr.abs, rr.rel);
  return { path: rr.rel, sha: h.sha, wide: h.wide || [0, 0] };
}

function gateFpMemoDisabled(repo, env, tracked) {
  if ((tracked || []).some((p) => p === '.gitattributes' || p.endsWith('/.gitattributes'))) return 'gitattributes';
  try { if (fs.existsSync(path.join(repo, '.gitattributes'))) return 'gitattributes'; } catch { /* ignore */ }
  try {
    const common = gateFpGit(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir'], env).toString('utf8').trim();
    if (fs.existsSync(path.join(common, 'info', 'attributes'))) return 'info-attributes';
  } catch { /* ignore */ }
  let autocrlf = '';
  try { autocrlf = gateFpGit(repo, ['config', '--get', 'core.autocrlf'], env).toString('utf8').trim(); } catch { autocrlf = ''; }
  if (autocrlf && autocrlf !== 'false') return 'autocrlf';
  let filters = '';
  try { filters = gateFpGit(repo, ['config', '--get-regexp', '^filter\\.'], env).toString('utf8').trim(); } catch { filters = ''; }
  if (filters) return 'filter';
  return null;
}

function gateFpMemoSample(hits, fault) {
  if (!hits.length) return [];
  if (fault === 'memo_verify_all') return hits.slice();
  const n = Math.max(1, Math.ceil(hits.length / 100));
  const pick = new Set();
  while (pick.size < n) pick.add(hits[crypto.randomInt(hits.length)]);
  return Array.from(pick);
}

// A34 (I2): the state of a submodule checkout. => a sha256 token, or null when the state cannot be determined (the
// caller then allows no reuse). Absent directory and empty directory (not initialised) are states of their own. A
// checkout is keyed by the gitlink, its HEAD, a digest of `git diff HEAD` (staged and unstaged content) and every
// untracked, not ignored file's content hash. A nested submodule is not walked: unknown.
const GATE_FP_GIT_LOCATION_ENV = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_PREFIX'];
function gateFpSubmoduleState(repo, rel, blob, env) {
  const abs = path.join(repo, rel);
  let st;
  try { st = fs.lstatSync(abs); } catch (err) { return err && err.code === 'ENOENT' ? sha256Bytes('gitlink-absent ' + blob) : null; }
  if (!st.isDirectory()) return null;
  let names;
  try { names = fs.readdirSync(abs); } catch { return null; }
  if (!names.length) return sha256Bytes('gitlink-uninit ' + blob);
  if (!names.includes('.git')) return null;
  const subEnv = { ...(env || process.env) };
  for (const k of GATE_FP_GIT_LOCATION_ENV) delete subEnv[k];
  try {
    const top = gateFpGit(abs, ['rev-parse', '--show-toplevel'], subEnv).toString('utf8').trim();
    if (fs.realpathSync(top) !== fs.realpathSync(abs)) return null;
    const head = gateFpGit(abs, ['rev-parse', '--verify', 'HEAD'], subEnv).toString('utf8').trim();
    if (!/^[0-9a-f]{40,64}$/.test(head)) return null;
    for (const r of gateFpSplitZ(gateFpGit(abs, ['ls-files', '-s', '-z'], subEnv))) if (r.startsWith('160000 ')) return null;
    const diff = gateFpGit(abs, ['diff', 'HEAD', '--binary', '--no-ext-diff', '--no-textconv', '--ignore-submodules=none'], subEnv);
    const parts = ['rtg-gitlink/2', blob, head, sha256Bytes(diff)];
    for (const u of gateFpSplitZ(gateFpGit(abs, ['ls-files', '-o', '--exclude-standard', '-z'], subEnv)).sort()) {
      if (u.endsWith('/')) return null; // a repository inside it: not walked
      const h = gateFpHashDisk(path.join(abs, u), u);
      if (!h || typeof h.sha !== 'string') return null;
      parts.push(u + '\t' + h.sha + '\t' + gateFpPathFacts(path.join(abs, u), h.sha));
    }
    return sha256Bytes(parts.join('\n'));
  } catch {
    return null;
  }
}

// A34 (I1): git-ignored `.env*` files are keyed by default, without `gates.reuse.env_files`, through the same salted
// HMAC env lines (digests only, never values; G-6). Wholly ignored directories (`node_modules/`, `dist/`) are listed as
// one entry by `--directory` and never walked, so an `.env*` inside one is not seen. Own state is left out.
function gateFpIgnoredEnvFiles(repo, env) {
  const out = [];
  for (const p of gateFpSplitZ(gateFpGit(repo, ['ls-files', '-o', '-i', '--exclude-standard', '--directory', '-z'], env))) {
    if (p.endsWith('/')) continue;
    const segs = p.split('/');
    if (!/^\.env/.test(segs[segs.length - 1]) || segs.includes('node_modules') || GATE_FP_OWN_STATE.test(p)) continue;
    out.push(p);
  }
  return out.sort();
}

// CP-04 r5: what a content hash does not say about a path, read from disk without following links: its type, a
// file's exec bits, a symlink's text. A regular file that has no hash (over the read cap, unreadable) carries its size
// and mtime instead, so an edit still moves the digest.
function gateFpPathFacts(abs, sha) {
  let st;
  try { st = fs.lstatSync(abs, { bigint: true }); } catch { return '-'; }
  if (st.isSymbolicLink()) { try { return 'l' + JSON.stringify(fs.readlinkSync(abs)); } catch { return 'l?'; } }
  if (st.isDirectory()) return 'd';
  if (!st.isFile()) return 'o';
  const kind = (st.mode & 0o111n) !== 0n ? 'x' : 'f';
  return sha === '-' ? kind + ':' + st.size + ':' + st.mtimeNs : kind;
}

// {hashes: {path: sha|-}, wide: {path: [node, py]}, facts: {path: token}, tracked, untracked, dirty, memoHits,
//  memoDisabled, links, submoduleUnknown}
function gateFpHashTable(repo, store, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const log = gateFpLog(o);
  const fault = env.DO_IT_FAULT || '';
  const ls = gateFpSplitZ(gateFpGit(repo, ['ls-files', '-s', '-v', '-z'], env));
  const entries = [];
  for (const rec of ls) {
    const m = /^(\S+) ([0-7]+) ([0-9a-f]+) ([0-9]+)\t([\s\S]*)$/.exec(rec);
    if (!m) continue;
    if (m[4] !== '0' && entries.some((e) => e.path === m[5])) continue;
    entries.push({ tag: m[1], mode: m[2], blob: m[3], path: m[5] });
  }
  const untracked = gateFpSplitZ(gateFpGit(repo, ['ls-files', '-o', '--exclude-standard', '-z'], env));
  const dirty = new Set(gateFpSplitZ(gateFpGit(repo, ['diff-files', '-z', '--name-only'], env)));
  // declared env files are keyed by salted HMAC only (G-6): never plain-hashed into the table, the tree or the memo
  const exclude = new Set(o.exclude || []);
  for (let i = entries.length - 1; i >= 0; i--) if (exclude.has(entries[i].path)) entries.splice(i, 1);
  for (let i = untracked.length - 1; i >= 0; i--) if (exclude.has(untracked[i])) untracked.splice(i, 1);
  const tracked = entries.map((e) => e.path);
  const memoDisabled = store ? gateFpMemoDisabled(repo, env, tracked) : 'no-store';
  const memoFile = store ? path.join(store.dir, 'blobmemo.jsonl') : null;
  let memo = memoDisabled ? new Map() : gateStoreMemoRead(store);
  const hashes = {};
  const wide = {};
  const hits = [];
  const fresh = [];
  const links = {};
  const submoduleUnknown = [];
  const pd = GATE_FP_WIDE_DIGEST;
  const fromDisk = (e) => {
    const h = gateFpHashDisk(path.join(repo, e.path), e.path);
    hashes[e.path] = h.sha;
    wide[e.path] = h.wide || [0, 0];
    return h;
  };
  for (const e of entries) {
    if (e.mode === '120000') {
      const rr = gateFpRealRel(repo, e.path);
      links[e.path] = rr.rel;
      const h = gateFpHashDisk(rr.abs, rr.rel);
      hashes[e.path] = h.sha;
      wide[e.path] = h.wide || [0, 0];
      continue;
    }
    if (e.mode === '160000') {
      // A34 (I2): a submodule is keyed by its checked-out HEAD and its dirty state, not only the index gitlink
      const st = gateFpSubmoduleState(repo, e.path, e.blob, env);
      if (st === null) submoduleUnknown.push(e.path);
      hashes[e.path] = st === null ? sha256Bytes('gitlink-unknown ' + e.blob) : st;
      wide[e.path] = [0, 0];
      continue;
    }
    const bypass = /^[a-z]$/.test(e.tag) || e.tag === 'S' || dirty.has(e.path);
    const m = !memoDisabled && !bypass ? memo.get(e.blob) : undefined;
    if (m && m.w && Array.isArray(m.w[pd])) {
      hashes[e.path] = m.s;
      wide[e.path] = m.w[pd];
      hits.push(e);
      continue;
    }
    const h = fromDisk(e);
    if (!memoDisabled && !bypass && h.sha !== '-') fresh.push({ b: e.blob, s: h.sha, w: { [pd]: h.wide } });
  }
  // adversarial verification of memo hits (1%, at least 1; all under DO_IT_FAULT=memo_verify_all)
  const sample = gateFpMemoSample(hits, fault); // MEMO-VERIFY
  let mismatch = false;
  for (const e of sample) {
    const h = gateFpHashDisk(path.join(repo, e.path), e.path);
    if (h.sha !== hashes[e.path]) { mismatch = true; break; }
  }
  let memoHits = hits.length;
  if (mismatch) {
    log('[gate-fingerprint] blob memo mismatch: memo discarded');
    try { fs.renameSync(memoFile, memoFile + '.bad-' + Date.now()); } catch { /* already moved */ }
    memo = new Map();
    for (const e of hits) {
      const h = fromDisk(e);
      if (h.sha !== '-') fresh.push({ b: e.blob, s: h.sha, w: { [pd]: h.wide } });
    }
    memoHits = 0;
  }
  if (!memoDisabled && fresh.length) { try { gateStoreMemoAppend(store, fresh); } catch { /* memo is an optimisation */ } }
  for (const rel of untracked) {
    if (rel.endsWith('/') && !GATE_FP_OWN_STATE.test(rel)) {
      // git lists an untracked repository inside this one as a single entry: keyed like a submodule checkout
      const st = gateFpSubmoduleState(repo, rel, 'untracked', env);
      if (st === null) submoduleUnknown.push(rel);
      hashes[rel] = st === null ? '-' : st;
      wide[rel] = [0, 0];
      continue;
    }
    const h = gateFpHashDisk(path.join(repo, rel), rel);
    hashes[rel] = h.sha;
    wide[rel] = h.wide || [0, 0];
  }
  const facts = {};
  for (const rel of Object.keys(hashes)) facts[rel] = gateFpPathFacts(path.join(repo, rel), hashes[rel]);
  return { hashes, wide, facts, tracked, untracked, dirty: Array.from(dirty).sort(), memoHits, memoDisabled, links, submoduleUnknown };
}

// do-it's own state and its worktrees are never part of the universe: do-it writes there between two runs.
const GATE_FP_OWN_STATE = /(^|\/)\.(do-it|worktrees)\//;

// A34: the one whole-tree digest on every key (WIDE as the `tree` line, NARROW as the `@unclaimed/` dep line). Its
// universe is the hash table (tracked files plus untracked files that are not ignored), minus do-it's own state (any
// path with a `.do-it/` or `.worktrees/` segment) and minus the `gates.inert` matches (opts.inert, owner assertion).
// Each line holds the path, its content hash and its facts (type, exec bits, symlink text).
// => {digest, total, kept, inert, ignored}
function gateFpTreeDigest(table, opts) {
  const o = opts || {};
  const inert = gateFpInertCompile(o.inert || [], o);
  const hashes = (table && table.hashes) || {};
  const facts = (table && table.facts) || {};
  const all = Object.keys(hashes);
  const lines = [];
  let inertN = 0;
  for (const p of all) {
    if (GATE_FP_OWN_STATE.test(p)) continue;
    if (inert.patterns.length && inert.match(p)) { inertN++; continue; }
    lines.push('t\t' + p + '\t' + hashes[p] + '\t' + (facts[p] || '?'));
  }
  const digest = sha256Bytes('rtg-tree/2\n' + gateFpSortLines(lines).map((l) => l + '\n').join(''));
  return { digest, total: all.length, kept: lines.length, inert: inertN, ignored: inert.ignored };
}

function gateFpTree(table, opts) {
  return gateFpTreeDigest(table, opts).digest;
}

// == globs and the NEVER set (D23) ==
function gateGlobRe(pattern) {
  const p = String(pattern);
  const conv = (s, allowBrace) => {
    let re = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '*') {
        if (s[i + 1] === '*') {
          i++;
          if (s[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
        } else re += '[^/]*';
      } else if (c === '?') re += '[^/]';
      else if (c === '[') {
        const j = s.indexOf(']', i + 2);
        if (j < 0) throw new Error('unclosed [');
        let body = s.slice(i + 1, j);
        if (body.startsWith('!')) body = '^' + body.slice(1);
        re += '[' + body.replace(/\\/g, '\\\\') + ']';
        i = j;
      } else if (c === '{') {
        if (!allowBrace) throw new Error('nested {');
        const j = s.indexOf('}', i + 1);
        if (j < 0) throw new Error('unclosed {');
        const body = s.slice(i + 1, j);
        if (body.includes('{')) throw new Error('nested {');
        re += '(?:' + body.split(',').map((alt) => conv(alt, false)).join('|') + ')';
        i = j;
      } else if (c === ']' || c === '}') {
        throw new Error('unbalanced ' + c);
      } else re += c.replace(/[.+^$()|\\]/g, '\\$&');
    }
    return re;
  };
  return new RegExp('^' + conv(p.replace(/^\.?\//, ''), true) + '$');
}

function gateGlobMatch(file, pattern, compiled) {
  const re = compiled || gateGlobRe(pattern);
  const target = String(pattern).includes('/') ? file : file.split('/').pop();
  return re.test(target);
}

// {match(file) => {never, pattern}, invalid: [patterns]}; an unparsable pattern makes every file NEVER, printed once.
function gateNeverCompile(globs, opts) {
  const log = gateFpLog(opts);
  const list = [];
  const invalid = [];
  for (const g of globs || []) {
    try { list.push({ pattern: g, re: gateGlobRe(g) }); } catch { invalid.push(g); }
  }
  for (const g of invalid) log('[gate-fingerprint] invalid reuse glob: ' + g);
  return {
    invalid,
    match(file) {
      if (invalid.length) return { never: true, pattern: invalid[0] };
      for (const x of list) if (gateGlobMatch(file, x.pattern, x.re)) return { never: true, pattern: x.pattern };
      return { never: false, pattern: null };
    },
  };
}

function gateNeverMatch(file, globs, opts) {
  return gateNeverCompile(globs, opts).match(file);
}

// NEVER precedence lives here only (G-16): V1 must call this for every file.
function gateReuseDecision(input) {
  const fold = (input && input.fold) || {};
  const never = input && input.never;
  if (never && never.never) return { reuse: false, reason: 'never-set', pattern: never.pattern };
  return { reuse: fold.reuse || false, reason: fold.reason || 'no-row', pattern: null };
}

// == CORE sub-manifest (D19) ==
function gateFpTsPaths(repo) {
  try {
    const raw = readRegularFile(path.join(repo, 'tsconfig.json'), 1024 * 1024).toString('utf8');
    const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'])\/\/.*$/gm, '$1').replace(/,(\s*[}\]])/g, '$1');
    const j = JSON.parse(stripped);
    const co = (j && j.compilerOptions) || {};
    return { baseUrl: co.baseUrl || null, paths: co.paths || {} };
  } catch {
    return { baseUrl: null, paths: {} };
  }
}

function gateFpIsFile(abs) {
  try { return fs.statSync(abs).isFile(); } catch { return false; }
}

function gateFpResolveFile(repo, relBase) {
  const abs = path.join(repo, relBase);
  if (gateFpIsFile(abs)) return relBase;
  for (const ext of GATE_FP_RESOLVE_EXT) if (gateFpIsFile(abs + ext)) return relBase + ext;
  for (const ext of GATE_FP_RESOLVE_EXT) if (gateFpIsFile(path.join(abs, 'index' + ext))) return relBase + '/index' + ext;
  return null;
}

// resolve a specifier from a repo-relative directory: {rel} | {unresolved: true} | {pkg: true}
function gateFpResolveSpec(repo, fromDir, spec, ts) {
  const norm = (p) => path.posix.normalize(p);
  if (spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..') {
    const rel = norm(path.posix.join(fromDir || '.', spec));
    if (rel.startsWith('..')) return { unresolved: true };
    const r = gateFpResolveFile(repo, rel);
    return r ? { rel: r } : { unresolved: true };
  }
  if (spec.startsWith('/')) return { unresolved: true };
  const tsc = ts || { baseUrl: null, paths: {} };
  for (const [pat, targets] of Object.entries(tsc.paths || {})) {
    const star = pat.indexOf('*');
    let tail = null;
    if (star < 0) { if (spec === pat) tail = ''; } else if (spec.startsWith(pat.slice(0, star)) && spec.endsWith(pat.slice(star + 1))) {
      tail = spec.slice(star, spec.length - (pat.length - star - 1));
    }
    if (tail === null) continue;
    for (const t of Array.isArray(targets) ? targets : []) {
      const rel = norm(path.posix.join(tsc.baseUrl || '.', String(t).replace('*', tail)));
      const r = rel.startsWith('..') ? null : gateFpResolveFile(repo, rel);
      if (r) return { rel: r };
    }
    return { unresolved: true };
  }
  if (tsc.baseUrl) {
    const rel = norm(path.posix.join(tsc.baseUrl, spec));
    const r = rel.startsWith('..') ? null : gateFpResolveFile(repo, rel);
    if (r && !r.startsWith('node_modules/')) return { rel: r };
  }
  return { pkg: true };
}

function gateFpSpecifiers(text) {
  const out = [];
  const res = [
    /\bimport\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"\n]+)['"]/g,
    /\bexport\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+)?from\s+['"]([^'"\n]+)['"]/g,
    /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
    /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
  ];
  for (const re of res) { let m; while ((m = re.exec(text))) out.push(m[1]); }
  return Array.from(new Set(out));
}

function gateFpLiterals(text) {
  const out = [];
  const re = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] === '`' && m[2].includes('${')) continue;
    if (m[2].includes('\\')) continue;
    out.push(m[2]);
  }
  return out;
}

// == A31 (CP-04 r2, R2-A/R2-C): CORE modules are scanned like test closures ==
// A CORE module that runs in the test runtime (a setup file, a global setup, a test environment, a transformer, a mock,
// a conftest.py, and every module they import) can read a file or load a module the static walk never sees. Such a read
// can change any test, so a §4.6 hit, a loading form below, or a literal naming a tracked directory in any of them makes
// every file of the leg WIDE (wideAll). The loading forms are the union of the jest (`dynamicLoads`) and vitest
// (`dynamicHit`) scans plus the A31 adversarial forms; the Python ones are a regex superset of the adapter's AST scan.
// Comments and strings are not stripped (A17): a word costs a WIDE leg, never a stale PASS.
const GATE_FP_CORE_DYN_NODE = [
  /\brequire\s*\(\s*(?!(['"`])[^'"`$\n]*\1\s*\))/,
  /(?<!-)\brequire\b(?!-)(?!\s*\()(?!\s*\.\s*resolve\s*\(\s*(['"])[^'"\n]+\1\s*[,)])(?!\s*\.\s*main\s*[!=]==?)/,
  /\bimport\s*\(\s*(?!(['"`])[^'"`$\n]*\1\s*[,)])/,
  /\b(?:vi|jest)\s*\[/,
  /=\s*(?:vi|jest)\b(?!\s*\.)/,
  /\bvi\s+as\b/,
  /\b_load\s*\(/,
  /(?:\brequire\s*\(|\bfrom|\bimport\s*\(?)\s*['"`](?:node:)?(?:module|vm|worker_threads)['"`]/,
  /\beval\b/,
  /\bnew\s+Function\b|\bFunction\s*\(/,
  /\bcreateRequire\b/,
  /\bvi\s*\.\s*(?:mock|doMock|unmock|doUnmock|importActual|importMock|hoisted)\s*\(\s*(?!(['"`])[^'"`$\n]*\1|import\s*\(\s*(['"`])[^'"`$\n]*\2)/,
  /\bjest\s*\.\s*(?:mock|doMock|unmock|dontMock|requireActual|requireMock|setMock|createMockFromModule|genMockFromModule)\s*\(\s*(?!(['"])[^'"\n]+\1)/,
  /(?<!\bjest\s*\.\s*)\b(?:requireActual|requireMock|doMock|setMock|createMockFromModule|genMockFromModule)\b/,
  /\\u[0-9a-fA-F{]/,
  /\barguments\b/,
  /\b(?:module|require|vi|jest|globalThis|global|process|window|self)(?:\s|\/\*[\s\S]*?\*\/|!|\)|\b(?:as|satisfies)\s+[^)[\n]{1,80}\))*(?:\?\.\s*)?\[/,
  /(?<![=!<>])=\s*(?:module|globalThis|global|window|self)\b(?!\s*(?:\.|\?\.|\[))/,
  /\bmodule\s*\.\s*constructor\b|\bmainModule\b/,
  // A31 adversarial forms (CP-04 r2 L2-L4): a function's constructor used as Function, indirect eval (covered by the
  // bare `eval` word above), getBuiltinModule, process.binding, a computed or aliased import.meta.
  /\.\s*constructor\s*\(|\)\s*\.\s*constructor\b/,
  /\bgetBuiltinModule\b/,
  /\bprocess\s*\.\s*_?(?:linkedB|b)inding\b/,
  /\bimport\s*\.\s*meta\s*(?:\?\.\s*)?\[|=\s*import\s*\.\s*meta\b(?!\s*\.)/,
];
const GATE_FP_CORE_DYN_PY = /\bimportlib\b(?![._]metadata)|__import__|\bimport_module\b|(?<![.\w])(?:exec|eval|compile|execfile)\b|\brunpy\b|\bimp\b|\bzipimport\b|__builtins__|\bbuiltins\b|\bsys\s*\.\s*(?:modules|path|meta_path|path_hooks)\b|spec_from_file_location|module_from_spec|exec_module|\b(?:globals|locals)\s*\(\s*\)\s*\[|\bvars\s*\(|\bgetattr\s*\(\s*(?:sys|builtins|importlib|__builtins__)\b|\bsite\s*\.\s*addsitedir|syspath_prepend/;

// `vi` handed to a call as a value, judged with import/export name lists removed (the vitest scan's VI_ARG rule).
const GATE_FP_VI_ARG = /[(,]\s*vi\s*(?:,|\)(?!\s*=>))/;
const GATE_FP_NAME_LIST = /\b(?:import|export)\s+(?:type\s+)?\{[^}]*\}/g;

// The pytest adapter's binding-import rule (A22: binding a loader or a reader is a hit even unused): its loader and read
// prefixes, matched on the canonical dotted name an import binds. `from sys import path`, `import sys as s` and
// `from io import open as o` are caught here, where the regex above sees no dotted use.
const GATE_FP_PY_BIND = [
  'importlib', 'importlib_resources', 'imp', 'runpy', 'pkgutil', 'zipimport', 'builtins', '__builtins__', 'site.addsitedir',
  'import_module', 'reload', 'run_path', 'run_module', 'spec_from_file_location', 'module_from_spec',
  'sys.modules', 'sys.path', 'sys.path_hooks', 'sys.meta_path',
  'open', 'io.open', 'codecs.open', 'os.open', 'os.fdopen', 'os.popen', 'os.system', 'os.listdir', 'os.scandir', 'os.walk',
  'os.fwalk', 'os.stat', 'os.lstat', 'os.access', 'os.path.exists', 'os.path.lexists', 'os.path.isfile', 'os.path.isdir',
  'os.path.islink', 'os.path.getsize', 'os.path.getmtime', 'subprocess', 'glob', 'fnmatch.filter', 'shutil', 'pathlib',
  'json.load', 'yaml.load', 'yaml.safe_load', 'yaml.full_load', 'yaml.unsafe_load', 'yaml.load_all', 'yaml.safe_load_all',
  'pickle.load', 'marshal.load', 'tomllib.load', 'toml.load', 'numpy.load', 'numpy.loadtxt', 'numpy.genfromtxt',
  'numpy.fromfile', 'numpy.memmap', 'sqlite3', 'zipfile', 'tarfile', 'configparser', 'dotenv', 'shelve', 'dbm', 'csv.reader',
  'csv.DictReader', 'h5py', 'PIL.Image.open', 'xml.etree', 'xml.dom', 'xml.sax', 'lxml', 'sqlalchemy', 'duckdb', 'torch.load',
  'joblib.load', 'pkg_resources', 'doctest.testfile', 'tomli.load', 'git', 'sh', 'plumbum',
];
const GATE_FP_PY_BIND_EXEMPT = ['importlib.metadata', 'importlib_metadata'];
// Modules whose alias hides a dotted use from the regex (`import sys as s; s.path.insert(…)`).
const GATE_FP_PY_ALIAS_OBJ = /^[ \t]*import[ \t]+(?:[\w.]+[ \t]*,[ \t]*)*(?:sys|os|io|builtins|importlib|pathlib|subprocess|shutil|json|yaml|pickle|numpy|pandas)(?:\.[\w.]+)?[ \t]+as\b/m;
const gateFpPyPrefix = (name, list) => list.some((p) => name === p || name.startsWith(p + '.'));

function gateFpCorePyHit(text) {
  const t = String(text || '');
  if (new RegExp(GATE_FP_WIDE_PY).test(t)) return '§4.6';
  if (GATE_FP_CORE_DYN_PY.test(t)) return 'dynamic';
  if (GATE_FP_PY_ALIAS_OBJ.test(t)) return 'alias';
  const pi = gateFpPyImports(t);
  if (pi.dynamic) return 'dynamic';
  const fromRe = /^[ \t]*from[ \t]+([\w.]+)[ \t]+import[ \t]+(\([^)]*\)|[^\n#;]+)/gm;
  let m;
  while ((m = fromRe.exec(t.replace(/\\\r?\n/g, ' ')))) {
    for (const part of m[2].replace(/[()]/g, ' ').split(',')) {
      const n = part.trim().split(/\s+as\s+/)[0].trim();
      if (!n || n === '*') continue;
      const full = m[1] + '.' + n;
      if (gateFpPyPrefix(full, GATE_FP_PY_BIND_EXEMPT) || gateFpPyPrefix(m[1], GATE_FP_PY_BIND_EXEMPT)) continue;
      if (gateFpPyPrefix(full, GATE_FP_PY_BIND) || /^pandas\.read_/.test(full)) return 'import ' + full;
    }
  }
  for (const imp of pi.imports) {
    if (imp.level || imp.names.length || gateFpPyPrefix(imp.name, GATE_FP_PY_BIND_EXEMPT)) continue;
    if (gateFpPyPrefix(imp.name, GATE_FP_PY_BIND)) return 'import ' + imp.name;
  }
  return null;
}

function gateFpCoreDynamic(rel, text) {
  const ext = path.posix.extname(rel).toLowerCase();
  if (ext === '.py') return GATE_FP_CORE_DYN_PY.test(text);
  if (GATE_FP_NODE_EXT.includes(ext) || ext === '.mts' || ext === '.cts') {
    return GATE_FP_CORE_DYN_NODE.some((re) => re.test(text)) || GATE_FP_VI_ARG.test(String(text).replace(GATE_FP_NAME_LIST, ''));
  }
  return false;
}

function gateFpIsDir(abs) {
  try { return fs.statSync(abs).isDirectory(); } catch { return false; }
}

// Every directory that holds a tracked (or untracked, not ignored) file: the R2-C literal rule's universe.
function gateFpTrackedDirs(hashes) {
  const dirs = new Set();
  for (const p of Object.keys(hashes || {})) {
    let i = p.lastIndexOf('/');
    while (i > 0) {
      const d = p.slice(0, i);
      if (dirs.has(d)) break;
      dirs.add(d);
      i = d.lastIndexOf('/');
    }
  }
  return dirs;
}

// A31 R2-C: a string literal that names a tracked file or directory, resolved against the module's directory and the
// repository root. => {files: [rel], dirs: [rel]}. Specifiers already followed as imports, pure dot paths, absolute
// paths, patterns and anything outside the repository are skipped.
function gateFpLiteralPaths(rel, text, hashes, dirs, skip) {
  const out = { files: [], dirs: [] };
  const here = path.posix.dirname(rel);
  for (const lit of gateFpLiterals(text)) {
    if (!lit || lit.length > 300 || (skip && skip.has(lit))) continue;
    if (lit.startsWith('/') || /^[./]*$/.test(lit) || /[*?$^|()[\]{}<>:\0\s]/.test(lit)) continue;
    for (const base of [here === '.' ? '' : here, '']) {
      const cand = path.posix.normalize(path.posix.join(base || '.', lit)).replace(/\/+$/, '');
      if (!cand || cand === '.' || cand.startsWith('..')) continue;
      if (Object.prototype.hasOwnProperty.call(hashes, cand)) { out.files.push(cand); break; }
      if (dirs.has(cand)) { out.dirs.push(cand); break; }
    }
  }
  return out;
}

// Python import edges of one module (a regex port of the pytest adapter's AST walk; over-inclusive is the fail-closed
// direction). => {imports: [{level, name, names}], dynamic}. `pytest_plugins` and `importorskip` literals are edges;
// any other value is dynamic.
const GATE_FP_PY_NAME = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;
function gateFpPyImports(text) {
  const t = String(text || '').replace(/\\\r?\n/g, ' ');
  const imports = [];
  let dynamic = false;
  let m;
  const imp = /^[ \t]*import[ \t]+([^\n#;]+)/gm;
  while ((m = imp.exec(t))) {
    for (const part of m[1].split(',')) {
      const nm = part.trim().split(/\s+as\s+/)[0].trim();
      if (GATE_FP_PY_NAME.test(nm)) imports.push({ level: 0, name: nm, names: [] });
    }
  }
  const frm = /^[ \t]*from[ \t]+(\.*)[ \t]*([\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n#;]+)/gm;
  while ((m = frm.exec(t))) {
    if (m[2] && !GATE_FP_PY_NAME.test(m[2])) continue;
    const names = m[3].replace(/[()]/g, ' ').split(',').map((x) => x.trim().split(/\s+as\s+/)[0].trim()).filter((x) => /^[A-Za-z_]\w*$/.test(x));
    imports.push({ level: m[1].length, name: m[2], names });
  }
  const lits = (body) => {
    const rest = body.replace(/(['"])[^'"\n]*\1/g, '').replace(/[\s,[\]()]/g, '');
    if (rest) dynamic = true;
    for (const lit of gateFpLiterals(body)) if (GATE_FP_PY_NAME.test(lit)) imports.push({ level: 0, name: lit, names: [] });
  };
  const pp = /\bpytest_plugins\b[ \t]*(?::[^=\n]*)?\+?=[ \t]*/g;
  while ((m = pp.exec(t))) {
    const v = /^(\[[^\]]*\]|\([^)]*\)|(['"])[^'"\n]*\2)/.exec(t.slice(m.index + m[0].length));
    if (v) lits(v[1]); else dynamic = true;
  }
  const ios = /\bimportorskip\s*\(\s*/g;
  while ((m = ios.exec(t))) {
    const v = /^(['"])([^'"\n]*)\1/.exec(t.slice(m.index + m[0].length));
    if (v && GATE_FP_PY_NAME.test(v[2])) imports.push({ level: 0, name: v[2], names: [] }); else dynamic = true;
  }
  return { imports, dynamic };
}

// => {files: [rel], found} of one dotted module: its parent package inits plus module.py or module/__init__.py
// (port of the pytest adapter's _module_files; roots are repo-relative, '' is the repository root).
function gateFpPyModuleFiles(repo, roots, dotted) {
  const parts = dotted.split('.');
  for (const root of roots) {
    const files = [];
    let cur = root;
    let ok = true;
    for (let i = 0; i < parts.length; i++) {
      cur = cur ? cur + '/' + parts[i] : parts[i];
      const last = i === parts.length - 1;
      if (gateFpIsFile(path.join(repo, cur, '__init__.py'))) files.push(cur + '/__init__.py');
      if (last) {
        if (gateFpIsFile(path.join(repo, cur + '.py'))) { files.push(cur + '.py'); return { files, found: true }; }
        if (gateFpIsDir(path.join(repo, cur))) return { files, found: true };
        ok = false;
      } else if (!gateFpIsDir(path.join(repo, cur))) { ok = false; break; }
    }
    if (ok && files.length) return { files, found: true };
  }
  return { files: [], found: false };
}

// One Python import => {files, unresolved} (port of the adapter's _resolve_import: a repo-local top-level name that
// resolves to no module is unresolved, never guessed).
function gateFpPyResolve(repo, roots, imp, here) {
  const files = [];
  let unresolved = 0;
  const h = here === '.' ? '' : here;
  if (imp.level) {
    let base = path.posix.normalize(path.posix.join(h || '.', ...Array(imp.level - 1).fill('..')));
    if (base.startsWith('..')) return { files, unresolved: 1 };
    if (base === '.') base = '';
    if (imp.name) {
      const r = gateFpPyModuleFiles(repo, [base], imp.name);
      if (r.found) files.push(...r.files); else unresolved++;
    }
    const init = (base ? base + '/' : '') + '__init__.py';
    if (gateFpIsFile(path.join(repo, init))) files.push(init);
    for (const n of imp.names) {
      const r = gateFpPyModuleFiles(repo, [base], imp.name ? imp.name + '.' + n : n);
      if (r.found) files.push(...r.files);
    }
    return { files, unresolved };
  }
  const rs = [...roots, h];
  if (imp.name) {
    const r = gateFpPyModuleFiles(repo, rs, imp.name);
    const top = imp.name.split('.')[0];
    if (r.found) files.push(...r.files);
    else if (rs.some((x) => { const b = x ? x + '/' : ''; return fs.existsSync(path.join(repo, b + top)) || fs.existsSync(path.join(repo, b + top + '.py')); })) unresolved++;
  }
  for (const n of imp.names) {
    const r = gateFpPyModuleFiles(repo, rs, imp.name ? imp.name + '.' + n : n);
    if (r.found) files.push(...r.files);
  }
  return { files, unresolved };
}

// == A32 (owner ruling 2026-12-18): precision of the CORE rule ==
// (1) A runner config file (jest/vitest/vite config, pytest.ini, pyproject.toml, setup.cfg, tox.ini) is judged on its
//     code, not its prose. Comments name no CORE member and never widen. Instead:
//     - a literal naming a tracked file is a member;
//     - dotenv in code makes the tracked `.env*` files members;
//     - a dynamic load, a read whose path does not resolve, or a spawn, in code, widens the leg.
// (2) In a runtime CORE module, comments still count (A17). A read whose path resolves statically to a tracked file or
//     directory makes that file (or every tracked file under the directory) a member instead of widening. When unsure,
//     the leg is WIDE.
// Both rules work by masking. A recognised read (or dotenv use, or reader import whose every use was recognised) is
// blanked; then the A31 scans run, unchanged, on what is left.
const GATE_FP_RUNNER_CFG = /^(?:(?:jest|vitest|vite)\.config\.(?:js|cjs|mjs|ts|cts|mts|json)|pytest\.ini|pyproject\.toml|setup\.cfg|tox\.ini)$/;
const GATE_FP_MASK = '_rtgS_';
const gateFpIsLT = (c) => c === '\n' || c === '\r' || c === '\u2028' || c === '\u2029';
const gateFpWs = (s, i) => { let k = i; while (k < s.length && /\s/.test(s[k])) k++; return k; };
const gateFpHas = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const GATE_FP_RE_KW = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
// §4.6 Node without the two bare words a config's code can hold without reading the tree (`git ` in a string, `dotenv`,
// which (1) turns into `.env*` members). Every read API, spawn and fs import stays.
const GATE_FP_CFG_WIDE_NODE = GATE_FP_WIDE_NODE.replace('|\\bgit ', '').replace('|\\bdotenv\\b', '');

// The code of a JS/TS config. Comments are blanked and newlines are kept, so offsets and line numbers hold. Strings,
// templates and regex literals are untouched.
// Returns null when the scan is unsure, and the caller then judges the raw text (A17). Unsure means any of:
// - an unterminated string, template, regex or block comment;
// - a backslash outside a string;
// - a quote, template or comment that starts on the same line as a `/` read as division (a misread regex literal holds
//   its `//` or `/*` on its own line, since a regex cannot span lines).
// `//` ends at LF, CR, LS and PS (the F1–F3 lesson). LS inside a string does not end anything (F4).
function gateFpJsCode(text) {
  const s = String(text);
  const n = s.length;
  const out = s.split('');
  let i = 0;
  let divPos = -1;
  let prev = '';
  let prevWord = '';
  let depth = 0;
  const tpl = [];
  const blank = (a, b) => { for (let k = a; k < b; k++) if (!gateFpIsLT(s[k])) out[k] = ' '; };
  const afterDiv = () => {
    if (divPos < 0) return false;
    for (let k = divPos; k < i; k++) if (gateFpIsLT(s[k])) return false;
    return true;
  };
  const tplStep = (j0) => {
    let j = j0;
    for (;;) {
      if (j >= n) return false;
      const d = s[j];
      if (d === '\\') { j += 2; continue; }
      if (d === '`') { i = j + 1; prev = 'w'; prevWord = ''; return true; }
      if (d === '$' && s[j + 1] === '{') { i = j + 2; tpl.push(depth); prev = 'p'; return true; }
      j++;
    }
  };
  while (i < n) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '\\') return null;
    if (c === '/' && (s[i + 1] === '/' || s[i + 1] === '*')) {
      if (afterDiv()) return null;
      let j;
      if (s[i + 1] === '/') { j = i + 2; while (j < n && !gateFpIsLT(s[j])) j++; } else {
        const e = s.indexOf('*/', i + 2);
        if (e < 0) return null;
        j = e + 2;
      }
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '/') {
      if (!(prev === '' || prev === 'p' || (prev === 'w' && GATE_FP_RE_KW.has(prevWord)))) { divPos = i; prev = 'p'; i++; continue; }
      let j = i + 1;
      let cls = false;
      for (;;) {
        if (j >= n || gateFpIsLT(s[j])) return null;
        const d = s[j];
        if (d === '\\') { if (j + 1 >= n || gateFpIsLT(s[j + 1])) return null; j += 2; continue; }
        if (cls) { if (d === ']') cls = false; } else if (d === '[') cls = true; else if (d === '/') break;
        j++;
      }
      j++;
      while (j < n && /[\w$]/.test(s[j])) j++;
      i = j;
      prev = 'w';
      prevWord = '';
      continue;
    }
    if (c === '"' || c === "'") {
      if (afterDiv()) return null;
      let j = i + 1;
      for (;;) {
        if (j >= n) return null;
        const d = s[j];
        if (d === '\\') { j += s[j + 1] === '\r' && s[j + 2] === '\n' ? 3 : 2; continue; }
        if (d === '\n' || d === '\r') return null;
        if (d === c) break;
        j++;
      }
      i = j + 1;
      prev = 'w';
      prevWord = '';
      continue;
    }
    if (c === '`') {
      if (afterDiv()) return null;
      if (!tplStep(i + 1)) return null;
      continue;
    }
    if (c === '}' && tpl.length && tpl[tpl.length - 1] === depth) {
      tpl.pop();
      if (!tplStep(i + 1)) return null;
      continue;
    }
    if (/[\w$]/.test(c) || c > '\u007f') {
      let j = i + 1;
      while (j < n && (/[\w$]/.test(s[j]) || s[j] > '\u007f')) j++;
      prevWord = s.slice(i, j);
      prev = 'w';
      i = j;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    prev = c === ')' || c === ']' || c === '}' ? 'w' : 'p';
    prevWord = '';
    i++;
  }
  if (tpl.length) return null;
  return out.join('');
}

// The code of a pyproject.toml: `#` comments outside strings blanked. null on an unterminated string.
function gateFpTomlCode(text) {
  const s = String(text);
  const n = s.length;
  const out = s.split('');
  let i = 0;
  while (i < n) {
    const c = s[i];
    if (c === '#') { while (i < n && s[i] !== '\n') { out[i] = ' '; i++; } continue; }
    if (c === '"' || c === "'") {
      const q = s.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      let j = i + q.length;
      for (;;) {
        if (j >= n) return null;
        if (c === '"' && s[j] === '\\') { j += 2; continue; }
        if (q.length === 1 && s[j] === '\n') return null;
        if (s.startsWith(q, j)) break;
        j++;
      }
      i = j + q.length;
      continue;
    }
    i++;
  }
  return out.join('');
}

// The code of a runner config file (rule 1). Returns null for a file the ruling does not name, and when the scan is
// unsure; the caller then keeps the raw text (comments count).
// - ini/cfg: only full-line `#`/`;` comments are blanked.
// - JSX/TSX configs are never stripped (F5/F6: JSX text can begin a line with `//`).
function gateFpCfgCode(rel, text) {
  const base = String(rel).split('/').pop();
  if (!GATE_FP_RUNNER_CFG.test(base)) return null;
  const ext = path.posix.extname(base).toLowerCase();
  if (ext === '.toml') return gateFpTomlCode(text);
  if (ext === '.ini' || ext === '.cfg') return String(text).replace(/^[ \t]*[#;][^\n]*/gm, (m) => ' '.repeat(m.length));
  return gateFpJsCode(text);
}

// -- static path values --
// A path value is one of:
// - {rel}: repo-relative, '' is the root;
// - {seg}: a relative literal, whose base is the cwd (the repo root, where the gate runs the runner);
// - {tmp}: outside the repository;
// - {mem}: an in-memory database.
// null means the path is not static.
function gateFpPathJoin(base, seg) {
  if (path.posix.isAbsolute(seg)) return null;
  const j = path.posix.normalize(path.posix.join(base || '.', seg));
  if (j === '..' || j.startsWith('../') || path.posix.isAbsolute(j)) return null;
  return j === '.' ? '' : j.replace(/\/+$/, '');
}
function gateFpPathRel(v) {
  if (!v) return null;
  if (v.rel !== undefined) return v.rel;
  if (v.seg !== undefined) return gateFpPathJoin('', v.seg);
  return null;
}
function gateFpPathCat(base, v) {
  if (!base || !v) return null;
  if (base.tmp) return v.seg !== undefined ? base : null;
  if (v.seg === undefined) return null;
  const b = gateFpPathRel(base);
  if (b === null) return null;
  const j = gateFpPathJoin(b, v.seg);
  return j === null ? null : { rel: j };
}
function gateFpPathUp(v) {
  if (!v) return null;
  if (v.tmp) return v;
  const r = gateFpPathRel(v);
  if (r === null || r === '') return null;
  const d = path.posix.dirname(r);
  return { rel: d === '.' ? '' : d };
}
function gateFpLitVal(lit) {
  if (lit === ':memory:') return { mem: true };
  if (!lit || path.posix.isAbsolute(lit) || /[:\\\0]/.test(lit)) return null;
  return { seg: lit };
}
// Comma-separated arguments up to `)`: [values] and the end. null if any argument is not static.
function gateFpArgsWith(s, k0, one) {
  const vals = [];
  let k = gateFpWs(s, k0);
  for (;;) {
    if (s[k] === ')') return { vals, end: k + 1 };
    const r = one(k);
    if (!r) return null;
    vals.push(r.v);
    k = gateFpWs(s, r.end);
    if (s[k] === ',') { k = gateFpWs(s, k + 1); continue; }
    if (s[k] === ')') return { vals, end: k + 1 };
    return null;
  }
}

// A JS path expression at i => {v, end} | null. The forms recognised:
// - a quoted literal (no `${`, no escape);
// - `__dirname`, `__filename`;
// - `path.join`/`path.resolve(…)` when `path` is bound to node's path module;
// - `new URL('lit', import.meta.url)`, optionally inside `fileURLToPath(…)`;
// - `os.tmpdir()`;
// - parentheses.
function gateFpJsPathAt(s, i0, ctx, dl) {
  const d = (dl || 0) + 1;
  if (d > 8) return null;
  const i = gateFpWs(s, i0);
  const rest = s.slice(i, i + 400);
  let m = /^(['"`])([^'"`\\\n$]*)\1/.exec(rest);
  if (m) return { v: gateFpLitVal(m[2]), end: i + m[0].length };
  if ((m = /^__dirname(?![\w$])/.exec(rest))) return { v: { rel: ctx.dir }, end: i + m[0].length };
  if ((m = /^__filename(?![\w$])/.exec(rest))) return { v: { rel: ctx.file }, end: i + m[0].length };
  if (ctx.jsPath && (m = /^path\s*\.\s*(join|resolve)\s*\(/.exec(rest))) {
    const a = gateFpArgsWith(s, i + m[0].length, (k) => gateFpJsPathAt(s, k, ctx, d));
    if (!a || !a.vals.length || a.vals.some((v) => !v || v.mem)) return null;
    let v = a.vals[0].seg !== undefined ? { rel: gateFpPathRel(a.vals[0]) } : a.vals[0];
    if (v.rel === null) return null;
    for (const x of a.vals.slice(1)) {
      if (x.seg !== undefined) v = gateFpPathCat(v, x);
      else if (m[1] === 'resolve') v = x;
      else return null;
      if (!v) return null;
    }
    return { v, end: a.end };
  }
  const url = /^new\s+URL\s*\(\s*(['"`])([^'"`\\\n$]*)\1\s*,\s*import\s*\.\s*meta\s*\.\s*url\s*\)/;
  if ((m = url.exec(rest))) {
    const j = gateFpPathJoin(ctx.dir, m[2]);
    return { v: j === null ? null : { rel: j }, end: i + m[0].length };
  }
  if ((m = /^(?:url\s*\.\s*)?fileURLToPath\s*\(\s*/.exec(rest))) {
    const u = url.exec(s.slice(i + m[0].length, i + m[0].length + 400));
    if (!u) return null;
    const k = gateFpWs(s, i + m[0].length + u[0].length);
    if (s[k] !== ')') return null;
    const j = gateFpPathJoin(ctx.dir, u[2]);
    return { v: j === null ? null : { rel: j }, end: k + 1 };
  }
  if ((m = /^os\s*\.\s*tmpdir\s*\(\s*\)/.exec(rest))) return { v: { tmp: true }, end: i + m[0].length };
  if (s[i] === '(') {
    const r = gateFpJsPathAt(s, i + 1, ctx, d);
    if (!r) return null;
    const k = gateFpWs(s, r.end);
    return s[k] === ')' ? { v: r.v, end: k + 1 } : null;
  }
  return null;
}

// A Python path expression at i => {v, end} | null. The forms recognised:
// - primaries:
//   - a quoted literal (no f-string, no escape);
//   - `__file__`;
//   - `Path(…)`/`pathlib.Path(…)` when pathlib is imported;
//   - `os.path.join`/`dirname`/`abspath`/`realpath`/`normpath(…)` when os is imported;
//   - `str(…)`, `os.fspath(…)`;
//   - the pytest temp fixtures (`tmp_path`, `tmpdir`, `tmp_path_factory.mktemp(…)`) and `tempfile.mkdtemp()` /
//     `tempfile.gettempdir()`;
//   - parentheses.
// - then postfixes: `.parent`, `.parents[N]`, `.resolve()`, `.absolute()`, `.joinpath('lit', …)` and `/ 'lit'`.
// A `/` followed by anything but a literal is not static. So is a literal followed by `.`, `(` or `[`, since the
// attribute binds to the string.
function gateFpPyPathAt(s, i0, ctx, dl) {
  const d = (dl || 0) + 1;
  if (d > 8) return null;
  const i = gateFpWs(s, i0);
  const rest = s.slice(i, i + 400);
  let m;
  let v = null;
  let end = i;
  const strRe = /^[rR]?(['"])([^'"\\\n]*)\1/;
  if ((m = strRe.exec(rest))) { v = gateFpLitVal(m[2]); end = i + m[0].length; } else if ((m = /^__file__(?!\w)/.exec(rest))) {
    v = { rel: ctx.file };
    end = i + m[0].length;
  } else if (ctx.pyPathlib && (m = /^(?:pathlib\s*\.\s*)?(?:Pure(?:Posix)?)?Path\s*\(/.exec(rest))) {
    const a = gateFpArgsWith(s, i + m[0].length, (k) => gateFpPyPathAt(s, k, ctx, d));
    if (!a || a.vals.some((x) => !x || x.mem)) return null;
    v = a.vals.length ? a.vals[0] : { rel: '' };
    for (const x of a.vals.slice(1)) { v = x.seg !== undefined ? gateFpPathCat(v, x) : x; if (!v) return null; }
    end = a.end;
  } else if (ctx.pyOs && (m = /^os\s*\.\s*path\s*\.\s*(join|dirname|abspath|realpath|normpath)\s*\(/.exec(rest))) {
    const a = gateFpArgsWith(s, i + m[0].length, (k) => gateFpPyPathAt(s, k, ctx, d));
    if (!a || !a.vals.length || a.vals.some((x) => !x || x.mem)) return null;
    if (m[1] === 'join') {
      v = a.vals[0];
      for (const x of a.vals.slice(1)) { v = x.seg !== undefined ? gateFpPathCat(v, x) : x; if (!v) return null; }
    } else {
      if (a.vals.length !== 1) return null;
      v = m[1] === 'dirname' ? gateFpPathUp(a.vals[0]) : a.vals[0];
    }
    end = a.end;
  } else if ((m = /^(?:str|os\s*\.\s*fspath)\s*\(/.exec(rest))) {
    const a = gateFpArgsWith(s, i + m[0].length, (k) => gateFpPyPathAt(s, k, ctx, d));
    if (!a || a.vals.length !== 1) return null;
    v = a.vals[0];
    end = a.end;
  } else if ((m = /^(?:tmp_path|tmpdir)(?!\w)/.exec(rest)) && !ctx.pyTmpAssigned) {
    v = { tmp: true };
    end = i + m[0].length;
  } else if ((m = /^(?:tmp_path_factory\s*\.\s*mktemp\s*\(\s*(['"])[^'"\\\n]*\1\s*(?:,\s*numbered\s*=\s*(?:True|False)\s*)?\)|tempfile\s*\.\s*(?:mkdtemp|gettempdir)\s*\(\s*\))/.exec(rest))) {
    v = { tmp: true };
    end = i + m[0].length;
  } else if (s[i] === '(') {
    const r = gateFpPyPathAt(s, i + 1, ctx, d);
    if (!r) return null;
    const k = gateFpWs(s, r.end);
    if (s[k] !== ')') return null;
    v = r.v;
    end = k + 1;
  } else return null;
  for (;;) {
    if (!v) return null;
    const k = gateFpWs(s, end);
    const t = s.slice(k, k + 400);
    if ((m = /^\.\s*parent(?![\w(])/.exec(t))) { v = gateFpPathUp(v); end = k + m[0].length; continue; }
    if ((m = /^\.\s*parents\s*\[\s*(\d)\s*\]/.exec(t))) {
      for (let q = 0; q <= Number(m[1]); q++) v = gateFpPathUp(v);
      end = k + m[0].length;
      continue;
    }
    if ((m = /^\.\s*(?:resolve|absolute)\s*\(\s*\)/.exec(t))) { end = k + m[0].length; continue; }
    if ((m = /^\.\s*joinpath\s*\(/.exec(t))) {
      const a = gateFpArgsWith(s, k + m[0].length, (q) => {
        const sm = strRe.exec(s.slice(gateFpWs(s, q), gateFpWs(s, q) + 400));
        return sm ? { v: gateFpLitVal(sm[2]), end: gateFpWs(s, q) + sm[0].length } : null;
      });
      if (!a) return null;
      for (const x of a.vals) v = gateFpPathCat(v, x);
      end = a.end;
      continue;
    }
    if (t[0] === '/' && t[1] !== '/' && t[1] !== '=') {
      const q = gateFpWs(s, k + 1);
      const sm = strRe.exec(s.slice(q, q + 400));
      if (!sm) return null;
      const after = s[gateFpWs(s, q + sm[0].length)];
      if (after === '.' || after === '(' || after === '[') return null;
      v = gateFpPathCat(v, gateFpLitVal(sm[2]));
      end = q + sm[0].length;
      continue;
    }
    return { v, end };
  }
}

// The tracked files a static read names: the file, or every tracked file under a tracked directory. null: not tracked.
function gateFpReadFiles(v, ctx) {
  const rel = gateFpPathRel(v);
  if (rel === null || rel === '') return null;
  if (gateFpHas(ctx.hashes, rel)) return [rel];
  if (ctx.dirs.has(rel)) {
    const pre = rel + '/';
    return ctx.keys.filter((p) => p.startsWith(pre));
  }
  return null;
}

function gateFpMasker(text) {
  const st = { s: String(text) };
  st.mask = (a, b) => {
    const span = st.s.slice(a, b);
    let rep = span.replace(/[^\n\r\u2028\u2029]/g, ' ');
    if (span.length >= GATE_FP_MASK.length && !/[\n\r\u2028\u2029]/.test(span.slice(0, GATE_FP_MASK.length))) {
      rep = GATE_FP_MASK + rep.slice(GATE_FP_MASK.length);
    }
    st.s = st.s.slice(0, a) + rep + st.s.slice(b);
  };
  st.absent = (name, a, b) => {
    const t = st.s.slice(0, a) + ' '.repeat(b - a) + st.s.slice(b);
    return !new RegExp('(?<![\\w$.])' + name.replace(/\$/g, '\\$') + '(?![\\w$])').test(t);
  };
  return st;
}

// Rule (2) for a Node module (and rule (1) for a JS config's code) => {masked, files, wide: [reason], env}.
// built from fragments: the spine's raw-read lint scans this source
const GATE_FP_JS_READ_FN = new RegExp(String.raw`\b(?:read` + String.raw`FileSync|readFile|readdirSync|readdir|readlinkSync|readlink|existsSync|statSync|lstatSync|accessSync|opendirSync|opendir|open` + String.raw`Sync|create` + String.raw`ReadStream)\s*\(`, 'g');
const GATE_FP_JS_READER_MOD = String.raw`(?:node:)?fs(?:\/promises)?|node:sqlite|better-sqlite3`;
function gateFpJsReads(rel, text, ctx0) {
  const st = gateFpMasker(text);
  const files = [];
  const wide = [];
  const lineOf = (k) => 'L' + (st.s.slice(0, k).split(/\r\n|[\n\r\u2028\u2029]/).length);
  const ctx = { ...ctx0, jsPath: /\bimport\s+(?:\*\s*as\s+)?path\s+from\s*(['"`])(?:node:)?path\1|\b(?:const|let|var)\s+path\s*=\s*require\s*\(\s*(['"`])(?:node:)?path\2\s*\)/.test(text) };
  const fsHead = /require\s*\(\s*(['"`])(?:node:)?fs(?:\/promises)?\1\s*\)\s*$/;
  let m;
  // fs reads with a static first argument
  GATE_FP_JS_READ_FN.lastIndex = 0;
  while ((m = GATE_FP_JS_READ_FN.exec(st.s))) {
    let j = m.index;
    for (;;) {
      let t = j - 1;
      while (t >= 0 && /\s/.test(st.s[t])) t--;
      if (st.s[t] !== '.') break;
      let u = t - 1;
      while (u >= 0 && /\s/.test(st.s[u])) u--;
      let w = u;
      while (w >= 0 && /[\w$]/.test(st.s[w])) w--;
      if (w < u) { j = w + 1; continue; }
      const head = fsHead.exec(st.s.slice(Math.max(0, t - 80), t));
      if (head) j = t - head[0].length;
      break;
    }
    const r = gateFpJsPathAt(st.s, m.index + m[0].length, ctx);
    if (!r || !r.v) continue;
    const nx = st.s[gateFpWs(st.s, r.end)];
    if (nx !== ',' && nx !== ')') continue;
    const fl = r.v.tmp ? [] : gateFpReadFiles(r.v, ctx);
    if (!fl) continue;
    files.push(...fl);
    st.mask(j, r.end);
  }
  // node:sqlite / better-sqlite3 opened on a static path: a tracked file is a member; tmp, memory or untracked is not
  // a dependency
  const db = /\bnew\s+(?:[\w$]+\s*\.\s*)?(?:DatabaseSync|Database)\s*\(/g;
  while ((m = db.exec(st.s))) {
    const r = gateFpJsPathAt(st.s, m.index + m[0].length, ctx);
    if (!r || !r.v) continue;
    const nx = st.s[gateFpWs(st.s, r.end)];
    if (nx !== ',' && nx !== ')') continue;
    if (!r.v.tmp && !r.v.mem) files.push(...(gateFpReadFiles(r.v, ctx) || []));
    st.mask(m.index, r.end);
  }
  // dotenv: the side-effect forms and the bare 'dotenv/config' literal (a setupFiles entry)
  let env = /\bdotenv\b/.test(text);
  const se = /(?:\bimport\s*|\brequire\s*\(\s*)?(['"`])dotenv\/config\1(?:\s*\))?/g;
  while ((m = se.exec(st.s))) st.mask(m.index, m.index + m[0].length);
  const binds = [];
  for (const [re, name] of [
    [/\bimport\s+(?:\*\s*as\s+)?dotenv\s+from\s*(['"`])dotenv\1\s*;?/g, 'dotenv'],
    [/\b(?:const|let|var)\s+dotenv\s*=\s*require\s*\(\s*(['"`])dotenv\1\s*\)\s*;?/g, 'dotenv'],
    [/\bimport\s*\{\s*config\s*\}\s*from\s*(['"`])dotenv\1\s*;?/g, 'config'],
    [/\b(?:const|let|var)\s*\{\s*config\s*\}\s*=\s*require\s*\(\s*(['"`])dotenv\1\s*\)\s*;?/g, 'config'],
  ]) while ((m = re.exec(st.s))) binds.push({ a: m.index, b: m.index + m[0].length, name });
  const calls = [/\brequire\s*\(\s*(['"`])dotenv\1\s*\)\s*\.\s*config\s*\(/g, /(?<![\w$.])dotenv\s*\.\s*config\s*\(/g];
  if (binds.some((x) => x.name === 'config')) calls.push(/(?<![\w$.])config\s*\(/g);
  for (const re of calls) {
    while ((m = re.exec(st.s))) {
      const r = gateFpDotenvJsArgs(st.s, m.index + m[0].length, ctx);
      if (!r) { wide.push('dotenv config, path not static ' + lineOf(m.index)); continue; }
      files.push(...r.files);
      st.mask(m.index, r.end);
    }
  }
  for (const x of binds) if (st.absent(x.name, x.a, x.b)) st.mask(x.a, x.b);
  // an import of dotenv (or a dotenv-* loader; dotenv-expand reads nothing) left after masking is a use this scan cannot
  // follow (`const d = require('dotenv'); d.config({ path: p })`): widen, config code included
  const left = /(?:\bfrom\s*|\brequire\s*\(\s*|\bimport\s*\(?\s*)(['"`])dotenv(?!-expand['"`/])(?:[/-][\w./-]*)?\1/.exec(st.s);
  if (!left) st.s = st.s.replace(/\bdotenv\b/g, 'd0tenv');
  else { env = true; wide.push('dotenv used another way ' + lineOf(left.index)); }
  // a reader-module import whose every binding use was recognised above
  const bindRe = String.raw`([\w$]+\s*,\s*\{[^{}]*\}|[\w$]+\s*,\s*\*\s*as\s+[\w$]+|\{[^{}]*\}|\*\s*as\s+[\w$]+|[\w$]+)`;
  for (const re of [
    new RegExp(String.raw`\bimport\s+${bindRe}\s+from\s*(['"\`])(?:${GATE_FP_JS_READER_MOD})\2\s*;?`, 'g'),
    new RegExp(String.raw`\b(?:const|let|var)\s+(\{[^{}]*\}|[\w$]+)\s*=\s*require\s*\(\s*(['"\`])(?:${GATE_FP_JS_READER_MOD})\2\s*\)\s*;?`, 'g'),
  ]) {
    while ((m = re.exec(st.s))) {
      const locals = [];
      let ok = true;
      for (const part of m[1].split(/,(?![^{]*\})/)) {
        const p = part.trim();
        if (p.startsWith('{')) {
          for (const e of p.replace(/^\{|\}$/g, '').split(',')) {
            const x = e.trim();
            if (!x) continue;
            const em = /^([\w$]+)(?:\s*(?:as|:)\s*([\w$]+))?$/.exec(x);
            if (!em) { ok = false; break; }
            locals.push(em[2] || em[1]);
          }
        } else {
          const em = /^(?:\*\s*as\s+)?([\w$]+)$/.exec(p);
          if (!em) ok = false; else locals.push(em[1]);
        }
      }
      if (ok && locals.every((l) => st.absent(l, m.index, m.index + m[0].length))) st.mask(m.index, m.index + m[0].length);
    }
  }
  return { masked: st.s, files: Array.from(new Set(files)), wide, env };
}

// dotenv `config(…)` arguments: none, or one object of {path: <static tracked file>, override, debug, quiet, encoding}.
function gateFpDotenvJsArgs(s, k0, ctx) {
  let i = gateFpWs(s, k0);
  if (s[i] === ')') return { end: i + 1, files: [] };
  if (s[i] !== '{') return null;
  i++;
  const files = [];
  for (;;) {
    i = gateFpWs(s, i);
    if (s[i] === '}') { i++; break; }
    const km = /^(?:([A-Za-z_$][\w$]*)|(['"])([\w$]+)\2)\s*:/.exec(s.slice(i, i + 80));
    if (!km) return null;
    const key = km[1] || km[3];
    i += km[0].length;
    if (key === 'path') {
      const r = gateFpJsPathAt(s, i, ctx);
      const fl = r && r.v && !r.v.tmp ? gateFpReadFiles(r.v, ctx) : null;
      if (!fl) return null;
      files.push(...fl);
      i = r.end;
    } else if (['override', 'debug', 'quiet', 'encoding'].includes(key)) {
      const lm = /^\s*(?:true|false|null|undefined|-?\d+|'[^'\\\n]*'|"[^"\\\n]*")/.exec(s.slice(i, i + 200));
      if (!lm) return null;
      i += lm[0].length;
    } else return null;
    i = gateFpWs(s, i);
    if (s[i] === ',') { i++; continue; }
    if (s[i] === '}') { i++; break; }
    return null;
  }
  i = gateFpWs(s, i);
  return s[i] === ')' ? { end: i + 1, files } : null;
}

// Rule (2) for a Python module => {masked, files, wide: [reason], env}.
function gateFpPyReads(rel, text, ctx0) {
  const st = gateFpMasker(text);
  const files = [];
  const wide = [];
  const t0 = String(text);
  const lineOf = (k) => 'L' + (st.s.slice(0, k).split('\n').length);
  const ctx = {
    ...ctx0,
    pyOs: /^[ \t]*import[ \t]+(?:[\w.]+(?:[ \t]+as[ \t]+\w+)?[ \t]*,[ \t]*)*os(?:\.path)?(?![\w.])(?![ \t]+as\b)/m.test(t0),
    pyPathlib: /^[ \t]*from[ \t]+pathlib[ \t]+import[ \t]+[^\n#;]*\bPath\b(?![ \t]+as\b)|^[ \t]*import[ \t]+pathlib\b(?![ \t]+as\b)/m.test(t0),
    pyTmpAssigned: /\b(?:tmp_path|tmpdir)\s*(?::[^=\n]*)?=(?!=)|\bglobal\s+[^\n]*\b(?:tmp_path|tmpdir)\b/.test(t0.replace(/\(\s*(?:tmp_path|tmpdir)\s*(?::[^=,)\n]*)?=/g, '(')),
  };
  let m;
  const stat = (k) => { const r = gateFpPyPathAt(st.s, k, ctx); if (!r || !r.v) return null; const nx = st.s[gateFpWs(st.s, r.end)]; return nx === ',' || nx === ')' ? r : null; };
  // 1. a Path expression's own read method: `(Path(__file__).parent / 'd' / 'f').read_text()`, `Path('f').open()`
  const pre = /(?:pathlib\s*\.\s*)?(?:Pure(?:Posix)?)?Path\s*\(/g;
  while ((m = pre.exec(st.s))) {
    const starts = [m.index];
    let b = m.index - 1;
    while (b >= 0 && /\s/.test(st.s[b])) b--;
    if (st.s[b] === '(') {
      let c = b - 1;
      while (c >= 0 && /[ \t]/.test(st.s[c])) c--;
      if (c < 0 || !/[\w)\]]/.test(st.s[c])) starts.unshift(b);
    }
    for (const a of starts) {
      const r = gateFpPyPathAt(st.s, a, ctx);
      if (!r || !r.v) continue;
      const k = gateFpWs(st.s, r.end);
      const rm = /^\.\s*(?:read_text|read_bytes|open|exists|is_file|is_dir|iterdir|stat)(?=\s*\()/.exec(st.s.slice(k, k + 40));
      if (!rm) continue;
      const fl = r.v.tmp ? [] : gateFpReadFiles(r.v, ctx);
      if (!fl) continue;
      files.push(...fl);
      st.mask(a, k + rm[0].length);
      break;
    }
  }
  // 2. the builtin open(), the os.path predicates and os.listdir/scandir on a static path
  for (const re of [/(?<![\w.])open\s*\(/g, /\bos\s*\.\s*path\s*\.\s*(?:exists|lexists|isfile|isdir|islink|getsize|getmtime)\s*\(/g, /\bos\s*\.\s*(?:listdir|scandir)\s*\(/g]) {
    if (re.source.startsWith('\\bos') && !ctx.pyOs) continue;
    while ((m = re.exec(st.s))) {
      const r = stat(m.index + m[0].length);
      if (!r) continue;
      const fl = r.v.tmp ? [] : gateFpReadFiles(r.v, ctx);
      if (!fl) continue;
      files.push(...fl);
      st.mask(m.index, r.end);
    }
  }
  // 3. dbm/shelve/sqlite3 on a static path: a tracked file is a member; a temp, memory or untracked path is no dependency
  for (const re of [/\b(?:dbm(?:\s*\.\s*\w+)?|shelve)\s*\.\s*open\s*\(/g, /\bsqlite3\s*\.\s*connect\s*\(/g]) {
    while ((m = re.exec(st.s))) {
      const r = stat(m.index + m[0].length);
      if (!r) continue;
      if (!r.v.tmp && !r.v.mem) files.push(...(gateFpReadFiles(r.v, ctx) || []));
      st.mask(m.index, r.end);
    }
  }
  // 4. a loader fed by a handle of a recognised open (`with open(P) as fh: json.load(fh)`) or by a recognised read
  const handles = new Set([GATE_FP_MASK]);
  const hw = new RegExp(String.raw`\bwith\s+${GATE_FP_MASK}[^:\n]*?\bas\s+([A-Za-z_]\w*)`, 'g');
  while ((m = hw.exec(st.s))) handles.add(m[1]);
  const cons = /\b(?:json\s*\.\s*load|yaml\s*\.\s*(?:safe_|full_|unsafe_)?load(?:_all)?|pickle\s*\.\s*load|tomllib\s*\.\s*load|toml\s*\.\s*load|csv\s*\.\s*(?:reader|DictReader))\s*\(\s*([A-Za-z_]\w*)(\s*\([^()\n]*\))?\s*(?=[,)])/g;
  while ((m = cons.exec(st.s))) if (handles.has(m[1]) && (!m[2] || m[1] === GATE_FP_MASK)) st.mask(m.index, m.index + m[0].length);
  // 5. dotenv: load_dotenv / dotenv_values / find_dotenv with no path, or with a static tracked one
  let env = /\bdotenv\b/.test(t0);
  for (const re of [/(?<![\w.])(?:dotenv\s*\.\s*)?(?:load_dotenv|dotenv_values)\s*\(/g, /(?<![\w.])(?:dotenv\s*\.\s*)?find_dotenv\s*\(/g]) {
    while ((m = re.exec(st.s))) {
      const r = gateFpDotenvPyArgs(st.s, m.index + m[0].length, ctx);
      if (!r) { wide.push('dotenv load, path not static ' + lineOf(m.index)); continue; }
      files.push(...r.files);
      st.mask(m.index, r.end);
    }
  }
  // 6. a reader import whose every bound name was recognised above (`from pathlib import Path`, `import sqlite3`)
  const fromRe = /^[ \t]*from[ \t]+([\w.]+)[ \t]+import[ \t]+(\([^)]*\)|[^\n#;]+)/gm;
  while ((m = fromRe.exec(st.s))) {
    const names = m[2].replace(/[()]/g, ' ').split(',').map((x) => x.trim()).filter(Boolean);
    const reader = names.some((x) => gateFpPyPrefix(m[1] + '.' + x.split(/\s+as\s+/)[0], GATE_FP_PY_BIND)) || gateFpPyPrefix(m[1], ['dotenv']);
    if (!reader) continue;
    const locals = names.map((x) => (x.split(/\s+as\s+/)[1] || x.split(/\s+as\s+/)[0]).trim());
    if (locals.every((l) => /^\w+$/.test(l) && st.absent(l, m.index, m.index + m[0].length))) st.mask(m.index, m.index + m[0].length);
  }
  const impRe = /^[ \t]*import[ \t]+([^\n#;]+)/gm;
  while ((m = impRe.exec(st.s))) {
    const parts = m[1].split(',').map((x) => x.trim());
    if (!parts.some((x) => gateFpPyPrefix(x.split(/\s+as\s+/)[0], GATE_FP_PY_BIND))) continue;
    const locals = parts.map((x) => { const q = x.split(/\s+as\s+/); return (q[1] || q[0].split('.')[0]).trim(); });
    if (locals.every((l) => /^\w+$/.test(l) && st.absent(l, m.index, m.index + m[0].length))) st.mask(m.index, m.index + m[0].length);
  }
  if (!/^[ \t]*(?:from|import)[ \t]+dotenv\b/m.test(st.s)) st.s = st.s.replace(/\bdotenv\b/g, 'd0tenv');
  return { masked: st.s, files: Array.from(new Set(files)), wide, env };
}

// python-dotenv arguments: none; keywords override/verbose/interpolate/encoding/usecwd/raise_error_if_not_found with a
// literal; a path (first positional or dotenv_path=) that is a static tracked file or `find_dotenv()`; a find_dotenv
// filename literal that starts with `.env`.
function gateFpDotenvPyArgs(s, k0, ctx) {
  const files = [];
  let i = gateFpWs(s, k0);
  let pos = 0;
  const lit = /^\s*(?:True|False|None|-?\d+|[rRbB]?'[^'\\\n]*'|[rRbB]?"[^"\\\n]*")/;
  for (;;) {
    i = gateFpWs(s, i);
    if (s[i] === ')') return { end: i + 1, files };
    const t = s.slice(i, i + 200);
    const kw = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(t);
    if (kw && kw[1] !== 'dotenv_path' && kw[1] !== 'filename') {
      if (!['override', 'verbose', 'interpolate', 'encoding', 'usecwd', 'raise_error_if_not_found'].includes(kw[1])) return null;
      const lm = lit.exec(s.slice(i + kw[0].length, i + kw[0].length + 200));
      if (!lm) return null;
      i += kw[0].length + lm[0].length;
    } else {
      if (!kw && pos++ > 0) return null;
      const at = kw ? i + kw[0].length : i;
      const fm = /^\s*(?:dotenv\s*\.\s*)?find_dotenv\s*\(\s*\)/.exec(s.slice(at, at + 200)) || /^\s*[rR]?(['"])\.env[\w.-]*\1/.exec(s.slice(at, at + 200));
      if (fm) i = at + fm[0].length;
      else {
        const r = gateFpPyPathAt(s, at, ctx);
        const fl = r && r.v && !r.v.tmp ? gateFpReadFiles(r.v, ctx) : null;
        if (!fl) return null;
        files.push(...fl);
        i = r.end;
      }
    }
    i = gateFpWs(s, i);
    if (s[i] === ',') { i++; continue; }
    if (s[i] === ')') return { end: i + 1, files };
    return null;
  }
}

// `L<n>: <line>` of the first match of any of `res` in text (for wideBy, so the cause is nameable).
function gateFpHitLine(text, res) {
  let best = -1;
  for (const re of res) {
    const m = new RegExp(re.source, re.flags.replace('g', '')).exec(text);
    if (m && (best < 0 || m.index < best)) best = m.index;
  }
  if (best < 0) return '';
  const before = text.slice(0, best);
  const ln = before.split(/\r\n|[\n\r\u2028\u2029]/).length;
  const start = Math.max(before.lastIndexOf('\n'), before.lastIndexOf('\r')) + 1;
  const endM = /[\n\r\u2028\u2029]/.exec(text.slice(best));
  const line = text.slice(start, endM ? best + endM.index : text.length).trim().slice(0, 140);
  return ` L${ln}: ${line}`;
}

// gateFpCore(repo, runner, table, {reuseCore, gateDigest, env}) => {lines, text, digest, wideAll, wideBy, unresolved}
// A33 residual (R3-C): the `-p NAME` plugin names in pytest option strings (addopts values, PYTEST_ADDOPTS, argv).
// Quotes, brackets and commas (a toml array) are dropped; `-p no:NAME` disables a plugin and is skipped.
function gateFpPytestPlugins(texts) {
  const out = [];
  for (const t of texts || []) {
    const toks = String(t).replace(/["'[\],]/g, ' ').split(/\s+/).filter(Boolean);
    for (let i = 0; i < toks.length; i++) {
      let name = null;
      if (toks[i] === '-p' && i + 1 < toks.length) name = toks[++i];
      else if (/^-p[^-\s]/.test(toks[i])) name = toks[i].slice(2);
      if (name && !name.startsWith('no:') && GATE_FP_PY_NAME.test(name) && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

function gateFpCore(repo, runner, table, opts) {
  const o = opts || {};
  const desc = GATE_FP_RUNNERS[runner] || { configs: [] };
  const runtime = desc.runtime || 'node';
  const ts = gateFpTsPaths(repo);
  const all = Object.keys(table.hashes);
  const members = new Map();
  const unresolved = [];
  const wideBy = [];
  let wideAll = false;
  // A31 (R2-A): every reason the leg goes WIDE is kept (first 64), so a measurement or --why can name the member.
  const markWide = (rel, why) => {
    wideAll = true;
    if (wideBy.length < 64) wideBy.push([rel, why]);
  };
  const addMember = (rel) => {
    if (members.has(rel)) return false;
    const h = gateFpHashPath(repo, rel, table);
    members.set(h.path, h.sha);
    return true;
  };
  // A31: CORE modules are judged on their text (`.mts`/`.cts` too, which the table's wide bits do not cover)
  const nodeLike = (rel) => [...GATE_FP_NODE_EXT, '.mts', '.cts'].includes(path.posix.extname(rel).toLowerCase());
  const reNode = new RegExp(GATE_FP_WIDE_NODE);
  const scanNode = (rel, text) => (reNode.test(text) ? '§4.6' : gateFpCoreDynamic(rel.replace(/\.[mc]ts$/, '.ts'), text) ? 'dynamic' : null);
  const configs = all.filter((p) => !p.includes('/') && desc.configs.some((re) => re.test(p))).sort();
  const queue = [];
  // A32: static reads make members, dotenv makes the `.env*` files of these directories (and their ancestors) members
  const dirs = gateFpTrackedDirs(table.hashes);
  const keys = Object.keys(table.hashes);
  const dirOf = (rel) => { const d = path.posix.dirname(rel); return d === '.' ? '' : d; };
  const ctxOf = (rel) => ({ hashes: table.hashes, dirs, keys, file: rel, dir: dirOf(rel) });
  const envDirs = new Set();
  const reCfg = new RegExp(GATE_FP_CFG_WIDE_NODE);
  const nodeWhy = (text) => gateFpHitLine(text, [reNode, ...GATE_FP_CORE_DYN_NODE]);
  const addopts = [];
  // A33 residual (R3-D, R3-E2): vite loads the `.env*` files of its envDir (the root by default) on every vitest run
  // (`import.meta.env`, `loadEnv`), so the root ones are CORE for a vitest leg
  if (runner === 'vitest') envDirs.add('');
  for (const cfg of configs) {
    addMember(cfg);
    let text = '';
    let bytes = null;
    try { bytes = readRegularFile(path.join(repo, cfg), 16 * 1024 * 1024); text = bytes.toString('utf8'); } catch { continue; }
    // A32 (1): a runner config is judged on its code. Comments are blanked, so they name no member and never widen.
    // null (a file the ruling does not name, or a scan that is unsure) keeps the raw text and the A31 rule.
    const code = gateFpCfgCode(cfg, text);
    const body = code === null ? text : code;
    // A33 residual (R3-C): pytest `addopts` values, read for `-p NAME` plugins below
    if (runtime === 'python') for (const m of body.matchAll(/^[ \t]*addopts[ \t]*=[ \t]*([^\n]*(?:\n[ \t]+[^\n]*)*)/gm)) addopts.push(m[1]);
    // A33 residual (R3-E1): a JSON jest config (jest.config.json, or package.json's `jest` key) that names dotenv
    // (`setupFiles: ["dotenv/config"]`) loads the `.env*` files as a JS config does (A32 (1))
    if (runner === 'jest' && cfg.endsWith('.json')) {
      let jt = cfg === 'package.json' ? '' : body;
      if (cfg === 'package.json') { try { const pj = JSON.parse(body); jt = pj && pj.jest !== undefined ? JSON.stringify(pj.jest) : ''; } catch { jt = body; } }
      if (/\bdotenv\b/.test(jt)) envDirs.add(dirOf(cfg));
    }
    // A31 (R2-A): the config is evaluated in the runner too; a read or a loading form in it can change any test.
    if (nodeLike(cfg) && runtime === 'node') {
      const r = gateFpJsReads(cfg, body, ctxOf(cfg));
      for (const f of r.files) addMember(f);
      if (r.env) envDirs.add(dirOf(cfg));
      for (const w of r.wide) markWide(cfg, 'config ' + w);
      if (code !== null) {
        // the code of a runner config: a loading form, or a read API / spawn / reader import left after the static reads
        // were recognised (§4.6 without the bare words `git ` and `dotenv`)
        if (reCfg.test(r.masked)) markWide(cfg, 'config §4.6' + gateFpHitLine(r.masked, [reCfg]));
        else if (gateFpCoreDynamic(cfg.replace(/\.[mc]ts$/, '.ts'), r.masked)) markWide(cfg, 'config dynamic' + gateFpHitLine(r.masked, GATE_FP_CORE_DYN_NODE));
      } else {
        const why = scanNode(cfg, r.masked);
        if (why) markWide(cfg, 'config ' + why + nodeWhy(r.masked));
      }
    }
    if (runner === 'vitest' && /forceRerunTriggers/.test(body)) {
      const fm = /forceRerunTriggers\s*:\s*\[([^\]]*)\]/.exec(body);
      const body = fm ? fm[1].trim() : null;
      if (body === null || !/^(\s*(['"])[^'"\n]*\2\s*,?)*\s*$/.test(body)) markWide(cfg, 'forceRerunTriggers');
      else for (const lit of gateFpLiterals(body)) {
        let re = null;
        try { re = gateGlobRe(lit.replace(/^\*\*\//, '**/')); } catch { markWide(cfg, 'forceRerunTriggers'); continue; }
        for (const p of all) if (gateGlobMatch(p, lit, re)) addMember(p);
      }
    }
    for (const lit0 of gateFpLiterals(body)) {
      let lit = lit0;
      if (lit.startsWith('<rootDir>')) lit = '.' + lit.slice('<rootDir>'.length);
      if (/[*?$^|()[\]{}]/.test(lit)) continue;
      if (!(lit.startsWith('./') || lit.startsWith('../'))) {
        // CP-01 F-1: a bare literal that names a repo file (vitest `setupFiles: ['test/setup.ts']`) is CORE too.
        // Only a hit counts; a bare string that resolves to nothing (a package name, a pattern) never widens.
        if (lit.startsWith('/') || !lit.length) continue;
        const rel = path.posix.normalize(path.posix.join(path.posix.dirname(cfg), lit));
        const hit = rel.startsWith('..') ? null : gateFpResolveFile(repo, rel);
        if (hit && Object.prototype.hasOwnProperty.call(table.hashes, hit)) { if (addMember(hit)) queue.push(hit); }
        continue;
      }
      const r = gateFpResolveSpec(repo, path.posix.dirname(cfg), lit, ts);
      if (r.rel) { if (addMember(r.rel)) queue.push(r.rel); continue; }
      const ext = path.posix.extname(lit).toLowerCase();
      if (GATE_FP_RESOLVE_EXT.includes(ext) || ext === '.py') unresolved.push([cfg, lit0]);
    }
  }
  // A33 residual (R3-C): `-p NAME` in addopts, PYTEST_ADDOPTS or the runner argv loads NAME before any test. A repo
  // module it names is walked as CORE; `-p no:NAME` and a name that resolves to no repo module (an installed plugin)
  // are skipped (an unclaimed repo file is in every NARROW key anyway, A33).
  if (runtime === 'python') {
    const env = o.env || {};
    if (typeof env.PYTEST_ADDOPTS === 'string') addopts.push(env.PYTEST_ADDOPTS);
    addopts.push((o.argv || []).map(String).join(' '));
    for (const name of gateFpPytestPlugins(addopts)) {
      const r = gateFpPyResolve(repo, [''].concat(gateFpIsDir(path.join(repo, 'src')) ? ['src'] : []), { level: 0, name, names: [] }, '');
      for (const f of r.files) if (addMember(f)) queue.push(f);
    }
  }
  // CONTRACT 2.3 members found by name. A31 (R2-A): conftest.py (pytest) and __mocks__ modules (node runners) join the
  // walk, so the modules they import are CORE too and their reads widen the leg.
  for (const p of all) {
    const base = p.split('/').pop();
    if (/^tsconfig.*\.json$/.test(base)) { addMember(p); continue; }
    if (base === 'conftest.py') { addMember(p); if (runtime === 'python') queue.push(p); continue; }
    if (p.split('/').slice(0, -1).includes('__mocks__')) { addMember(p); if (runtime === 'node') queue.push(p); }
  }
  // the closure of every queued CORE module (Node: static specifiers; Python: imports, pytest_plugins, importorskip)
  const pyRoots = [''].concat(gateFpIsDir(path.join(repo, 'src')) ? ['src'] : []);
  const pyWhy = (text, why) => (why.startsWith('import ')
    ? gateFpHitLine(text, [new RegExp('^[ \\t]*(?:from[ \\t]+' + why.slice(7).split('.')[0] + '\\b|import[ \\t][^\\n]*\\b' + why.slice(7).split('.')[0] + '\\b)', 'm')])
    : gateFpHitLine(text, why === '§4.6' ? [new RegExp(GATE_FP_WIDE_PY)] : why === 'alias' ? [GATE_FP_PY_ALIAS_OBJ] : [GATE_FP_CORE_DYN_PY]));
  const seen = new Set();
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const isNode = nodeLike(rel);
    const isPy = path.posix.extname(rel).toLowerCase() === '.py';
    if (!isNode && !isPy) continue;
    if (rel.startsWith('node_modules/') || rel.includes('/node_modules/')) continue;
    let bytes = null;
    try { bytes = readRegularFile(path.join(repo, rel), 16 * 1024 * 1024); } catch { continue; }
    const text = bytes.toString('utf8');
    const own = (runtime === 'python') === isPy;
    // A32 (2): a read whose path resolves statically to a tracked file or directory is a member, and is masked out of
    // the text the A31 scans judge; anything left still widens the leg (comments count, A17).
    let masked = text;
    if (own) {
      const r = isNode ? gateFpJsReads(rel, text, ctxOf(rel)) : gateFpPyReads(rel, text, ctxOf(rel));
      for (const f of r.files) addMember(f);
      if (r.env) envDirs.add(dirOf(rel));
      for (const w of r.wide) markWide(rel, w);
      masked = r.masked;
      const why = isNode ? scanNode(rel, masked) : gateFpCorePyHit(masked);
      if (why) markWide(rel, why + (isNode ? nodeWhy(masked) : pyWhy(masked, why)));
    }
    const specs = new Set();
    if (isNode) {
      for (const spec of gateFpSpecifiers(text)) {
        specs.add(spec);
        const r = gateFpResolveSpec(repo, path.posix.dirname(rel), spec, ts);
        if (r.pkg) continue;
        if (r.unresolved) { unresolved.push([rel, spec]); continue; }
        if (r.rel.startsWith('node_modules/') || r.rel.includes('/node_modules/')) continue;
        if (addMember(r.rel)) queue.push(r.rel);
      }
      // every other relative literal (`jest.requireActual('./h')`, `vi.importActual('./h')`, a backtick require,
      // `require.resolve('./h')`, `import('./h', opts)`) is followed like a specifier when it resolves to a module
      for (const lit of gateFpLiterals(text)) {
        // A33 residual (R3-E3): a base config spread or re-exported by the runner config names its setup modules as
        // `<rootDir>/…`; jest's rootDir is the root config's directory (the repository root here), so resolve it there
        if (lit.startsWith('<rootDir>/') && !specs.has(lit)) {
          specs.add(lit);
          const rr = path.posix.normalize(lit.slice('<rootDir>/'.length));
          const hit = rr.startsWith('..') || /[*?$^|()[\]{}]/.test(rr) ? null : gateFpResolveFile(repo, rr);
          if (hit && Object.prototype.hasOwnProperty.call(table.hashes, hit) && addMember(hit)) queue.push(hit);
          continue;
        }
        if (specs.has(lit) || !(lit.startsWith('./') || lit.startsWith('../'))) continue;
        specs.add(lit);
        const r = gateFpResolveSpec(repo, path.posix.dirname(rel), lit, ts);
        if (r.rel && !r.rel.startsWith('node_modules/') && !r.rel.includes('/node_modules/') && addMember(r.rel)) queue.push(r.rel);
      }
    } else {
      const pi = gateFpPyImports(text);
      for (const imp of pi.imports) {
        if (!imp.level && !imp.name) continue;
        const r = gateFpPyResolve(repo, pyRoots, imp, path.posix.dirname(rel));
        if (r.unresolved) unresolved.push([rel, '.'.repeat(imp.level) + imp.name]);
        for (const f of r.files) if (addMember(f)) queue.push(f);
      }
    }
    // A31 (R2-C): a literal naming a tracked file is a CORE member; one naming a tracked directory widens the leg.
    if (!own) continue;
    const lp = gateFpLiteralPaths(rel, masked, table.hashes, dirs, specs);
    for (const f of lp.files) if (addMember(f)) queue.push(f);
    for (const d of lp.dirs) markWide(rel, 'literal ' + d);
  }
  // gates.reuse.core globs: the hash table plus a direct walk under each literal prefix (reaches ignored files)
  for (const g of o.reuseCore || []) {
    let re;
    try { re = gateGlobRe(g); } catch { markWide(String(g), 'reuse.core glob'); continue; }
    for (const p of all) if (gateGlobMatch(p, g, re)) addMember(p);
    const segs = String(g).replace(/^\.?\//, '').split('/');
    const literalDir = [];
    for (let i = 0; i < segs.length - 1; i++) { if (/[*?[{]/.test(segs[i])) break; literalDir.push(segs[i]); }
    const start = path.join(repo, ...literalDir);
    const walk = (dir, depth) => {
      if (depth > 32) return;
      let ents = [];
      try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (e.name === 'node_modules' || e.name === '.git') continue;
        const abs = path.join(dir, e.name);
        const rel = path.relative(repo, abs).split(path.sep).join('/');
        if (e.isDirectory()) walk(abs, depth + 1);
        else if (gateGlobMatch(rel, g, re)) addMember(rel);
      }
    };
    if (literalDir.length) walk(start, 0);
  }
  // A32: dotenv (in config code or a runtime module) => the tracked `.env*` files at the root and in each such module's
  // directory and its ancestors (python-dotenv searches upward). Declared env files are not in the table (G-6).
  if (envDirs.size) {
    // A33 residual (R3-B): `dotenv/config` reads DOTENV_CONFIG_PATH when it is set; a tracked file there is a member
    const dcp = o.env && typeof o.env.DOTENV_CONFIG_PATH === 'string' ? o.env.DOTENV_CONFIG_PATH : '';
    if (dcp && !path.isAbsolute(dcp)) {
      const rr = path.posix.normalize(dcp.split(path.sep).join('/'));
      if (!rr.startsWith('..') && Object.prototype.hasOwnProperty.call(table.hashes, rr)) addMember(rr);
    }
    const want = new Set(['']);
    for (const d0 of envDirs) for (let d = d0; d; d = dirOf(d)) want.add(d);
    for (const p of keys) if (p.split('/').pop().startsWith('.env') && want.has(dirOf(p))) addMember(p);
  }
  if (unresolved.length) markWide(unresolved[0][0], 'unresolved ' + unresolved[0][1]);
  const lines = [];
  for (const [p, s] of members) lines.push(['c', p, s]);
  for (const [from, lit] of unresolved) lines.push(['c-unresolved', from, lit]);
  if (o.gateDigest) lines.push(['c-gate', o.gateDigest]);
  const okLines = lines.filter((l) => gateFpEncodable(l));
  if (okLines.length !== lines.length) markWide('-', 'unencodable');
  const text = 'rtg-core/1\n' + gateFpSortLines(okLines.map(gateFpLineText)).map((t) => t + '\n').join('');
  return { lines: okLines, text, digest: sha256Bytes(text), wideAll, wideBy, unresolved };
}

// == installed, env, platform (D20) ==
const GATE_FP_PY_PROBE = [
  'import hashlib, os, site, sys, sysconfig',
  'from importlib import metadata',
  'out = set()',
  'for d in metadata.distributions():',
  '    n = d.metadata.get("Name")',
  '    v = d.version',
  '    if n and v and "\\t" not in n + v and "\\n" not in n + v:',
  '        out.add("py\\t%s==%s" % (n, v))',
  'dirs = set()',
  'for k in ("purelib", "platlib"):',
  '    p = sysconfig.get_paths().get(k)',
  '    if p: dirs.add(p)',
  'try:',
  '    dirs.update(site.getsitepackages())',
  'except Exception:',
  '    pass',
  'for d in sorted(dirs):',
  '    try:',
  '        names = sorted(os.listdir(d))',
  '    except OSError:',
  '        continue',
  '    for f in names:',
  '        if f.endswith(".pth"):',
  '            with open(os.path.join(d, f), "rb") as fh:',
  '                out.add("pth\\t%s\\t%s" % (f, hashlib.sha256(fh.read()).hexdigest()))',
  'sys.stdout.write("\\n".join(sorted(out)) + "\\n")',
].join('\n');

function gateFpPython(repo, opts) {
  const o = opts || {};
  if (o.python) return o.python;
  const argv0 = o.argv && o.argv[0] ? String(o.argv[0]) : '';
  if (/(^|\/)python[0-9.]*$/.test(argv0)) return argv0;
  const venv = path.join(repo, '.venv', 'bin', 'python');
  if (gateFpIsFile(venv)) return venv;
  return 'python3';
}

function gateFpPyProbe(python, env) {
  const r = cp.spawnSync(python, ['-I', '-c', GATE_FP_PY_PROBE], { env: env || process.env, encoding: 'utf8', timeout: 120000, maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0) return null;
  const lines = r.stdout.split('\n').filter(Boolean).map((l) => l.split('\t'));
  if (!lines.every((l) => (l[0] === 'py' && l.length === 2 && /^[^\t]+==[^\t]+$/.test(l[1])) || (l[0] === 'pth' && l.length === 3))) return null;
  return lines;
}

// gateFpInstalled(repo, runner, {env, python, argv}) => {lines, text, digest} | {unknown: true, reason: 'installed-unknown'}
function gateFpInstalled(repo, runner, opts) {
  const o = opts || {};
  const lines = [];
  const rootFiles = (() => { try { return fs.readdirSync(repo); } catch { return []; } })();
  for (const name of rootFiles.slice().sort()) {
    if (GATE_FP_LOCKS.includes(name) || /^requirements.*\.txt$/.test(name)) {
      const h = gateFpHashDisk(path.join(repo, name), name);
      if (!h.notFile) lines.push(['lock', name, h.sha]);
    }
  }
  const nmDirs = ['node_modules'];
  try {
    for (const p of fs.readdirSync(path.join(repo, 'packages')).sort()) {
      if (fs.existsSync(path.join(repo, 'packages', p, 'node_modules'))) nmDirs.push('packages/' + p + '/node_modules');
    }
  } catch { /* no packages/ */ }
  for (const d of nmDirs) {
    const rel = d + '/.package-lock.json';
    lines.push(['node-installed', rel, gateFpHashDisk(path.join(repo, rel), rel).sha]);
  }
  const nm = path.join(repo, 'node_modules');
  const linkLine = (relName) => {
    const rr = gateFpRealRel(repo, 'node_modules/' + relName);
    lines.push(['link', 'node_modules/' + relName, rr.rel]);
  };
  let top = [];
  try { top = fs.readdirSync(nm, { withFileTypes: true }); } catch { top = []; }
  for (const e of top.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.isSymbolicLink()) { linkLine(e.name); continue; }
    if (e.isDirectory() && e.name.startsWith('@')) {
      let sub = [];
      try { sub = fs.readdirSync(path.join(nm, e.name), { withFileTypes: true }); } catch { sub = []; }
      for (const s of sub.sort((a, b) => (a.name < b.name ? -1 : 1))) if (s.isSymbolicLink()) linkLine(e.name + '/' + s.name);
    }
  }
  if (runner === 'pytest') {
    const py = gateFpPyProbe(gateFpPython(repo, o), o.env);
    if (!py) return { unknown: true, reason: 'installed-unknown', lines: null, text: null, digest: null };
    for (const l of py) lines.push(l);
  }
  const okLines = lines.filter((l) => gateFpEncodable(l));
  if (okLines.length !== lines.length) return { unknown: true, reason: 'installed-unknown', lines: null, text: null, digest: null };
  const text = 'rtg-installed/1\n' + gateFpSortLines(okLines.map(gateFpLineText)).map((t) => t + '\n').join('');
  return { lines: okLines, text, digest: sha256Bytes(text) };
}

function gateFpHmac(salt, bytes) {
  return crypto.createHmac('sha256', salt).update(bytes).digest('hex');
}

// gateFpEnv({repo, names, files, env, salt}) => {lines, text, digest, unhashable}
function gateFpEnv(input) {
  const { repo, salt } = input;
  const env = input.env || {};
  const lines = [];
  let unhashable = false;
  for (const name of input.names || []) {
    const n = String(name);
    if (!GATE_FP_ENV_NAME.test(n)) { lines.push(['env', gateFpEncodable([n]) ? n : sha256Bytes(n).slice(0, 16), '*']); unhashable = true; continue; }
    const v = env[n];
    lines.push(['env', n, v === undefined ? '-' : gateFpHmac(salt, Buffer.from(String(v), 'utf8'))]);
  }
  for (const f of input.files || []) {
    const rel = String(f);
    if (!gateFpEncodable([rel]) || path.isAbsolute(rel) || rel.split('/').includes('..')) { lines.push(['env', 'file:' + sha256Bytes(rel).slice(0, 16), '*']); unhashable = true; continue; }
    let tok;
    try {
      tok = gateFpHmac(salt, readRegularFile(path.join(repo, rel), 16 * 1024 * 1024));
    } catch (e) {
      tok = e && e.code === 'ENOENT' ? '-' : '*';
    }
    if (tok === '*') unhashable = true;
    lines.push(['env', 'file:' + rel, tok]);
  }
  const text = gateFpSortLines(lines.map(gateFpLineText)).map((t) => t + '\n').join('');
  return { lines, text, digest: sha256Bytes(text), unhashable };
}

// {NAME: value} for every declared name that is set and every KEY=VALUE of every declared env file (D8 redaction set).
function gateFpRedactValues(input) {
  const out = {};
  const env = input.env || {};
  for (const n of input.names || []) if (typeof env[n] === 'string') out[n] = env[n];
  for (const f of input.files || []) {
    let text = '';
    try { text = readRegularFile(path.join(input.repo, String(f)), 16 * 1024 * 1024).toString('utf8'); } catch { continue; }
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (v) out[m[1]] = v;
    }
  }
  return out;
}

const GATE_FP_NODE_PROBE = "const os=require('os');process.stdout.write(JSON.stringify(['node',process.version,String(process.versions.icu||'-'),os.platform(),os.release(),os.arch(),String(os.cpus().length)]))";
const GATE_FP_PY_PLATFORM = 'import json, os, platform, sys; sys.stdout.write(json.dumps(["python", platform.python_version(), "-", sys.platform, platform.release(), platform.machine(), str(os.cpu_count() or 0)]))';

// gateFpPlatform({runtime: 'node'|'python', bin, env}) => ['platform', 7 fields] or null (probe failed)
function gateFpPlatform(input) {
  const o = input || {};
  const runtime = o.runtime || 'node';
  const bin = o.bin || (runtime === 'node' ? 'node' : 'python3');
  const args = runtime === 'node' ? ['-e', GATE_FP_NODE_PROBE] : ['-I', '-c', GATE_FP_PY_PLATFORM];
  const r = cp.spawnSync(bin, args, { env: o.env || process.env, encoding: 'utf8', timeout: 60000 });
  if (r.error || r.status !== 0) return null;
  let f;
  try { f = JSON.parse(r.stdout); } catch { return null; }
  if (!Array.isArray(f) || f.length !== 7 || !f.every((x) => typeof x === 'string' && x.length && !/[\t\n\r]/.test(x))) return null;
  return ['platform', ...f];
}

// == gate component (D21) ==
function gateFpBundleSection(text, name) {
  const marker = '// ---- ' + name + ' ----\n';
  const i = text.indexOf(marker);
  if (i < 0) return null;
  const j = text.indexOf('\n// ---- ', i + marker.length);
  return text.slice(i, j < 0 ? text.length : j);
}

function gateFpFilesUnder(dir) {
  const out = [];
  const go = (d, rel) => {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) go(path.join(d, e.name), r); else out.push(r);
    }
  };
  go(dir, '');
  return out.sort();
}

// gateFpGateDigest(runner, {bundle, adaptersDir}) => {digest, text}
function gateFpGateDigest(runner, opts) {
  const o = opts || {};
  const self = fileURLToPath(import.meta.url);
  const bundled = typeof EMBEDDED_SCHEMAS !== 'undefined';
  const bundle = o.bundle || (bundled ? self : null);
  const lines = [];
  const adaptersRoot = o.adaptersDir || (bundle ? path.join(path.dirname(bundle), '..', 'gates', 'adapters') : path.join(path.dirname(self), '..', '..', 'gates', 'adapters'));
  const adir = path.join(adaptersRoot, runner);
  for (const rel of gateFpFilesUnder(adir)) {
    let bytes;
    try { bytes = readRegularFile(path.join(adir, rel), BULK_READ_CAP); } catch { bytes = Buffer.from('-'); }
    lines.push('adapter:' + rel + '\t' + sha256Bytes(bytes));
  }
  if (bundle) {
    const text = readRegularFile(bundle, BULK_READ_CAP).toString('utf8');
    const a = gateFpBundleSection(text, 'gate-results.mjs');
    const b = gateFpBundleSection(text, 'gate-fingerprint.mjs');
    if (a === null || b === null) lines.push('bundle\t' + sha256Bytes(text));
    else { lines.push('section:gate-results.mjs\t' + sha256Bytes(a)); lines.push('section:gate-fingerprint.mjs\t' + sha256Bytes(b)); }
    const m = /^const EMBEDDED_SCHEMAS = (.*);$/m.exec(text);
    let schema = null;
    try { schema = m ? JSON.parse(m[1])['gate-result.1.schema.json'] : null; } catch { schema = null; }
    lines.push('schema:gate-result.1.schema.json\t' + sha256Bytes(schema ? canonicalJson(schema) : '-'));
  } else {
    const dir = path.dirname(self);
    for (const n of ['gate-results.mjs', 'gate-fingerprint.mjs']) {
      lines.push('source:' + n + '\t' + sha256Bytes(readRegularFile(path.join(dir, n), BULK_READ_CAP)));
    }
    lines.push('schema:gate-result.1.schema.json\t' + sha256Bytes(canonicalJson(loadSchemaFile('gate-result.1.schema.json'))));
  }
  const text = 'rtg-gate/1\n' + gateFpSortLines(lines).map((l) => l + '\n').join('');
  return { digest: sha256Bytes(text), text };
}

// == class (D22) ==
function gateClassify(input) {
  const o = input || {};
  if (o.wideAll || (o.unresolved || 0) > 0) return 'WIDE';
  for (const m of o.members || []) if (o.wideHits && o.wideHits.has(m)) return 'WIDE';
  return 'NARROW';
}

// == spine components for one runner (D16-D23) ==
// gateFpSpine({repo, runner, store, env, reuse: {core, env, env_files, always_run, never_reuse}, python, nodeBin,
//   bundle, adaptersDir, argv, inert, log}) => spine (pass to gateKeyFor). spine.reason is set when a component is unknown.
function gateFpSpine(opts) {
  try {
    return gateFpSpineBuild(opts);
  } catch (e) {
    // a resolver or probe crash is an unknown component: every key is null and every file runs (G-1, CONTRACT §6)
    return { reason: 'fingerprint-error', error: (e && (e.outcome || e.code || e.message)) || 'error', lines: [], runner: opts && opts.runner };
  }
}

function gateFpSpineBuild(opts) {
  const o = opts || {};
  const repo = fs.realpathSync(o.repo);
  const env = o.env || process.env;
  const runner = o.runner;
  const reuse = o.reuse || {};
  const desc = GATE_FP_RUNNERS[runner] || { runtime: 'node' };
  const log = gateFpLog(o);
  const table = gateFpHashTable(repo, o.store || null, { env, log, exclude: (reuse.env_files || []).map(String) });
  const gate = gateFpGateDigest(runner, { bundle: o.bundle, adaptersDir: o.adaptersDir });
  const core = gateFpCore(repo, runner, table, { reuseCore: reuse.core || [], gateDigest: gate.digest, env, argv: o.argv || [] });
  const installed = gateFpInstalled(repo, runner, { env, python: o.python, argv: o.argv });
  const salt = o.store ? gateStoreSalt(o.store, { log }) : crypto.randomBytes(32);
  // A34 (I1): declared env files plus every git-ignored `.env*` file, keyed by HMAC only
  const envFiles = [...new Set([...(reuse.env_files || []).map(String), ...gateFpIgnoredEnvFiles(repo, env)])];
  const envc = gateFpEnv({ repo, names: reuse.env || [], files: envFiles, env, salt });
  const platform = gateFpPlatform({ runtime: desc.runtime, bin: desc.runtime === 'node' ? o.nodeBin : gateFpPython(repo, o), env });
  const wideHits = new Set();
  for (const [p, w] of Object.entries(table.wide)) if (w && (w[0] || w[1])) wideHits.add(p);
  let reason = null;
  if (table.submoduleUnknown && table.submoduleUnknown.length) reason = 'submodule-unknown';
  else if (installed.unknown) reason = 'installed-unknown';
  else if (!platform) reason = 'platform-unknown';
  else if (envc.unhashable) reason = 'env-unhashable';
  const lines = [['gate', gate.digest], ['core', core.digest], ...envc.lines];
  if (!installed.unknown) lines.push(['installed', installed.digest]);
  if (platform) lines.push(platform);
  const spine = {
    repo, runner, reason, table, wideHits, wideAll: core.wideAll, tree: gateFpTree(table, { inert: o.inert || [], log }), lines,
    gate, core, installed, env: envc, platform, never: gateNeverCompile([...(reuse.always_run || []), ...(reuse.never_reuse || [])], { log }),
    envFileTokens: new Map(envc.lines.filter((l) => l[1].startsWith('file:')).map((l) => [l[1].slice(5), l[2]])),
    neverGlobs: [...(reuse.always_run || []), ...(reuse.never_reuse || [])], envNames: reuse.env || [], envFiles,
    // A33: the CORE members are claimed; gates.inert paths are left out of the unclaimed digest (owner assertion)
    coreMembers: core.lines.filter((l) => l[0] === 'c').map((l) => l[1]), inert: Array.isArray(o.inert) ? o.inert.map(String) : [],
  };
  return spine;
}

// The facts one keys.json entry contributes to its key: the dep lines (the file itself first), the members and the class.
// => {depLines, members, cls} or {reason} (no key). Shared by gateKeyFor and the A33 claim pass so both class a file alike.
// A dep found in the run's hash table resolves the same way for every file that names it: looked up once per table. A leg
// lists millions of (file, dep) pairs, and two realpath calls on each put decide past its timeout.
const gateFpPathMemo = new WeakMap();
function gateFpDepOf(spine, rel) {
  let memo = gateFpPathMemo.get(spine.table);
  if (!memo) gateFpPathMemo.set(spine.table, (memo = new Map()));
  const hit = memo.get(rel);
  if (hit) return hit;
  const h = gateFpHashPath(spine.repo, rel, spine.table);
  if (spine.table.hashes && Object.prototype.hasOwnProperty.call(spine.table.hashes, h.path)) memo.set(rel, h);
  return h;
}

function gateFpKeyFacts(spine, e) {
  const file = String(e.file || '');
  if (!file || !gateFpEncodable([file])) return { reason: 'path-unencodable' };
  const depLines = new Map();
  const members = [];
  let wideMember = false;
  for (const d of [file, ...(e.deps || [])]) {
    if (Array.isArray(d)) {
      depLines.set(String(d[0]), ['dep', String(d[0]), String(d[1])]);
      members.push(String(d[0]));
      continue;
    }
    const h = gateFpDepOf(spine, String(d));
    if (spine.envFileTokens && spine.envFileTokens.has(h.path)) {
      // a declared env file in a closure is keyed by its HMAC token, never by a plain SHA-256 of its bytes (G-6)
      const tok = spine.envFileTokens.get(h.path);
      if (tok === '*') return { reason: 'env-unhashable' };
      depLines.set(h.path, ['dep', h.path, tok]);
      members.push(h.path);
      continue;
    }
    depLines.set(h.path, ['dep', h.path, h.sha]);
    members.push(h.path);
    if (h.wide && (h.wide[0] || h.wide[1])) wideMember = true;
  }
  const cls = wideMember || e.wide ? 'WIDE' : gateClassify({ members, unresolved: e.unresolved || 0, wideHits: spine.wideHits, wideAll: spine.wideAll });
  return { depLines, members, cls };
}

// == A33 the unclaimed-files digest (CONTRACT §11 A33) ==
// The dep path of the unclaimed line. It ends with `/`, which no file path does, so it never collides with a member.
const GATE_FP_UNCLAIMED_DEP = '@unclaimed/';

// gates.inert globs. A pattern that does not parse, or one that matches every path (or every path with an extension,
// such as `*.*`), is ignored with a printed line:
// an inert declaration only ever narrows on purpose (the opposite direction from the NEVER set, where a bad glob widens).
function gateFpInertCompile(globs, opts) {
  const log = gateFpLog(opts);
  const list = [];
  const ignored = [];
  const probes = ['zq9probe.zq9', 'zq9probe/zq9probe.zq9', '.zq9probe/zq9/zq9probe.zq9'];
  for (const g0 of Array.isArray(globs) ? globs : []) {
    const g = String(g0);
    let re = null;
    try { re = gateGlobRe(g); } catch { ignored.push([g, 'invalid']); continue; }
    if (probes.every((p) => gateGlobMatch(p, g, re))) { ignored.push([g, 'matches every path']); continue; }
    list.push({ pattern: g, re });
  }
  for (const [g, why] of ignored) log('[gate-fingerprint] gates.inert pattern ignored (' + why + '): ' + g);
  return {
    patterns: list.map((x) => x.pattern),
    ignored,
    match(file) {
      for (const x of list) if (gateGlobMatch(file, x.pattern, x.re)) return x.pattern;
      return null;
    },
  };
}


// gateFpUnclaimed(spine, entries) => {digest, unclaimed, claimed, inert, total, ignored}
// A34 (supersedes A33's claim set): there is no claim set. The digest is the whole-tree digest (gateFpTreeDigest) over
// the run's hash table, so it no longer depends on any closure, learned or not, and a filtered run and a full run carry
// the same digest. `entries` is accepted for the callers' shape and not read. `claimed` is always 0.
function gateFpUnclaimed(spine, entries, opts) {
  void entries;
  const t = gateFpTreeDigest((spine && spine.table) || { hashes: {} }, { ...(opts || {}), inert: (spine && spine.inert) || [] });
  return { digest: t.digest, unclaimed: t.kept, claimed: 0, inert: t.inert, total: t.total, ignored: t.ignored };
}

// gateKeyFor(spine, {file, runner: {name, version, argv}, deps: [path | [path, sha]], unresolved, wide, unclaimed})
//   => {key, components, manifest, lines, reason}
// A33: a NARROW key carries the dep line `@unclaimed/ {digest}` (gateFpUnclaimed). An entry without a digest gets the
// tree digest there instead, so a caller that forgets the claim pass loses reuse, never safety.
function gateKeyFor(spine, entry) {
  if (!spine || spine.reason) return { key: null, reason: (spine && spine.reason) || 'no-spine', components: null };
  const e = entry || {};
  const file = String(e.file || '');
  if (!file || !gateFpEncodable([file])) return { key: null, reason: 'path-unencodable', components: null };
  const r = e.runner || {};
  const runnerLine = gateFpRunnerLine(r.name || spine.runner, r.version || '-', r.argv || []);
  const f = gateFpKeyFacts(spine, e);
  if (f.reason) return { key: null, reason: f.reason, components: null };
  const cls = f.cls;
  const depLines = f.depLines;
  if (cls === 'NARROW') {
    const u = /^[0-9a-f]{64}$/.test(String(e.unclaimed || '')) ? String(e.unclaimed) : /^[0-9a-f]{64}$/.test(String(spine.tree || '')) ? spine.tree : null;
    if (!u) return { key: null, reason: 'unclaimed-unknown', components: null };
    depLines.set(GATE_FP_UNCLAIMED_DEP, ['dep', GATE_FP_UNCLAIMED_DEP, u]); // UNCLAIMED-LINE
  }
  const adapterLines = [runnerLine, ['class', cls], ...(cls === 'WIDE' ? [['tree', spine.tree]] : []), ...depLines.values()];
  const spineLines = spine.lines.filter((l) => l[0] !== 'core');
  spineLines.push(['core', spine.core.digest]); // CORE-LINE
  const a = gateKeyAssemble(spineLines, adapterLines);
  if (!a.key) return { key: null, reason: a.reason, components: null };
  const all = [...spineLines, ...adapterLines];
  return { key: a.key, components: gateFpComponents(all), manifest: a.manifest, lines: a.lines, class: cls, reason: null };
}

// == components files, run manifest, --why (D17, D24) ==
function gateFpComponentsWrite(store, spine) {
  if (!store || !store.dir || !spine) return [];
  const out = [];
  for (const text of [spine.gate && spine.gate.text, spine.core && spine.core.text, spine.installed && spine.installed.text, spine.env && spine.env.text]) {
    if (typeof text !== 'string') continue;
    const sha = sha256Bytes(text);
    writeFileOnce(path.join(store.dir, 'components', sha + '.txt'), Buffer.from(text, 'utf8'), 0o644);
    out.push(sha);
  }
  return out;
}

function gateFpComponentText(store, digest) {
  if (!store || !store.dir || !/^[0-9a-f]{64}$/.test(String(digest || ''))) return null;
  try { return readRegularFile(path.join(store.dir, 'components', digest + '.txt'), 16 * 1024 * 1024).toString('utf8'); } catch { return null; }
}

function gateFpLineMap(text, tag) {
  const m = new Map();
  for (const l of String(text || '').split('\n')) {
    const f = l.split('\t');
    if (f[0] === tag && f.length >= 3) m.set(f[1], f.slice(2).join('\t'));
  }
  return m;
}

// gateWhy(prev, now, {store, nowText: {core, env}}) => lines like "invalidated: core (c jest.config.js changed)".
// Env lines name the variable, never a value or an HMAC. A class change subsumes the deps and tree lines it implies.
function gateWhy(prev, now, opts) {
  const o = opts || {};
  const p = prev || {};
  const n = now || {};
  const order = ['gate', 'runner', 'core', 'installed', 'env', 'platform', 'class', 'tree', 'deps'];
  const val = (x, k) => (x[k] === undefined ? null : x[k]);
  const differs = (k) => val(p, k) !== val(n, k);
  const out = [];
  for (const k of order) {
    if (!differs(k)) continue;
    if ((k === 'deps' || k === 'tree') && differs('class')) continue;
    if (k === 'core') {
      const a = gateFpComponentText(o.store, p.core);
      const b = (o.nowText && o.nowText.core) || gateFpComponentText(o.store, n.core);
      if (a && b) {
        const ma = gateFpLineMap(a, 'c');
        const mb = gateFpLineMap(b, 'c');
        const det = [];
        for (const [path0, s] of mb) { if (!ma.has(path0)) det.push('c ' + path0 + ' added'); else if (ma.get(path0) !== s) det.push('c ' + path0 + ' changed'); }
        for (const path0 of ma.keys()) if (!mb.has(path0)) det.push('c ' + path0 + ' removed');
        if (gateFpLineMap(a, 'c-unresolved').size !== gateFpLineMap(b, 'c-unresolved').size) det.push('unresolved CORE references changed');
        if (!det.length && a !== b) det.push('gate code changed');
        out.push('invalidated: core' + (det.length ? ' (' + det.sort().join(', ') + ')' : ''));
      } else out.push('invalidated: core');
      continue;
    }
    if (k === 'env') {
      const a = gateFpComponentText(o.store, p.env);
      const b = (o.nowText && o.nowText.env) || gateFpComponentText(o.store, n.env);
      if (a !== null && b !== null) {
        const ma = gateFpLineMap(a, 'env');
        const mb = gateFpLineMap(b, 'env');
        const names = new Set();
        for (const [nm, t] of mb) if (ma.get(nm) !== t) names.add(nm);
        for (const nm of ma.keys()) if (!mb.has(nm)) names.add(nm);
        out.push('invalidated: env' + (names.size ? ' (' + Array.from(names).sort().join(', ') + ')' : ''));
      } else out.push('invalidated: env');
      continue;
    }
    if (k === 'class') { out.push('invalidated: class (' + (val(p, 'class') || '-') + ' to ' + (val(n, 'class') || '-') + ')'); continue; }
    out.push('invalidated: ' + k);
  }
  return out;
}

function gateFpRunDir(runId) {
  return path.join(os.tmpdir(), 'do-it-gate-' + runId);
}

// The rtg-manifest/1 object for adapters (names, paths, digests and HMACs only; no value, G-6).
function gateFpManifestBuild(spine, run) {
  const r = run || {};
  const wideHits = Array.from(spine.wideHits || []).sort();
  return {
    schema: 'rtg-manifest/1',
    run_id: r.run_id,
    scope: r.scope || 'push',
    leg: r.leg || 'unit',
    clean: !!r.clean,
    runner: spine.runner,
    lines: gateFpSortLines(spine.lines.map(gateFpLineText)),
    argv_sha: sha256Bytes(Buffer.from((r.argv || []).join('\0'), 'utf8')),
    components: { gate: spine.gate.digest, core: spine.core.digest, installed: spine.installed.digest || null, env: spine.env.digest, platform: spine.platform ? sha256Bytes(gateFpLineText(spine.platform)) : null },
    hashes: spine.table.hashes,
    wide_patterns: { node: GATE_FP_WIDE_NODE, python: GATE_FP_WIDE_PY },
    wide_hits: wideHits,
    wide_all: !!spine.wideAll,
    tree: spine.tree,
    dirty: spine.table.dirty,
    never: spine.neverGlobs || [],
    env_names: spine.envNames || [],
    env_files: spine.envFiles || [],
    platform_expect: spine.platform ? spine.platform.slice(1) : null,
    store_dir: r.store_dir || null,
    reason: spine.reason || null,
  };
}

function gateFpManifestWrite(runDir, manifest) {
  const errors = validateSchema(loadSchemaFile('gate-manifest.1.schema.json'), manifest);
  if (errors.length) throw fail('GATE_MANIFEST_INVALID', 1, { errors: errors.map((e) => e.pointer + ' ' + e.message) });
  const file = path.join(runDir, 'manifest.json');
  atomicWriteJson(file, manifest, { cap: BULK_READ_CAP });
  return file;
}

// ---- gate-queue.mjs ----
// Per-machine gate admission and run (CONTRACT §2.5, §3, §4.3–§4.5, §8 M3; PRD-4 D1–D20). Q1: admission half;
// Q2: own process group, descendant tracking and cleanup by PID, signal forwarding, nested admission, --status.
// Files under {HOME}/.do-it/queue/: .lock/ (owner.json), seq, tickets/, holders/, corrupt/.
// Every top-level name starts with gateQueue (bundle unique-name rule, G-15).
//
// Concurrency model:
// - The lock is a directory renamed into place already holding owner.json, so `.lock/` never exists without an
//   owner; it is held only for synchronous read-modify-write (seq + ticket write, admission rename).
// - Liveness (pid + start time) is judged OUTSIDE the lock: "dead" and "start time differs" are permanent for a
//   given file, so a reclaim decided early stays right; removal is one unlink (exactly one remover wins and prints).
// - Release is one unlink of the caller's own holder file: it only lowers held memory, so it needs no lock.

const gateQueuePollMs = 2000;
const gateQueueReprintMs = 60000;
// Effective defaults come from the settings layer's one helper constant (A8); read at call time because the bundle
// may order this module before settings.mjs.
function gateQueueDefaults() {
  return { ...GATES_QUEUE_DEFAULTS, swap_used_max_mb: null };
}
const gateQueueEntryCap = 64 * 1024;
const gateQueueNameRe = /^(\d{10})-(\d+)\.json$/;

function gateQueueRoot(ctx) {
  return path.join(ctx.userHome, '.do-it', 'queue');
}

function gateQueueName(seq, pid) {
  return String(seq).padStart(10, '0') + '-' + pid + '.json';
}

function gateQueueErrWriter(ctx) {
  if (ctx && typeof ctx.stderrWrite === 'function') return (line) => ctx.stderrWrite(line + '\n');
  return (line) => process.stderr.write(line + '\n');
}

// == settings (Q1-07, PRD-4 D14): global layer only, never the workspace file ==

function gateQueueSettings(ctx) {
  const file = settingsPaths(ctx).global;
  let doc = null;
  try { doc = readJsonRegular(file, gateQueueEntryCap * 16); } catch (e) {
    throw fail('QUEUE_SETTINGS_INVALID', 1, { file, message: 'global settings unreadable: ' + (e.code || 'error') });
  }
  const q = doc && doc.gates && doc.gates.queue;
  const out = gateQueueDefaults();
  if (q == null) return out;
  if (typeof q !== 'object' || Array.isArray(q)) throw fail('QUEUE_SETTINGS_INVALID', 1, { file, key: 'gates.queue', message: 'gates.queue must be an object' });
  const bad = (key, rule, v) => fail('QUEUE_SETTINGS_INVALID', 1, { file, key: 'gates.queue.' + key, message: 'gates.queue.' + key + ' must be ' + rule + ' (got ' + JSON.stringify(v) + ')' });
  if (q.budget_pct != null) {
    if (!Number.isInteger(q.budget_pct) || q.budget_pct < 1 || q.budget_pct > 90) throw bad('budget_pct', 'an integer 1-90', q.budget_pct);
    out.budget_pct = q.budget_pct;
  }
  if (q.timeout_s != null) {
    if (!Number.isInteger(q.timeout_s) || q.timeout_s < 1) throw bad('timeout_s', 'an integer >= 1', q.timeout_s);
    out.timeout_s = q.timeout_s;
  }
  if (q.swap_used_max_mb != null) {
    if (!Number.isInteger(q.swap_used_max_mb) || q.swap_used_max_mb < 1) throw bad('swap_used_max_mb', 'an integer >= 1 or null', q.swap_used_max_mb);
    out.swap_used_max_mb = q.swap_used_max_mb;
  }
  return out;
}

function gateQueueBudgetMb(budgetPct, totalMb) {
  return Math.floor((budgetPct / 100) * totalMb);
}

// == entries ==

function gateQueueReadEntry(file, name) {
  let v;
  try { v = readJsonRegular(file, gateQueueEntryCap); } catch (e) {
    if (e.code === 'ENOENT') return { gone: true };
    return { corrupt: true };
  }
  if (v === null) return { gone: true };
  const m = gateQueueNameRe.exec(name);
  if (!v || typeof v !== 'object' || !Number.isInteger(v.seq) || !Number.isInteger(v.pid) || !m || Number(m[1]) !== v.seq || Number(m[2]) !== v.pid) return { corrupt: true };
  if (v.peak_mb != null && !(Number.isInteger(v.peak_mb) && v.peak_mb >= 1)) return { corrupt: true };
  return { entry: v };
}

function gateQueueListNames(dir) {
  try { return fs.readdirSync(dir).filter((n) => gateQueueNameRe.test(n)).sort(); } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

function gateQueueQuarantine(root, kind, name, err) {
  const from = path.join(root, kind, name);
  const dir = path.join(root, 'corrupt');
  fs.mkdirSync(dir, { recursive: true });
  let to = path.join(dir, name);
  if (fs.existsSync(to)) to = path.join(dir, name + '.' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'));
  try { fs.renameSync(from, to); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  err('[gate-queue] corrupt ' + (kind === 'holders' ? 'holder' : 'ticket') + ' file ' + name + ' quarantined');
}

// Read both directories, quarantine damaged entries, reclaim dead ones (never kills anything).
// mine = the caller's own file name (never judged, never reclaimed).
function gateQueueScan(root, err, mine) {
  const raw = { tickets: [], holders: [] };
  for (const kind of ['tickets', 'holders']) {
    for (const name of gateQueueListNames(path.join(root, kind))) {
      const r = gateQueueReadEntry(path.join(root, kind, name), name);
      if (r.gone) continue;
      if (r.corrupt) { gateQueueQuarantine(root, kind, name, err); continue; }
      raw[kind].push({ ...r.entry, kind, name, file: path.join(root, kind, name) });
    }
  }
  const others = [...raw.tickets, ...raw.holders].filter((e) => !(mine && e.name === mine));
  const starts = gateProcStartMany(others.filter((e) => e.pid_start).map((e) => e.pid));
  const out = { tickets: [], holders: [] };
  for (const kind of ['tickets', 'holders']) {
    for (const e of raw[kind]) {
      if (mine && e.name === mine) { out[kind].push(e); continue; }
      const state = gateProcState(e.pid, e.pid_start, starts);
      if (state === 'dead' || state === 'start time differs') {
        try {
          fs.unlinkSync(e.file);
          err('[gate-queue] reclaimed seq=' + e.seq + ' pid ' + e.pid + ' (' + state + ')');
          if (kind === 'holders' && Number.isInteger(e.pgid) && e.pgid > 1) gateQueueReportOrphans(e.pgid, err);
        } catch (x) { if (x.code !== 'ENOENT') throw x; }
        continue;
      }
      out[kind].push(e);
    }
    out[kind].sort((a, b) => a.seq - b.seq);
  }
  return out;
}

function gateQueuePeakOf(e, budgetMb) {
  return e.peak_mb == null ? budgetMb : e.peak_mb;
}

function gateQueueWho(e) {
  return (e.label || '?') + ' (' + path.basename(e.cwd || '?') + ', pid ' + e.pid + ')';
}

// == lock (PRD-4 D2) ==

function gateQueueLockOwnerState(root, err) {
  const lockDir = path.join(root, '.lock');
  let st;
  try { st = fs.statSync(lockDir); } catch { return null; }
  let owner;
  try { owner = readJsonRegular(path.join(lockDir, 'owner.json'), gateQueueEntryCap); } catch { owner = undefined; }
  const age = Date.now() - st.mtimeMs;
  let dead;
  if (!owner || !Number.isInteger(owner.pid)) dead = age > 10000;
  else {
    // a fresh lock is judged on kill 0 alone; a lock held over 30 s also has its start time checked (PID reuse)
    const s = gateProcState(owner.pid, age > 30000 ? owner.pid_start : null);
    dead = s === 'dead' || s === 'start time differs';
  }
  return { dead, owner, key: JSON.stringify(owner === undefined ? null : owner) };
}

function gateQueueLockSteal(root, seen, err) {
  const mutex = path.join(root, '.lock.steal');
  try { fs.mkdirSync(mutex); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    try { if (Date.now() - fs.statSync(mutex).mtimeMs > 10000) fs.rmdirSync(mutex); } catch { /* raced */ }
    return;
  }
  try {
    const again = gateQueueLockOwnerState(root, err);
    if (!again || !again.dead || again.key !== seen.key) return;
    const stale = path.join(root, '.lock.stale-' + process.pid + '-' + crypto.randomBytes(4).toString('hex'));
    try { fs.renameSync(path.join(root, '.lock'), stale); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    fs.rmSync(stale, { recursive: true, force: true });
    err('[gate-queue] stale queue lock (owner ' + (seen.owner && Number.isInteger(seen.owner.pid) ? seen.owner.pid : 'unknown') + ' dead) reclaimed');
  } finally {
    try { fs.rmdirSync(mutex); } catch { /* gone */ }
  }
}

async function gateQueueLock(root, run) {
  fs.mkdirSync(root, { recursive: true });
  const me = { pid: process.pid, pid_start: run.selfStart, at: new Date().toISOString(), nonce: crypto.randomBytes(8).toString('hex') };
  const tmpDir = path.join(root, '.lock.tmp-' + process.pid + '-' + me.nonce);
  atomicWriteJson(path.join(tmpDir, 'owner.json'), me);
  try {
    for (let i = 0; ; i++) {
      try {
        fs.renameSync(tmpDir, path.join(root, '.lock'));
        return me;
      } catch (e) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      }
      const seen = gateQueueLockOwnerState(root, run.err);
      if (seen && seen.dead) gateQueueLockSteal(root, seen, run.err);
      if (run.aborted) return null;
      await run.sleep(5 + Math.floor(Math.random() * 25), true);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function gateQueueUnlock(root, me) {
  if (!me) return;
  const lockDir = path.join(root, '.lock');
  let owner = null;
  try { owner = readJsonRegular(path.join(lockDir, 'owner.json'), gateQueueEntryCap); } catch { owner = null; }
  if (!owner || owner.pid !== me.pid || owner.nonce !== me.nonce) return;
  // rename first: `.lock` is freed in one step and a contender never sees a half-removed lock
  const gone = path.join(root, '.lock.rel-' + process.pid + '-' + me.nonce);
  try { fs.renameSync(lockDir, gone); } catch { return; }
  fs.rmSync(gone, { recursive: true, force: true });
}

async function gateQueueWithLock(root, run, fn) {
  const me = await gateQueueLock(root, run);
  if (!me) return { aborted: true };
  try { return { value: fn() }; } finally { gateQueueUnlock(root, me); }
}

// == seq (monotonic; recomputed from the highest seq on disk when unreadable) ==

function gateQueueDiskMaxSeq(root) {
  let max = 0;
  for (const kind of ['tickets', 'holders', 'corrupt']) {
    let names = [];
    try { names = fs.readdirSync(path.join(root, kind)); } catch { names = []; }
    for (const n of names) { const m = /^(\d{10})-/.exec(n); if (m) max = Math.max(max, Number(m[1])); }
  }
  return max;
}

// Lock scratch dirs left by a process killed mid-acquire or mid-release (.lock.tmp-, .lock.stale-, .lock.rel-
// with a dead pid). Runs under the lock; a live pid's dir is in use and kept.
function gateQueueSweepLockScratch(root) {
  let names = [];
  try { names = fs.readdirSync(root); } catch { return; }
  for (const n of names) {
    const m = /^\.lock\.(?:tmp|stale|rel)-(\d+)-/.exec(n);
    if (!m) continue;
    if (gateProcState(Number(m[1]), null) === 'dead') fs.rmSync(path.join(root, n), { recursive: true, force: true });
  }
}

function gateQueueNextSeq(root) {
  gateQueueSweepLockScratch(root);
  const file = path.join(root, 'seq');
  let cur = null;
  try { cur = readJsonRegular(file, 4096); } catch { cur = null; }
  const base = Math.max(Number.isInteger(cur) && cur >= 0 ? cur : 0, gateQueueDiskMaxSeq(root));
  const next = base + 1;
  atomicWriteJson(file, next);
  return next;
}

// == waiting runtime: abortable sleep and signal handling ==

const gateQueueSignalNo = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 };

function gateQueueRuntime(ctx) {
  const run = {
    err: gateQueueErrWriter(ctx),
    aborted: null,
    wake: null,
    selfStart: gateProcStart(process.pid),
    handlers: [],
    // resolves true when a signal aborted the sleep. lockSpin sleeps are not woken early (tiny).
    sleep(ms, lockSpin) {
      if (run.aborted && !lockSpin) return Promise.resolve(true);
      return new Promise((resolve) => {
        const t = setTimeout(() => { run.wake = null; resolve(!!run.aborted); }, Math.max(0, ms));
        if (!lockSpin) run.wake = () => { clearTimeout(t); run.wake = null; resolve(true); };
      });
    },
    onSignal: null,
    trap() {
      for (const sig of Object.keys(gateQueueSignalNo)) {
        const h = () => {
          if (run.onSignal) { run.onSignal(sig); return; }
          if (!run.aborted) run.aborted = sig;
          if (run.wake) run.wake();
        };
        process.on(sig, h);
        run.handlers.push([sig, h]);
      }
    },
    untrap() {
      for (const [sig, h] of run.handlers) process.removeListener(sig, h);
      run.handlers = [];
    },
  };
  return run;
}

// == admission (Q1-05, Q1-06; PRD-4 D11–D13) ==

function gateQueueDefaultLabel(ctx, argv) {
  const repo = ctx.git && ctx.git.top ? ctx.git.top : ctx.cwd;
  const first = argv && argv.length ? path.basename(String(argv[0])) : 'gate';
  return path.basename(repo) + ':' + first;
}

function gateQueueIntOpt(v, flag) {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : (/^\d+$/.test(String(v)) ? Number(v) : NaN);
  if (!Number.isInteger(n) || n < 1) throw fail('USAGE', 1, { message: flag + ' must be an integer >= 1 (got ' + JSON.stringify(v) + ')' });
  return n;
}

// Prints, once per invocation, CONTRACT §6's budget-only line, or one `signal unavailable: {name}` per
// missing signal (PRD-4 D6).
function gateQueueSignalReporter(err) {
  const warned = new Set();
  let budgetOnlySaid = false;
  return (sig) => {
    if (gateSignalsBudgetOnly(sig)) {
      if (!budgetOnlySaid) err('[gate-queue] memory signals unavailable: budget-only admission');
      budgetOnlySaid = true;
      return;
    }
    for (const n of sig.unavailable || []) {
      if (!warned.has(n)) { warned.add(n); err('[gate-queue] signal unavailable: ' + n); }
    }
  };
}

// Blocks (asynchronously) until ADMITTED, WAIT_TIMEOUT, REJECTED or a signal. One process, one ticket,
// a 2 s poll; non-head waiters read no memory signals (PRD-4 D15).
async function gateQueueAdmitCore(ctx, opts, run) {
  const root = gateQueueRoot(ctx);
  const err = run.err;
  const settings = gateQueueSettings(ctx);
  const peak = opts.peakMb == null ? null : gateQueueIntOpt(opts.peakMb, '--peak-mb');
  const timeoutS = opts.timeoutS == null ? settings.timeout_s : gateQueueIntOpt(opts.timeoutS, '--timeout-s');
  const label = opts.label || gateQueueDefaultLabel(ctx, opts.argv);
  const sigOpts = { env: ctx.env, platform: opts.platform, linuxRoot: opts.linuxRoot, sleep: (ms) => run.sleep(ms) };
  const sigState = {};
  const say = gateQueueSignalReporter(err);
  const sig0 = gateSignalsRead(sigOpts, sigState);
  say(sig0);
  const budget = gateQueueBudgetMb(settings.budget_pct, sig0.total_mb);
  if (peak != null && peak > budget) {
    err('[REJECTED] gate-queue: peak ' + peak + ' MB above budget ' + budget + ' MB · not started');
    return { outcome: 'GATE_QUEUE_REJECTED', exit: 1, peak_mb: peak, budget_mb: budget };
  }
  if (peak == null) err('[gate-queue] peak undeclared: exclusive');
  const t0 = Date.now();
  const deadline = t0 + timeoutS * 1000;
  const entry = {
    seq: null, pid: process.pid, pid_start: run.selfStart, pgid: null, cwd: ctx.cwd,
    repo: ctx.git && ctx.git.top ? ctx.git.top : null, label, peak_mb: peak,
    enqueued_at: new Date(t0).toISOString(), admitted_at: null, reason: null, checked_at: null,
  };
  const ticketFile = () => path.join(root, 'tickets', gateQueueName(entry.seq, entry.pid));
  const enq = await gateQueueWithLock(root, run, () => {
    entry.seq = gateQueueNextSeq(root);
    atomicWriteJson(ticketFile(), entry);
    return entry.seq;
  });
  if (enq.aborted) return gateQueueInterrupted(run, null);
  const mine = gateQueueName(entry.seq, entry.pid);
  const removeTicket = () => { try { fs.unlinkSync(ticketFile()); } catch (e) { if (e.code !== 'ENOENT') throw e; } };
  {
    const v = gateQueueScan(root, err, mine);
    const n = v.holders.length + v.tickets.length;
    const p = v.holders.length + v.tickets.findIndex((e) => e.name === mine) + 1;
    err('[gate-queue] enqueued seq=' + entry.seq + ' position ' + p + '/' + n + ' peak=' + (peak == null ? 'exclusive' : peak + ' MB') + ' label=' + label);
  }
  let lastLine = null;
  let lastAt = 0;
  let lastWaitFor = 'turn';
  let lastPos = '1/1';
  for (;;) {
    if (run.aborted) { removeTicket(); return gateQueueInterrupted(run, entry.seq); }
    const v = gateQueueScan(root, err, mine);
    if (!v.tickets.some((e) => e.name === mine)) {
      // quarantined or removed under us: re-write it with the same seq (keeps the FIFO place)
      atomicWriteJson(ticketFile(), entry);
      err('[gate-queue] ticket file missing: re-written seq=' + entry.seq);
      v.tickets.push({ ...entry, name: mine });
      v.tickets.sort((a, b) => a.seq - b.seq);
    }
    const idx = v.tickets.findIndex((e) => e.name === mine);
    const n = v.holders.length + v.tickets.length;
    const pos = (v.holders.length + idx + 1) + '/' + n;
    const held = v.holders.reduce((s, e) => s + gateQueuePeakOf(e, budget), 0);
    let reason;
    let waitFor;
    let ahead = 'none';
    if (idx > 0) {
      reason = 'turn';
      waitFor = 'turn';
      ahead = gateQueueWho(v.tickets[idx - 1]);
    } else {
      const q = { peakMb: peak, budgetMb: budget, swapUsedMaxMb: settings.swap_used_max_mb };
      const sig = await gateQueueHeadSignals(sigOpts, sigState, say, { ...q, heldMb: held }, deadline);
      if (run.aborted) continue;
      let dec = gateSignalsDecide(sig, { ...q, heldMb: held });
      if (dec.admit && sig.swapout_mb_per_s == null && sig.swapout_pending_ms > 0) {
        // the 5 s swap-out window is not complete yet (deadline too close to wait it out): not admitted on a guess
        dec = { admit: false, reason: 'swap-out to stop (measuring)', wait_for: 'swap-out to stop' };
      }
      if (dec.admit) {
        const res = await gateQueueWithLock(root, run, () => gateQueueTryAdmit(root, entry, mine, budget, q, sig));
        if (res.aborted) continue;
        if (res.value.admitted) {
          const w = Math.round((Date.now() - t0) / 1000);
          err('[gate-queue] admitted seq=' + entry.seq + ' after ' + w + ' s · peak ' + (peak == null ? 'exclusive' : peak + ' MB') +
            ' · held ' + res.value.held + '/' + budget + ' MB · signals ' + sig.source);
          return { outcome: 'GATE_QUEUE_ADMITTED', exit: 0, seq: entry.seq, name: mine, root, peak_mb: peak, budget_mb: budget, held_mb: res.value.held, label, waited_s: w, entry: res.value.entry };
        }
        dec = res.value.dec;
      }
      reason = dec.reason;
      waitFor = dec.wait_for;
      const blockers = v.holders.slice().sort((a, b) => gateQueuePeakOf(b, budget) - gateQueuePeakOf(a, budget));
      if (blockers.length) ahead = gateQueueWho(blockers[0]);
    }
    lastWaitFor = waitFor;
    lastPos = pos;
    const line = '[gate-queue] position ' + pos + ' · waiting for ' + reason + ' · ahead: ' + ahead;
    const now = Date.now();
    if (line !== lastLine || now - lastAt >= gateQueueReprintMs) {
      err(line);
      if (line !== lastLine) {
        entry.reason = reason;
        entry.checked_at = new Date(now).toISOString();
        atomicWriteJson(ticketFile(), entry);
      }
      lastLine = line;
      lastAt = now;
    }
    if (Date.now() >= deadline) {
      removeTicket();
      const w = Math.round((Date.now() - t0) / 1000);
      err('[WAIT-TIMEOUT] gate-queue: waited ' + w + ' s at position ' + lastPos + ' for ' + lastWaitFor + ' · not started · retryable');
      return { outcome: 'GATE_WAIT_TIMEOUT', exit: 3, seq: entry.seq, waited_s: w, waiting_for: lastWaitFor };
    }
    await run.sleep(Math.min(gateQueuePollMs, Math.max(0, deadline - Date.now())));
  }
}

// The head's signal read. The swap-out rate needs two reads >= 5 s apart; the extra wait is paid only when
// every other condition would admit (a waiter blocked on pressure or budget never sleeps for it), and never
// past the deadline.
async function gateQueueHeadSignals(sigOpts, sigState, say, q, deadline) {
  let sig = gateSignalsRead(sigOpts, sigState);
  if (sig.swapout_mb_per_s == null && sig.swapout_pending_ms > 0 && gateSignalsDecide(sig, q).admit &&
      Date.now() + sig.swapout_pending_ms < deadline) {
    sig = await gateSignalsReadSettled(sigOpts, sigState);
  }
  say(sig);
  return sig;
}

// Under the lock: still the head, still fits; then the ticket becomes a holder by rename.
function gateQueueTryAdmit(root, entry, mine, budget, q, sig) {
  const lower = gateQueueListNames(path.join(root, 'tickets')).filter((n) => n < mine);
  if (lower.length) return { admitted: false, dec: { reason: 'turn', wait_for: 'turn' } };
  let held = 0;
  for (const name of gateQueueListNames(path.join(root, 'holders'))) {
    const r = gateQueueReadEntry(path.join(root, 'holders', name), name);
    if (r.entry) held += gateQueuePeakOf(r.entry, budget);
  }
  const dec = gateSignalsDecide(sig, { ...q, heldMb: held });
  if (!dec.admit) return { admitted: false, dec };
  const now = new Date().toISOString();
  const holder = { ...entry, admitted_at: now, reason: null, checked_at: now };
  const tf = path.join(root, 'tickets', mine);
  atomicWriteJson(tf, holder);
  fs.mkdirSync(path.join(root, 'holders'), { recursive: true });
  fs.renameSync(tf, path.join(root, 'holders', mine));
  return { admitted: true, held: held + gateQueuePeakOf(entry, budget), entry: holder };
}

function gateQueueInterrupted(run, seq) {
  const sig = run.aborted || 'SIGTERM';
  return { outcome: 'GATE_INTERRUPTED', exit: 128 + gateQueueSignalNo[sig], signal: sig, seq, started: false };
}

// Release = remove the caller's own holder file. Never kills; never needs the lock (it only lowers held).
function gateQueueRelease(ctx, admitted, exitCode, cleaned) {
  const err = gateQueueErrWriter(ctx);
  try { fs.unlinkSync(path.join(admitted.root, 'holders', admitted.name)); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    err('[gate-queue] holder file missing at release');
  }
  err('[gate-queue] released seq=' + admitted.seq + ' exit=' + exitCode + ' cleaned=' + (cleaned || 0));
}

// In-process admission for `gate run` (CONTRACT §11 A8). Resolves to the CLI's result object; on ADMITTED it
// carries release(exitCode). Signals while waiting remove the ticket (GATE_INTERRUPTED, never started).
async function gateQueueAdmit(ctx, opts) {
  const run = gateQueueRuntime(ctx);
  run.trap();
  let res;
  const o = opts || {};
  try { res = await gateQueueAdmitCore(ctx, { ...o, peakMb: gateQueueResolvePeak(ctx, o.peakMb) }, run); } finally { run.untrap(); }
  if (res.outcome === 'GATE_QUEUE_ADMITTED') {
    let done = false;
    res.release = (exitCode, cleaned) => {
      if (done) return;
      done = true;
      gateQueueRelease(ctx, res, exitCode == null ? 0 : exitCode, cleaned);
    };
  }
  return res;
}

// The live holder named by DO_IT_GATE_HOLDER that is an ancestor of this process, or null (forged, stale,
// or not above us). Used by nested admission and `gate run` (CONTRACT §11 A8).
function gateQueueHeldBySelf(ctx) {
  const v = ctx && ctx.env ? ctx.env.DO_IT_GATE_HOLDER : null;
  const m = /^(\d+)-(\d+)$/.exec(v || '');
  if (!m) return null;
  const seq = Number(m[1]);
  const pid = Number(m[2]);
  const name = gateQueueName(seq, pid);
  const r = gateQueueReadEntry(path.join(gateQueueRoot(ctx), 'holders', name), name);
  if (!r.entry) return null;
  const st = gateProcState(pid, r.entry.pid_start);
  if (st !== 'alive' && st !== 'alive-unverified') return null;
  let p = process.pid;
  for (let i = 0; i < 64 && p && p > 1; i++) {
    if (p === pid) return r.entry;
    p = gateProcParent(p);
  }
  return null;
}


// == Q2: the run half (PRD-4 D16–D20). The command runs in its own process group; everything it starts is
// tracked by (pid, start time) from process-table snapshots and ended by PID on pass, fail or signal (G-11).
// No name, argv or pattern match anywhere: membership is ppid links from the root plus the root's pgid.

const gateQueueGraceMs = 10000;
const gateQueuePsRe = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*\S)\s*$/;

function gateQueuePsCall() {
  // pid, ppid, pgid, state (zombies are already dead), start time (lstart last: it holds spaces)
  if (process.platform === 'linux') return [fs.existsSync('/bin/ps') ? '/bin/ps' : 'ps', ['-eo', 'pid=,ppid=,pgid=,stat=,lstart=']];
  return ['/bin/ps', ['-axo', 'pid=,ppid=,pgid=,stat=,lstart=']];
}

function gateQueuePsOpts() {
  return { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 10000, env: { ...process.env, LC_ALL: 'C' } };
}

// Map pid -> {pid, ppid, pgid, zombie, start}.
function gateQueuePsParse(text) {
  const out = new Map();
  for (const line of String(text || '').split('\n')) {
    const m = gateQueuePsRe.exec(line);
    if (!m) continue;
    const pid = Number(m[1]);
    out.set(pid, { pid, ppid: Number(m[2]), pgid: Number(m[3]), zombie: m[4].startsWith('Z'), start: m[5] });
  }
  return out;
}

// One snapshot, or null when `ps` could not run (the group kill still works without it).
function gateQueuePsSnapshot() {
  const [bin, args] = gateQueuePsCall();
  return new Promise((resolve) => {
    cp.execFile(bin, args, gateQueuePsOpts(), (e, stdout) => {
      const snap = gateQueuePsParse(stdout);
      resolve(snap.size ? snap : null);
    });
  });
}

function gateQueuePsSnapshotSync() {
  const [bin, args] = gateQueuePsCall();
  let text = '';
  try { text = cp.execFileSync(bin, args, { ...gateQueuePsOpts(), stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) {
    text = e && typeof e.stdout === 'string' ? e.stdout : '';
  }
  const snap = gateQueuePsParse(text);
  return snap.size ? snap : null;
}

function gateQueueTrackKey(p) {
  return p.pid + '@' + p.start;
}

// Tracker for one command: root pid = its pgid (spawned detached). entries: key -> {pid, start}.
function gateQueueTrackNew(rootPid) {
  return { root: rootPid, pgid: rootPid, entries: new Map(), groupSeen: false, groupGone: false };
}

// Q2-02: fold one snapshot into the tracked set. Adds every member of the root's group (while the group is
// ours) and everything reachable by ppid from a tracked process that is still the same process. Returns the
// number of new entries. Accumulating keeps processes that were re-parented to PID 1 after their parent died.
function gateQueueTrack(tr, snap) {
  if (!snap) return 0;
  let added = 0;
  const add = (p) => {
    if (p.pid <= 1 || p.pid === process.pid) return;
    const k = gateQueueTrackKey(p);
    if (tr.entries.has(k)) return;
    tr.entries.set(k, { pid: p.pid, start: p.start });
    added++;
  };
  if (!tr.groupGone) {
    const members = [];
    for (const p of snap.values()) if (p.pgid === tr.pgid) members.push(p);
    // A group id is a pid we spawned and cannot be reused while the group lives; once the group has been seen
    // and then holds no tracked member, it is gone and a later group with the same id is not ours.
    const ours = tr.groupSeen ? members.some((p) => tr.entries.has(gateQueueTrackKey(p))) : members.length > 0;
    if (ours) { tr.groupSeen = true; for (const p of members) add(p); } else if (tr.groupSeen) tr.groupGone = true;
  }
  const kids = new Map();
  for (const p of snap.values()) {
    if (!kids.has(p.ppid)) kids.set(p.ppid, []);
    kids.get(p.ppid).push(p);
  }
  const stack = [];
  for (const e of tr.entries.values()) {
    const p = snap.get(e.pid);
    if (p && p.start === e.start) stack.push(e.pid);
  }
  const seen = new Set();
  while (stack.length) {
    const pid = stack.pop();
    if (seen.has(pid)) continue;
    seen.add(pid);
    for (const c of kids.get(pid) || []) { add(c); stack.push(c.pid); }
  }
  return added;
}

// Tracked entries that are still the same live (non-zombie) process in snap.
function gateQueueTrackLive(tr, snap, includeZombies) {
  const out = [];
  if (!snap) return out;
  for (const e of tr.entries.values()) {
    const p = snap.get(e.pid);
    if (p && p.start === e.start && (includeZombies || !p.zombie)) out.push({ ...e, pgid: p.pgid });
  }
  return out;
}

function gateQueueDelay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Q2-04 (PRD-4 D17): `sig` to the group and to every tracked live process outside it, a 10 s grace, SIGKILL
// for survivors, re-snapshot to confirm. Returns cleaned = tracked processes alive at the start and ended by it.
// rootUnreaped(): true while the root has not been reaped, so its pid (= the group id) cannot be reused yet.
async function gateQueueCleanup(ctx, tr, sig, err, rootUnreaped) {
  let snap = await gateQueuePsSnapshot();
  gateQueueTrack(tr, snap);
  const atStart = gateQueueTrackLive(tr, snap);
  if (ctx.env && ctx.env.DO_IT_FAULT === 'queue_skip_cleanup') {
    err('[gate-queue] fault queue_skip_cleanup: kill step skipped');
    return 0;
  }
  const signalled = new Set();
  const send = (s, list) => {
    // the group id is signalled only while it provably names our group: a tracked member is in it now, or the
    // root is unreaped. An empty group's id may already belong to an unrelated new group (G-11: by PID only).
    if (rootUnreaped() || list.some((e) => e.pgid === tr.pgid)) {
      try { process.kill(-tr.pgid, s); } catch { /* group gone */ }
    }
    for (const e of list) {
      if (s === sig && signalled.has(gateQueueTrackKey(e))) continue;
      signalled.add(gateQueueTrackKey(e));
      if (e.pgid === tr.pgid) continue;
      try { process.kill(e.pid, s); } catch { /* gone */ }
    }
  };
  send(sig, atStart);
  let live = atStart;
  const graceEnd = Date.now() + gateQueueGraceMs;
  while (live.length && Date.now() < graceEnd) {
    await gateQueueDelay(200);
    snap = await gateQueuePsSnapshot();
    if (!snap) continue;
    gateQueueTrack(tr, snap);
    live = gateQueueTrackLive(tr, snap);
    // a process born during cleanup gets the same signal
    const fresh = live.filter((e) => !signalled.has(gateQueueTrackKey(e)));
    if (fresh.length) send(sig, fresh);
  }
  if (live.length) {
    err('[gate-queue] cleanup: SIGKILL ' + live.length + ' after ' + Math.round(gateQueueGraceMs / 1000) + ' s grace');
    send('SIGKILL', live);
    const killEnd = Date.now() + 3000;
    while (live.length && Date.now() < killEnd) {
      await gateQueueDelay(100);
      snap = await gateQueuePsSnapshot();
      if (!snap) continue;
      gateQueueTrack(tr, snap);
      live = gateQueueTrackLive(tr, snap);
      if (live.length) send('SIGKILL', live);
    }
    for (const e of live) err('[gate-queue] cleanup incomplete: pid ' + e.pid + ' still alive');
  }
  // dead children of dead parents linger as zombies for a moment; wait (bounded) until they are reaped
  const reapEnd = Date.now() + 2000;
  while (snap && gateQueueTrackLive(tr, snap, true).length > live.length && Date.now() < reapEnd) {
    await gateQueueDelay(50);
    snap = (await gateQueuePsSnapshot()) || snap;
  }
  const still = new Set(gateQueueTrackLive(tr, snap).map(gateQueueTrackKey));
  return atStart.filter((e) => !still.has(gateQueueTrackKey(e))).length;
}

// Q2-01/02/03: run argv in its own process group, track, forward signals, clean up. Resolves
// { exit, command_exit, signal, start_error, cleaned }. The exit follows PRD-4 D18.
async function gateQueueExec(ctx, argv, run, opts) {
  const err = run.err;
  let signalled = null;
  let wakeSig = null;
  const sigP = new Promise((resolve) => { wakeSig = resolve; });
  run.onSignal = (sig) => { if (!signalled) { signalled = sig; wakeSig(sig); } };
  if (run.aborted) run.onSignal(run.aborted);
  const startFailed = (e) => {
    run.onSignal = null;
    const code = (e && e.code) || 'error';
    err('[gate-queue] command failed to start: ' + code);
    return { exit: 127, start_error: code, cleaned: 0 };
  };
  let child;
  try {
    child = cp.spawn(argv[0], argv.slice(1), {
      cwd: ctx.cwd, stdio: 'inherit', detached: true,
      env: { ...ctx.env, DO_IT_GATE_HOLDER: opts.holderEnv },
    });
  } catch (e) {
    return startFailed(e);
  }
  const spawnErr = await new Promise((resolve) => {
    child.once('spawn', () => resolve(null));
    child.once('error', (e) => resolve(e));
  });
  child.on('error', () => { /* a kill on a reaped child; cleanup works by pid */ });
  if (spawnErr || !child.pid) return startFailed(spawnErr);
  const tr = gateQueueTrackNew(child.pid);
  if (opts.onStart) opts.onStart(child.pid);
  let rootExit = null;
  const exited = new Promise((resolve) => child.once('exit', (code, signal) => { rootExit = { code, signal }; resolve(rootExit); }));
  gateQueueTrack(tr, await gateQueuePsSnapshot());
  // early snapshots catch a tree that forks fast; then one snapshot per poll (D17)
  const early = [250, 750, 1000];
  for (let i = 0; !rootExit && !signalled; i++) {
    let timer = null;
    await Promise.race([exited, sigP, new Promise((r) => { timer = setTimeout(r, i < early.length ? early[i] : gateQueuePollMs); })]);
    clearTimeout(timer);
    if (rootExit || signalled) break;
    gateQueueTrack(tr, await gateQueuePsSnapshot());
  }
  // a signal during cleanup changes nothing: cleanup is already ending every tracked process
  run.onSignal = () => {};
  const cleaned = await gateQueueCleanup(ctx, tr, signalled || 'SIGTERM', err, () => !rootExit);
  const skipped = ctx.env && ctx.env.DO_IT_FAULT === 'queue_skip_cleanup';
  const r = rootExit || (skipped ? null : await exited);
  run.onSignal = null;
  const cmdExit = !r ? null : (r.code != null ? r.code : 128 + (os.constants.signals[r.signal] || 0));
  if (signalled) return { exit: 128 + gateQueueSignalNo[signalled], command_exit: cmdExit, signal: signalled, cleaned };
  return { exit: cmdExit == null ? 1 : cmdExit, command_exit: cmdExit, cleaned };
}

// Q2-05: a reclaimed holder whose group still has members is reported, never killed (they are not ours now).
function gateQueueReportOrphans(pgid, err) {
  const snap = gateQueuePsSnapshotSync();
  if (!snap) return;
  let n = 0;
  for (const p of snap.values()) if (p.pgid === pgid && !p.zombie) n++;
  if (n) err('[gate-queue] orphan process group ' + pgid + ' still has ' + n + ' processes (not killed: not ours)');
}

// Q2-07 (PRD-4 D10): the project's gates.peak_mb from the workspace settings file, used when --peak-mb is absent.
function gateQueueWorkspacePeak(ctx) {
  if (!ctx || !ctx.home) return null;
  const file = settingsPaths(ctx).workspace;
  let doc = null;
  try { doc = readJsonRegular(file, gateQueueEntryCap * 16); } catch (e) {
    throw fail('QUEUE_SETTINGS_INVALID', 1, { file, message: 'workspace settings unreadable: ' + (e.code || 'error') });
  }
  const v = doc && doc.gates ? doc.gates.peak_mb : null;
  if (v == null) return null;
  if (!Number.isInteger(v) || v < 1) {
    throw fail('QUEUE_SETTINGS_INVALID', 1, { file, key: 'gates.peak_mb', message: 'gates.peak_mb must be an integer >= 1 or null (got ' + JSON.stringify(v) + ')' });
  }
  return v;
}

function gateQueueResolvePeak(ctx, peakMb) {
  return peakMb == null ? gateQueueWorkspacePeak(ctx) : peakMb;
}

// One run: nested pass-through, or admission, run, cleanup, then release (release only after cleanup, D17).
async function gateQueueRunCore(ctx, o, run) {
  const argv = o.argv;
  const held = gateQueueHeldBySelf(ctx);
  if (held) {
    run.err('[gate-queue] nested under holder seq=' + held.seq + ': no second admission · admission: inherited');
    const r = await gateQueueExec(ctx, argv, run, { holderEnv: ctx.env.DO_IT_GATE_HOLDER });
    if (r.start_error) return { outcome: 'GATE_QUEUE_START_FAILED', exit: 127, seq: held.seq, nested: true, error: r.start_error };
    if (r.signal) return { outcome: 'GATE_INTERRUPTED', exit: r.exit, seq: held.seq, nested: true, signal: r.signal, command_exit: r.command_exit };
    return { outcome: 'GATE_QUEUE_RAN', exit: r.exit, seq: held.seq, nested: true, admission: 'inherited', cleaned: r.cleaned };
  }
  const admitted = await gateQueueAdmitCore(ctx, {
    peakMb: gateQueueResolvePeak(ctx, o.peakMb), timeoutS: o.timeoutS, label: o.label, argv,
    platform: o.platform, linuxRoot: o.linuxRoot,
  }, run);
  if (admitted.outcome !== 'GATE_QUEUE_ADMITTED') return admitted;
  if (run.aborted) {
    // a signal landed between admission and spawn: never start
    gateQueueRelease(ctx, admitted, 128 + gateQueueSignalNo[run.aborted], 0);
    return gateQueueInterrupted(run, admitted.seq);
  }
  const holderFile = path.join(admitted.root, 'holders', admitted.name);
  const r = await gateQueueExec(ctx, argv, run, {
    holderEnv: admitted.seq + '-' + process.pid,
    // the holder file names the group; cleanup itself trusts only the in-memory pgid (T-Q2-14)
    onStart: (pgid) => { try { atomicWriteJson(holderFile, { ...admitted.entry, pgid }); } catch { /* reported at release */ } },
  });
  gateQueueRelease(ctx, admitted, r.exit, r.cleaned);
  if (r.start_error) return { outcome: 'GATE_QUEUE_START_FAILED', exit: 127, seq: admitted.seq, error: r.start_error };
  if (r.signal) return { outcome: 'GATE_INTERRUPTED', exit: r.exit, seq: admitted.seq, signal: r.signal, command_exit: r.command_exit, cleaned: r.cleaned };
  return { outcome: 'GATE_QUEUE_RAN', exit: r.exit, seq: admitted.seq, label: admitted.label, cleaned: r.cleaned };
}

// The argv that hands one declared gate command line to the queue (the only module that names a shell, per the
// entry-point lint): stage commands (push, nightly, train) are strings from the settings.
function gateQueueShellArgv(command) {
  return ['/bin/sh', '-c', String(command)];
}

// Q2-07 (PRD-4 D20): the one in-process entry point for train, nightly and manual runs. Resolves to the exit code.
async function gateQueueRun(ctx, opts) {
  const o = opts || {};
  if (!Array.isArray(o.argv) || !o.argv.length) throw fail('USAGE', 1, { message: 'gateQueueRun needs a non-empty argv' });
  const run = gateQueueRuntime(ctx);
  run.trap();
  try {
    const r = await gateQueueRunCore(ctx, { argv: o.argv, peakMb: o.peakMb, label: o.label, timeoutS: o.timeoutS }, run);
    return r.exit;
  } finally {
    run.untrap();
  }
}

// == --status (Q2-06, PRD-4 D20): a read-only snapshot; never writes, renames, removes or quarantines ==

function gateQueueAge(iso, now) {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? Math.max(0, Math.round((now - t) / 1000)) : null;
}

function gateQueueStatus(ctx, opts) {
  const o = opts || {};
  const root = gateQueueRoot(ctx);
  const settings = gateQueueSettings(ctx);
  const sig = gateSignalsRead({ env: ctx.env, platform: o.platform, linuxRoot: o.linuxRoot }, {});
  const budget = gateQueueBudgetMb(settings.budget_pct, sig.total_mb);
  const read = (kind) => gateQueueListNames(path.join(root, kind))
    .map((name) => ({ name, ...gateQueueReadEntry(path.join(root, kind, name), name) }))
    .filter((r) => !r.gone);
  const hs = read('holders');
  const ts = read('tickets');
  const starts = gateProcStartMany([...hs, ...ts].filter((r) => r.entry).map((r) => r.entry.pid));
  const now = Date.now();
  const view = (r) => {
    if (r.corrupt) return { name: r.name, corrupt: true, alive: false, state: 'corrupt (quarantine pending)' };
    const e = r.entry;
    const state = gateProcState(e.pid, e.pid_start, starts);
    return {
      seq: e.seq, pid: e.pid, pgid: e.pgid == null ? null : e.pgid, peak_mb: e.peak_mb == null ? null : e.peak_mb,
      label: e.label || null, cwd: e.cwd || null, repo: e.repo || null,
      enqueued_at: e.enqueued_at || null, admitted_at: e.admitted_at || null,
      age_s: gateQueueAge(e.admitted_at || e.enqueued_at, now), reason: e.reason || null, checked_at: e.checked_at || null,
      alive: state === 'alive' || state === 'alive-unverified', state,
    };
  };
  const holders = hs.map(view);
  const waiting = ts.map(view);
  const live = holders.filter((h) => h.alive);
  const held = live.reduce((s, h) => s + (h.peak_mb == null ? budget : h.peak_mb), 0);
  const signals = {
    source: sig.source, pressure: sig.pressure == null ? null : sig.pressure, avail_mb: sig.avail_mb == null ? null : sig.avail_mb,
    total_mb: sig.total_mb, swap_used_mb: sig.swap_used_mb == null ? null : sig.swap_used_mb,
    swapout_mb_per_s: sig.swapout_mb_per_s == null ? null : sig.swapout_mb_per_s, unavailable: sig.unavailable || [],
  };
  const res = { outcome: 'GATE_QUEUE_STATUS', exit: 0, budget_mb: budget, budget_pct: settings.budget_pct, held_mb: held, signals, holders, waiting };
  if (o.json) return res;
  const err = gateQueueErrWriter(ctx);
  const na = (v, unit) => (v == null ? 'unavailable' : v + unit);
  const peak = (v) => (v == null ? 'exclusive' : v + ' MB');
  err('[gate-queue] budget ' + budget + ' MB · held ' + held + ' MB by ' + live.length + ' holder' + (live.length === 1 ? '' : 's') + ' · signals ' + sig.source);
  err('[gate-queue] signals: pressure ' + na(signals.pressure, '') + ' · avail ' + na(signals.avail_mb == null ? null : Math.round(signals.avail_mb), ' MB') +
    ' · swap used ' + na(signals.swap_used_mb == null ? null : Math.round(signals.swap_used_mb), ' MB') + ' · swap-out ' + na(signals.swapout_mb_per_s, ' MB/s') + ' (single read)');
  const who = (e) => 'seq=' + e.seq + ' pid ' + e.pid + ' peak ' + peak(e.peak_mb) + ' label=' + (e.label || '?') + ' cwd=' + (e.cwd || '?') + ' repo=' + (e.repo || '-');
  if (!holders.length) err('[gate-queue] no holders');
  for (const h of holders) {
    if (h.corrupt) { err('[gate-queue] corrupt holder file ' + h.name + ' (quarantine pending)'); continue; }
    const line = 'holder ' + who(h) + ' admitted ' + (h.admitted_at || '?') + ' age ' + (h.age_s == null ? '?' : h.age_s + ' s');
    err('[gate-queue] ' + (h.alive ? line : 'dead (reclaim pending): ' + line + ' · ' + h.state));
  }
  const liveTickets = waiting.filter((w) => w.alive);
  if (!waiting.length) err('[gate-queue] nothing waiting');
  let i = 0;
  for (const w of waiting) {
    if (w.corrupt) { err('[gate-queue] corrupt ticket file ' + w.name + ' (quarantine pending)'); continue; }
    if (!w.alive) { err('[gate-queue] dead (reclaim pending): ticket ' + who(w) + ' · ' + w.state); continue; }
    i++;
    err('[gate-queue] waiting ' + i + '/' + liveTickets.length + ' ' + who(w) + ' checked ' + (w.checked_at || 'never') +
      ' · waiting for ' + (w.reason || '(not checked yet)'));
  }
  return res;
}

// `do-it gate queue [--peak-mb N] [--label T] [--timeout-s N] -- command` and `gate queue --status [--json]`
// (CLI entry; async). args: parseArgs shape; the command argv comes from args.passthrough (the `--` tail).
async function gateQueueCmd(ctx, args) {
  const flags = (args && args.flags) || {};
  if (flags.status) return gateQueueStatus(ctx, { json: !!flags.json });
  const argv = (args && (args.passthrough || args.rest || args['--'])) || [];
  if (!Array.isArray(argv) || !argv.length) throw fail('USAGE', 1, { message: 'usage: do-it gate queue [--peak-mb N] [--label T] [--timeout-s N] -- command | --status [--json]' });
  const run = gateQueueRuntime(ctx);
  run.trap();
  try {
    return await gateQueueRunCore(ctx, {
      peakMb: flags['peak-mb'] === undefined ? null : flags['peak-mb'],
      timeoutS: flags['timeout-s'] === undefined ? null : flags['timeout-s'],
      label: typeof flags.label === 'string' ? flags.label : null,
      argv,
    }, run);
  } catch (e) {
    if (e && e.outcome === 'QUEUE_SETTINGS_INVALID') run.err('[gate-queue] ' + ((e.extra && e.extra.message) || 'queue settings invalid') + ' · not started');
    throw e;
  } finally {
    run.untrap();
  }
}

// ---- gate-results.mjs ----
// Gate results store (resumable test gates, epic L1; PRD-1 D1-D15, CONTRACT §2.1, §8 M1/M5, §11 A3-A6).
// One append-only store per repository under {git-common-dir}/do-it/gate-results/. Every error path fails toward
// running more (G-1): no store, an unreadable store, a corrupt line or an unknown key never yields a reuse.

const GATE_ROW_SCHEMA = 'do-it-gate-result/1';
const GATE_ROW_MAX_JSON = 4094;
const GATE_STORE_ROWS = 'results.jsonl';
const GATE_STORE_BASE = 'results.base.jsonl';
const GATE_STORE_BASE_SCHEMA = 'do-it-gate-base/1';
const GATE_STORE_SEG_RE = /^results\.seg-([0-9]+)\.jsonl$/;
const GATE_STORE_LOCK_STALE_MS = 60000;
const GATE_FAILURE_CAP = 1024 * 1024;
const GATE_FOLD_DEFAULTS = Object.freeze({
  resume: false,
  ttlMs: 86400000,
  unstableMs: 604800000,
  flakyCarryMs: 604800000,
  skewMs: 60000,
});

// == process start time (CONTRACT §11 A8, build decision Y4) ==
// The default start-time probe is the queue lane's gateProcStart(pid) (gate-signals.mjs); callers may still inject
// opts.procStart. A null start time counts as "dead or differs" (G-1 direction):
// a run whose owner cannot be proven alive is never treated as live, and a lock whose owner cannot be proven alive
// is reclaimable (the compaction nonce check then aborts the loser before it can replace the base).
function gateStoreProcStartDefault(pid) {
  return gateProcStart(pid);
}

function gateStorePidAlive(pid, pidStart, procStart) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
  } catch (e) {
    if (!e || e.code !== 'EPERM') return false;
  }
  let nowStart = null;
  try { nowStart = (procStart || gateStoreProcStartDefault)(pid); } catch { nowStart = null; }
  if (nowStart === null || nowStart === undefined || pidStart === null || pidStart === undefined) return false;
  return String(nowStart) === String(pidStart);
}

// == store handle (D1, D14) ==
// {backend: 'local', dir} or null when the cwd is not inside a git repository (store unavailable: every file runs).
function gateStoreOpen(opts) {
  const o = opts || {};
  const cwd = o.cwd || process.cwd();
  const env = o.env || process.env;
  const run = (args) => cp.execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  let common = null;
  try {
    common = run(['rev-parse', '--path-format=absolute', '--git-common-dir']);
  } catch {
    try { common = path.resolve(cwd, run(['rev-parse', '--git-common-dir'])); } catch { common = null; }
  }
  if (!common) return null;
  let real = common;
  try { real = fs.realpathSync(common); } catch { /* keep as resolved */ }
  return { backend: 'local', dir: path.join(real, 'do-it', 'gate-results') };
}

// == rows: CRC and validation (D3, D5) ==
function gateRowCrc(rowWithoutCrc) {
  return sha256Bytes(canonicalJson(rowWithoutCrc)).slice(0, 16);
}

function gatePassInvariant(row) {
  const c = row && row.counts;
  return row.exec_error === false && !!c && c.failed === 0 && c.passed >= 1 && (row.failure_ref === null || row.failure_ref === undefined);
}

function gateRowStringsOk(v) {
  if (typeof v === 'string') return v.isWellFormed();
  if (Array.isArray(v)) return v.every(gateRowStringsOk);
  if (v && typeof v === 'object') return Object.entries(v).every(([k, x]) => k.isWellFormed() && gateRowStringsOk(x));
  if (typeof v === 'number') return Number.isSafeInteger(v);
  return true;
}

// Schema plus the invariants the schema subset cannot express. opts.passInvariant (default true) adds the PASS
// invariant (G-2 defence in depth). The scanner does not apply it: the fold re-applies it as FAIL (D13 step 5).
function gateRowErrors(row, opts) {
  const errors = [];
  if (!row || typeof row !== 'object' || Array.isArray(row)) return ['row is not an object'];
  for (const e of validateSchema(loadSchemaFile('gate-result.1.schema.json'), { ...row, crc: row.crc === undefined ? '0000000000000000' : row.crc })) {
    errors.push(e.pointer + ' ' + e.message);
  }
  if (!gateRowStringsOk(row)) errors.push('a string is not well-formed UTF-16 or a number is not a safe integer');
  const fileRow = row.type === 'start' || row.type === 'finish';
  if (fileRow) {
    if (typeof row.file !== 'string') errors.push('/file is required on ' + row.type);
    if (typeof row.key !== 'string') errors.push('/key is required on ' + row.type);
  } else {
    if ('file' in row) errors.push('/file is not allowed on ' + row.type);
    if ('key' in row) errors.push('/key is not allowed on ' + row.type);
    if ('result' in row) errors.push('/result is not allowed on ' + row.type);
  }
  if (row.type === 'finish' && !('result' in row)) errors.push('/result is required on finish');
  if (row.type !== 'finish' && 'result' in row) errors.push('/result is allowed on finish only');
  for (const k of ['tainted', 'reason', 'verdict']) if (k in row && row.type !== 'run_end') errors.push('/' + k + ' is allowed on run_end only');
  for (const k of ['pid', 'pid_start']) if (k in row && row.type !== 'run_start') errors.push('/' + k + ' is allowed on run_start only');
  if (typeof row.file === 'string') {
    const f = row.file;
    if (/[\t\n\r]/.test(f)) errors.push('/file contains TAB, LF or CR');
    if (f.startsWith('/')) errors.push('/file is absolute');
    if (f.split('/').some((seg) => seg === '..')) errors.push('/file has a .. segment');
  }
  if (!opts || opts.passInvariant !== false) {
    if (row.type === 'finish' && row.result === 'PASS' && !gatePassInvariant(row)) {
      errors.push('PASS invariant: requires exec_error false, counts.failed 0, counts.passed >= 1, failure_ref null');
    }
  }
  return errors;
}

// The line on disk is exactly canonicalJson(row with crc). Returns the line (without LF) or throws GATE_ROW_INVALID.
function gateRowLine(row) {
  const r = {};
  for (const [k, v] of Object.entries(row || {})) if (v !== undefined && k !== 'crc') r[k] = v;
  if (r.schema === undefined) r.schema = GATE_ROW_SCHEMA;
  const errors = gateRowErrors(r);
  if (errors.length) throw fail('GATE_ROW_INVALID', 1, { errors });
  const crc = gateRowCrc(r);
  return canonicalJson({ ...r, crc });
}

// D4: one bounded O_APPEND write per row. Rows larger than 4094 bytes of canonical JSON throw GATE_ROW_TOO_LARGE.
function gateStoreAppend(store, row) {
  if (!store || !store.dir) throw fail('GATE_STORE_UNAVAILABLE', 1, {});
  const line = gateRowLine(row);
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length > GATE_ROW_MAX_JSON) throw fail('GATE_ROW_TOO_LARGE', 1, { bytes: bytes.length, max: GATE_ROW_MAX_JSON });
  const res = appendRecord(path.join(store.dir, GATE_STORE_ROWS), Buffer.concat([bytes, Buffer.from('\n')]));
  if (res.written !== res.expected) throw fail('GATE_ROW_SHORT_WRITE', 1, { written: res.written, expected: res.expected });
  return { line, crc: JSON.parse(line).crc };
}

// == scan (D2, D6) ==
// Parses one stored line. Returns the row or null when the line is corrupt (parse, CRC, schema or structural invariant).
function gateRowParse(raw) {
  let obj;
  try { obj = JSON.parse(raw); } catch { return null; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || typeof obj.crc !== 'string') return null;
  const rest = { ...obj };
  delete rest.crc;
  if (gateRowCrc(rest) !== obj.crc) return null; // CRC-GUARD: a row whose bytes changed after writing is CORRUPT
  if (gateRowErrors(obj, { passInvariant: false }).length) return null;
  return obj;
}

function gateRowAttribute(raw) {
  const out = {};
  const str = (name) => {
    const m = new RegExp('"' + name + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"').exec(raw);
    if (!m) return undefined;
    try { return JSON.parse('"' + m[1] + '"'); } catch { return undefined; }
  };
  const file = str('file');
  if (typeof file === 'string' && file) out.file = file;
  const leg = str('leg');
  if (typeof leg === 'string' && leg) out.leg = leg;
  const key = /"key"\s*:\s*"([0-9a-f]{64})"/.exec(raw);
  if (key) out.key = key[1];
  const run = /g-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4}/.exec(raw);
  if (run) out.run_id = run[0];
  return out;
}

function gateStoreReadFile(file) {
  try {
    return { bytes: readRegularFile(file, BULK_READ_CAP) };
  } catch (e) {
    if (e && e.code === 'ENOENT') return { bytes: null };
    return { error: e };
  }
}

function gateStoreSegments(dir) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names
    .map((n) => ({ name: n, m: GATE_STORE_SEG_RE.exec(n) }))
    .filter((x) => x.m)
    .map((x) => ({ name: x.name, n: Number(x.m[1]) }))
    .sort((a, b) => a.n - b.n);
}

// The base file's first line is a metadata line recording how many bytes of each segment it absorbed, written in the
// same atomic rename as the base content. A scan skips the absorbed bytes, so a crash between the base rename and the
// segment clean-up can never present a row twice (PRD-1 D11; see the results file for this refinement of D2).
function gateStoreBaseMeta(firstLine) {
  let obj;
  try { obj = JSON.parse(firstLine); } catch { return null; }
  if (!obj || typeof obj !== 'object' || obj.schema !== GATE_STORE_BASE_SCHEMA || typeof obj.crc !== 'string') return null;
  const rest = { ...obj };
  delete rest.crc;
  if (gateRowCrc(rest) !== obj.crc) return null;
  if (!obj.absorbed || typeof obj.absorbed !== 'object') return null;
  return obj;
}

function gateStoreSplit(bytes) {
  const parts = bytes.toString('utf8').split('\n');
  return parts.filter((l) => l.trim() !== '');
}

// Reads every row file in scan order. opts.withActive (default true) includes results.jsonl.
// Returns {source, lines: [{raw, from}], absorbedOld, segSizes, error}. source: 'local' | 'none' | 'unavailable'.
function gateStoreReadAll(store, opts) {
  if (!store || !store.dir) return { source: 'unavailable', lines: [], absorbedOld: {}, segSizes: {} };
  const dir = store.dir;
  let st = null;
  try { st = fs.statSync(dir); } catch (e) {
    if (e && e.code === 'ENOENT') return { source: 'none', lines: [], absorbedOld: {}, segSizes: {} };
    return { source: 'unavailable', lines: [], absorbedOld: {}, segSizes: {} };
  }
  if (!st.isDirectory()) return { source: 'unavailable', lines: [], absorbedOld: {}, segSizes: {} };
  const lines = [];
  let absorbedOld = {};
  const base = gateStoreReadFile(path.join(dir, GATE_STORE_BASE));
  if (base.error) return { source: 'unavailable', lines: [], absorbedOld: {}, segSizes: {} };
  if (base.bytes) {
    const all = gateStoreSplit(base.bytes);
    const meta = all.length ? gateStoreBaseMeta(all[0]) : null;
    if (meta) { absorbedOld = meta.absorbed; all.shift(); }
    for (const raw of all) lines.push({ raw, from: GATE_STORE_BASE });
  }
  const segSizes = {};
  for (const seg of gateStoreSegments(dir)) {
    const r = gateStoreReadFile(path.join(dir, seg.name));
    if (r.error) return { source: 'unavailable', lines: [], absorbedOld: {}, segSizes: {} };
    if (!r.bytes) continue;
    segSizes[seg.name] = r.bytes.length;
    const skip = Number.isInteger(absorbedOld[seg.name]) && absorbedOld[seg.name] <= r.bytes.length ? absorbedOld[seg.name] : 0;
    for (const raw of gateStoreSplit(r.bytes.subarray(skip))) lines.push({ raw, from: seg.name, tail: skip > 0 });
  }
  if (!opts || opts.withActive !== false) {
    const act = gateStoreReadFile(path.join(dir, GATE_STORE_ROWS));
    if (act.error) return { source: 'unavailable', lines: [], absorbedOld: {}, segSizes: {} };
    if (act.bytes) for (const raw of gateStoreSplit(act.bytes)) lines.push({ raw, from: GATE_STORE_ROWS });
  }
  return { source: 'local', lines, absorbedOld, segSizes };
}

function gateStoreItem(raw, pos) {
  const row = gateRowParse(raw);
  if (row) return { pos, ok: true, row };
  return { pos, ok: false, ...gateRowAttribute(raw) };
}

function gateStoreKeep(item, filter) {
  if (!filter || (filter.file === undefined && filter.leg === undefined)) return true;
  const leg = filter.leg;
  if (item.ok) {
    const r = item.row;
    if (r.type !== 'start' && r.type !== 'finish') return true;
    if (filter.file !== undefined && r.file !== filter.file) return false;
    if (leg !== undefined && (r.leg || 'unit') !== leg) return false;
    return true;
  }
  if (filter.file !== undefined && item.file !== undefined && item.file !== filter.file) return false;
  if (leg !== undefined && item.file !== undefined && item.leg !== undefined && item.leg !== leg) return false;
  return true;
}

// Never throws on content. With {file, leg}: that file's start/finish items, every run-level row, every corrupt item
// attributed to that file and every unattributed corrupt item.
function gateStoreScan(store, filter) {
  const all = gateStoreReadAll(store);
  const items = [];
  let corrupt = 0;
  let unattributed = 0;
  all.lines.forEach((l, pos) => {
    const it = gateStoreItem(l.raw, pos);
    if (!gateStoreKeep(it, filter)) return;
    if (!it.ok) { corrupt++; if (it.file === undefined) unattributed++; }
    items.push(it);
  });
  return { items, corrupt, unattributed, source: all.source };
}

// == liveness of runs (D13 inputs; CONTRACT §11 A4) ==
// Impure: the set of run ids whose run_start owner is alive (pid answers AND start time equals pid_start) and that
// have no run_end. The fold itself never touches the OS.
function gateStoreLiveRuns(items, opts) {
  const procStart = (opts && opts.procStart) || gateStoreProcStartDefault;
  const list = Array.isArray(items) ? items : (items && items.items) || [];
  const ended = new Set();
  const starts = new Map();
  for (const it of list) {
    if (!it || !it.ok) continue;
    if (it.row.type === 'run_end') ended.add(it.row.run_id);
    if (it.row.type === 'run_start' && !starts.has(it.row.run_id)) starts.set(it.row.run_id, it.row);
  }
  const live = new Set();
  for (const [id, row] of starts) {
    if (ended.has(id)) continue;
    if (gateStorePidAlive(row.pid, row.pid_start, procStart)) live.add(id);
  }
  return live;
}

// == fold: pure (D13; CONTRACT §8 M1, §11 A3, A5). No fs, no child_process, no clock below this line. ==
const GATE_COMPONENT_ORDER = ['gate', 'runner', 'core', 'installed', 'env', 'platform', 'class', 'tree', 'deps'];

function gateFoldMs(at) {
  const t = Date.parse(at);
  return Number.isFinite(t) ? t : NaN;
}

function gateFoldSelect(all, opts) {
  const leg = opts.leg || 'unit';
  const out = [];
  for (const it of all) {
    if (!it) continue;
    if (it.ok) {
      const r = it.row;
      if (r.type === 'start' || r.type === 'finish') {
        if (opts.file !== undefined && r.file !== opts.file) continue;
        if ((r.leg || 'unit') !== leg) continue;
      }
      out.push(it);
    } else {
      if (opts.file !== undefined && it.file !== undefined && it.file !== opts.file) continue;
      if (it.file !== undefined && it.leg !== undefined && it.leg !== leg) continue;
      out.push(it);
    }
  }
  return out.map((it, i) => ({ it, i })).sort((a, b) => (a.it.pos - b.it.pos) || (a.i - b.i)).map((x) => x.it);
}

// gateFold(rows, keyNow, now, opts): rows = gateStoreScan items (or the scan result itself) for one (file, leg);
// keyNow = {key, components} or null; now = epoch ms; opts = {file, leg, resume, liveRuns, ttlMs, unstableMs,
// flakyCarryMs, skewMs, source}. Returns {state, reuse, passRow, key, kills, flakyPasses, unstableUntil,
// invalidated, reason, corrupt}.
function gateFold(rows, keyNow, now, opts) {
  const o = { ...GATE_FOLD_DEFAULTS, ...(opts || {}) };
  const scanObj = rows && !Array.isArray(rows) ? rows : null;
  const all = scanObj ? scanObj.items || [] : rows || [];
  const source = o.source || (scanObj ? scanObj.source : undefined);
  const live = o.liveRuns instanceof Set ? o.liveRuns : new Set(o.liveRuns || []);
  const out = {
    state: 'NEVER_RUN', reuse: null, passRow: null, key: keyNow && keyNow.key ? keyNow.key : null,
    kills: 0, flakyPasses: 0, unstableUntil: null, invalidated: [], reason: 'no-row', corrupt: 0,
  };
  // step 1: unknown component => the file runs (G-1)
  if (!keyNow || typeof keyNow.key !== 'string' || !keyNow.key) { out.reason = 'key-unknown'; return out; }
  const items = gateFoldSelect(all, o);
  out.corrupt = items.filter((it) => !it.ok).length;
  if (items.length === 0 && (source === 'none' || source === 'unavailable')) { out.reason = 'no-store'; return out; }
  const K = keyNow.key;

  // step 2: de-dup start/finish on (type, run_id, file, leg, key); step 3: run table. The key joined the tuple for A33's
  // post-run re-key (removed by A34); it stays: two rows of one run on different keys are different facts
  const seen = new Set();
  const runs = new Map();
  const cleans = [];
  const finishes = [];
  const starts = [];
  const corrupts = [];
  for (const it of items) {
    if (!it.ok) { corrupts.push({ pos: it.pos, attributed: it.file !== undefined }); continue; }
    const r = it.row;
    if (r.type === 'start' || r.type === 'finish') {
      const k = r.type + '\0' + r.run_id + '\0' + r.file + '\0' + (r.leg || 'unit') + '\0' + r.key;
      if (seen.has(k)) continue;
      seen.add(k);
      (r.type === 'start' ? starts : finishes).push({ pos: it.pos, row: r });
      continue;
    }
    const run = runs.get(r.run_id) || { start: null, end: null };
    if (r.type === 'run_start' && !run.start) run.start = r;
    if (r.type === 'run_end' && !run.end) run.end = r;
    runs.set(r.run_id, run);
    if (r.type === 'clean') cleans.push({ pos: it.pos, row: r });
  }
  let horizon = null;
  for (let i = cleans.length - 1; i >= 0; i--) {
    // the TTL horizon is per leg (R9, A4): a clean run of another leg never expires this leg's rows
    if ((cleans[i].row.leg || 'unit') !== (o.leg || 'unit')) continue;
    const run = runs.get(cleans[i].row.run_id);
    if (run && run.end && run.end.tainted === true) continue;
    const h = gateFoldMs(run && run.start ? run.start.at : cleans[i].row.at);
    if (Number.isFinite(h)) { horizon = h; break; }
  }
  const lastCorruptPos = corrupts.length ? Math.max(...corrupts.map((c) => c.pos)) : -1;

  // steps 4-5: corrupt voiding and normalisation of every finish
  const norm = finishes.map((f) => {
    const r = f.row;
    let res = r.result === 'DESELECTED' ? 'SKIPPED' : r.result;
    let inv = false;
    if (res === 'PASS' && !gatePassInvariant(r)) { res = 'FAIL'; inv = true; }
    let ignore = null;
    if (res === 'PASS' || res === 'SKIPPED') {
      const run = runs.get(r.run_id);
      if (lastCorruptPos > f.pos) ignore = 'voided-by-corrupt';
      else if (run && run.end && run.end.tainted === true) ignore = 'tainted-run';
      else if (!(run && run.end) && live.has(r.run_id)) ignore = 'live-run';
      else if (!o.resume && (!(run && run.end) || run.end.verdict === 'GATE_INTERRUPTED')) ignore = 'interrupted-run';
    }
    return { pos: f.pos, row: r, res, inv, ignore, at: gateFoldMs(r.at) };
  });

  // step 9: FLAKY carry-over from another key of the same file (A5)
  let flakyAt = null;
  const byKey = new Map();
  for (const f of norm) {
    if (f.ignore === 'voided-by-corrupt') continue;
    if (!byKey.has(f.row.key)) byKey.set(f.row.key, []);
    byKey.get(f.row.key).push(f);
  }
  for (const [k, list] of byKey) {
    if (k === K) continue;
    let prev = null;
    for (const f of list) {
      let ev = false;
      if (f.res === 'PASS' && f.row.retried === true) ev = true;
      if (prev && ((prev.res === 'PASS' && f.res === 'FAIL') || (prev.res === 'FAIL' && f.res === 'PASS'))) ev = true;
      if (ev && Number.isFinite(f.at) && (flakyAt === null || f.at > flakyAt)) flakyAt = f.at;
      if (f.res === 'PASS' || f.res === 'FAIL') prev = f;
    }
  }
  const carry = flakyAt !== null && now < flakyAt + o.flakyCarryMs;

  // step 6: key-scoped machine
  const onKey = norm.filter((f) => f.row.key === K);
  const usable = onKey.filter((f) => f.ignore === null);
  let st = carry ? 'FLAKY' : 'NEVER_RUN';
  let n = 0;
  let carried = carry;
  let decisive = null;
  for (const f of usable) {
    if (f.res === 'PASS') {
      if (f.row.retried === true) { st = 'FLAKY'; n = 0; carried = false; }
      else if (st === 'FAIL') { st = 'FLAKY'; n = 1; carried = false; }
      else if (st === 'FLAKY') { n++; if (n >= 2) { st = 'PASS'; n = 0; } }
      else st = 'PASS';
      decisive = f;
    } else if (f.res === 'FAIL') {
      if (st === 'PASS' || st === 'FLAKY') { st = 'FLAKY'; n = 0; carried = false; } else st = 'FAIL';
      decisive = f;
    } else if (f.res === 'SKIPPED') {
      if (st !== 'FAIL' && st !== 'FLAKY') { st = 'SKIPPED'; decisive = f; }
    }
  }

  // step 7: kills and live starts on the key
  const finished = new Set(finishes.map((f) => f.row.run_id + '\0' + f.row.file + '\0' + (f.row.leg || 'unit')));
  const lastFinishOnKey = onKey.length ? Math.max(...onKey.map((f) => f.pos)) : -1;
  let kills = 0;
  let lastOpen = null;
  let lastOpenFilePos = -1;
  for (const s of starts) {
    if (finished.has(s.row.run_id + '\0' + s.row.file + '\0' + (s.row.leg || 'unit'))) continue;
    lastOpenFilePos = Math.max(lastOpenFilePos, s.pos);
    if (s.row.key !== K || s.pos <= lastFinishOnKey) continue;
    const run = runs.get(s.row.run_id);
    const running = !(run && run.end) && live.has(s.row.run_id);
    if (!running) kills++;
    if (!lastOpen || s.pos > lastOpen.pos) lastOpen = { pos: s.pos, running };
  }
  out.kills = kills;

  // step 4 (state): the latest item for the file is a corrupt line attributed to it => CORRUPT
  const lastAttributedCorrupt = corrupts.filter((c) => c.attributed).reduce((m, c) => Math.max(m, c.pos), -1);
  const lastFileEvent = Math.max(finishes.length ? Math.max(...finishes.map((f) => f.pos)) : -1, lastOpenFilePos);
  if (lastAttributedCorrupt > lastFileEvent) {
    out.state = 'CORRUPT';
    out.reason = 'voided-by-corrupt';
    return out;
  }
  if (lastOpen) {
    if (lastOpen.running) { out.state = 'RUNNING'; out.reason = 'live-run'; return out; }
    out.state = kills >= 2 ? 'SUSPECT_KILLER' : 'KILLED';
    out.reason = kills >= 2 ? 'suspect-killer' : 'killed';
    return out;
  }

  // step 8: UNSTABLE_UNDER_REUSE (file level, any key)
  let u = null;
  let uPos = -1;
  const nonCleanPass = new Set();
  for (const f of norm) {
    if (f.ignore === 'voided-by-corrupt') continue;
    if (f.res === 'PASS' && f.row.clean !== true) nonCleanPass.add(f.row.key);
    if (f.row.clean === true && f.res === 'FAIL' && nonCleanPass.has(f.row.key) && Number.isFinite(f.at)) { u = f.at; uPos = f.pos; }
  }
  if (u !== null) {
    const until = u + o.unstableMs;
    const cleanAfter = norm.filter((f) => f.pos > uPos && f.row.clean === true && (f.res === 'FAIL' || (f.ignore === null && f.res === 'PASS')));
    const last2 = cleanAfter.slice(-2);
    const cleared = now >= until && last2.length === 2 && last2.every((f) => f.res === 'PASS');
    if (!cleared) {
      out.state = 'UNSTABLE_UNDER_REUSE';
      out.unstableUntil = until;
      out.reason = 'unstable';
      return out;
    }
  }

  // step 10: no usable finish on the key
  if (usable.length === 0) {
    // A5: FLAKY is file-sticky for 7 days across a key change, even before the new key has a row (streak 0)
    if (carry) {
      const others = norm.filter((f) => f.row.key !== K);
      if (others.length) {
        const prev = others[others.length - 1].row.components || {};
        const nowC = keyNow.components || {};
        out.invalidated = GATE_COMPONENT_ORDER.filter((c) => (prev[c] === undefined ? null : prev[c]) !== (nowC[c] === undefined ? null : nowC[c]));
      }
      out.state = 'FLAKY';
      out.flakyPasses = 0;
      out.reason = 'flaky-carry';
      return out;
    }
    const ignored = onKey.filter((f) => f.ignore !== null);
    if (ignored.length) {
      out.reason = ignored[ignored.length - 1].ignore;
      return out;
    }
    const others = norm.filter((f) => f.row.key !== K);
    if (others.length) {
      const prev = others[others.length - 1].row.components || {};
      const nowC = keyNow.components || {};
      out.invalidated = GATE_COMPONENT_ORDER.filter((c) => (prev[c] === undefined ? null : prev[c]) !== (nowC[c] === undefined ? null : nowC[c]));
      out.reason = 'invalidated';
      return out;
    }
    out.reason = 'no-row';
    return out;
  }

  out.state = st;
  out.flakyPasses = st === 'FLAKY' ? n : 0;
  if (st === 'FLAKY') { out.reason = carried ? 'flaky-carry' : 'flaky'; return out; }
  if (st === 'FAIL') { out.reason = decisive && decisive.inv ? 'pass-invariant' : 'failed'; return out; }
  if (st === 'NEVER_RUN') { out.reason = 'no-row'; return out; }
  // step 11: age of a PASS or SKIPPED
  out.passRow = { run_id: decisive.row.run_id, at: decisive.row.at };
  const at = decisive.at;
  if (!Number.isFinite(at) || at > now + o.skewMs) { out.reason = 'future-timestamp'; return out; }
  if (at < now - o.ttlMs || (horizon !== null && at < horizon)) { out.state = 'EXPIRED'; out.reason = 'expired'; return out; }
  out.reuse = st;
  out.reason = st === 'PASS' ? 'ok' : 'skipped';
  return out;
}
// == end fold: pure ==

// == salt (D7) ==
function gateStoreSalt(store, opts) {
  if (!store || !store.dir) throw fail('GATE_STORE_UNAVAILABLE', 1, {});
  const log = (opts && opts.log) || ((m) => process.stderr.write(m + '\n'));
  const file = path.join(store.dir, '.salt');
  fs.mkdirSync(store.dir, { recursive: true });
  const read = () => readRegularFile(file, 4096, { noFollow: true });
  let bytes = null;
  try { bytes = read(); } catch (e) {
    if (!e || e.code !== 'ENOENT') throw e;
    writeFileOnce(file, crypto.randomBytes(32), 0o600);
    bytes = read();
  }
  if (bytes.length !== 32) {
    atomicWrite(file, crypto.randomBytes(32), { mode: 0o600 });
    log('[gate-results] salt rotated');
    bytes = read();
  }
  try {
    const st = fs.statSync(file);
    if ((st.mode & 0o777) !== 0o600) fs.chmodSync(file, 0o600);
  } catch { /* best effort */ }
  return Buffer.from(bytes);
}

// == failure side files (D8) ==
function gateStoreRedact(text, redactValues) {
  let out = String(text);
  const forms = [];
  for (const [name, value] of Object.entries(redactValues || {})) {
    if (typeof value !== 'string' || value.length < 6) continue;
    forms.push([value, name]);
    const esc = JSON.stringify(value).slice(1, -1);
    if (esc !== value) forms.push([esc, name]);
  }
  forms.sort((a, b) => b[0].length - a[0].length);
  for (const [form, name] of forms) if (out.includes(form)) out = out.split(form).join('[REDACTED:' + name + ']');
  return out;
}

function gateStoreFailureWrite(store, text, redactValues) {
  if (!store || !store.dir) throw fail('GATE_STORE_UNAVAILABLE', 1, {});
  let bytes = Buffer.from(gateStoreRedact(text, redactValues), 'utf8');
  if (bytes.length > GATE_FAILURE_CAP) {
    const marker = Buffer.from('\n[truncated]\n', 'utf8');
    bytes = Buffer.concat([Buffer.from(bytes.subarray(0, GATE_FAILURE_CAP - marker.length).toString('utf8'), 'utf8'), marker]);
  }
  const sha = sha256Bytes(bytes);
  writeFileOnce(path.join(store.dir, 'failures', sha + '.txt'), bytes, 0o644);
  return 'failures/' + sha + '.txt';
}

// == blob memo file (D9) ==
function gateStoreMemoLine(entry) {
  const r = { b: entry.b, s: entry.s, w: entry.w || {} };
  return canonicalJson({ ...r, crc: gateRowCrc(r) });
}

function gateStoreMemoRead(store, file) {
  const memo = new Map();
  if (!store || !store.dir) return memo;
  const r = gateStoreReadFile(file || path.join(store.dir, 'blobmemo.jsonl'));
  if (!r.bytes) return memo;
  for (const raw of gateStoreSplit(r.bytes)) {
    let obj;
    try { obj = JSON.parse(raw); } catch { continue; }
    if (!obj || typeof obj.b !== 'string' || typeof obj.s !== 'string' || typeof obj.crc !== 'string') continue;
    if (!/^[0-9a-f]{40,64}$/.test(obj.b) || !/^[0-9a-f]{64}$/.test(obj.s)) continue;
    const rest = { ...obj };
    delete rest.crc;
    if (gateRowCrc(rest) !== obj.crc) continue;
    const prev = memo.get(obj.b);
    memo.set(obj.b, { s: obj.s, w: { ...(prev ? prev.w : {}), ...(obj.w && typeof obj.w === 'object' ? obj.w : {}) } });
  }
  return memo;
}

function gateStoreMemoAppend(store, entries) {
  if (!store || !store.dir) return 0;
  const file = path.join(store.dir, 'blobmemo.jsonl');
  let n = 0;
  for (const e of entries || []) {
    if (!e || !/^[0-9a-f]{40,64}$/.test(e.b || '') || !/^[0-9a-f]{64}$/.test(e.s || '')) continue;
    const buf = Buffer.from(gateStoreMemoLine(e) + '\n', 'utf8');
    if (buf.length > 4096) continue;
    appendRecord(file, buf);
    n++;
  }
  return n;
}

// == live-owner lock (D10) ==
function gateStoreLockOwner(lockDir) {
  try {
    const obj = JSON.parse(readRegularFile(path.join(lockDir, 'owner.json'), 65536).toString('utf8'));
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}

function gateStoreLock(store, opts) {
  if (!store || !store.dir) return { ok: false, outcome: 'GATE_STORE_UNAVAILABLE' };
  const procStart = (opts && opts.procStart) || gateStoreProcStartDefault;
  const lockDir = path.join(store.dir, '.lock');
  fs.mkdirSync(store.dir, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.mkdirSync(lockDir);
      const nonce = crypto.randomBytes(8).toString('hex');
      let pidStart = null;
      try { pidStart = procStart(process.pid); } catch { pidStart = null; }
      const owner = { pid: process.pid, pid_start: pidStart === undefined ? null : pidStart, cwd: process.cwd(), at: new Date().toISOString(), nonce };
      atomicWrite(path.join(lockDir, 'owner.json'), Buffer.from(JSON.stringify(owner) + '\n', 'utf8'));
      return { ok: true, nonce, dir: lockDir };
    } catch (e) {
      if (!e || e.code !== 'EEXIST') throw e;
    }
    const owner = gateStoreLockOwner(lockDir);
    let dead;
    if (owner) dead = !gateStorePidAlive(owner.pid, owner.pid_start, procStart);
    else {
      let age = 0;
      try { age = Date.now() - fs.statSync(lockDir).mtimeMs; } catch { age = Infinity; }
      dead = age > GATE_STORE_LOCK_STALE_MS;
    }
    if (!dead) return { ok: false, outcome: 'COMPACTION_BUSY', owner };
    const stale = path.join(store.dir, '.lock.stale-' + (owner && owner.pid ? owner.pid : 0) + '-' + crypto.randomBytes(4).toString('hex'));
    try { fs.renameSync(lockDir, stale); } catch { /* another reclaimer won; retry mkdir */ }
    try { fs.rmSync(stale, { recursive: true, force: true }); } catch { /* best effort */ }
  }
  return { ok: false, outcome: 'COMPACTION_BUSY', owner: gateStoreLockOwner(lockDir) };
}

function gateStoreUnlock(store, lock) {
  if (!store || !store.dir || !lock || !lock.nonce) return false;
  const lockDir = path.join(store.dir, '.lock');
  const owner = gateStoreLockOwner(lockDir);
  if (!owner || owner.nonce !== lock.nonce) return false;
  const gone = path.join(store.dir, '.lock.released-' + crypto.randomBytes(4).toString('hex'));
  try { fs.renameSync(lockDir, gone); } catch { return false; }
  try { fs.rmSync(gone, { recursive: true, force: true }); } catch { /* best effort */ }
  return true;
}

// == compaction (D11, D12; CONTRACT §8 M5) ==
// Fold-preserving reduction over scan-ordered lines: drops only (1) start/finish duplicates on
// (type, run_id, file, leg, key) after the first, (2) start rows whose (run_id, file, leg) has a finish, and (3) run rows
// (run_start, run_end) of runs that own no kept row and wrote no clean row. Corrupt lines are kept verbatim. Every
// other row is kept, so fold(compact(rows)) equals fold(rows) for every key and every now (T-L1-14).
function gateStoreReduce(lines) {
  const parsed = lines.map((l) => ({ raw: l.raw, row: gateRowParse(l.raw) }));
  const finished = new Set();
  for (const p of parsed) {
    if (p.row && p.row.type === 'finish') finished.add(p.row.run_id + '\0' + p.row.file + '\0' + (p.row.leg || 'unit'));
  }
  const seen = new Set();
  const keep = parsed.map(() => true);
  const owning = new Set();
  parsed.forEach((p, i) => {
    const r = p.row;
    if (!r) return;
    if (r.type === 'start' || r.type === 'finish') {
      const k = r.type + '\0' + r.run_id + '\0' + r.file + '\0' + (r.leg || 'unit') + '\0' + r.key;
      if (seen.has(k)) { keep[i] = false; return; }
      seen.add(k);
      if (r.type === 'start' && finished.has(r.run_id + '\0' + r.file + '\0' + (r.leg || 'unit'))) { keep[i] = false; return; }
      owning.add(r.run_id);
    }
    if (r.type === 'clean') owning.add(r.run_id);
  });
  parsed.forEach((p, i) => {
    const r = p.row;
    if (r && (r.type === 'run_start' || r.type === 'run_end') && !owning.has(r.run_id)) keep[i] = false;
  });
  return parsed.filter((_, i) => keep[i]).map((p) => p.raw);
}

function gateStoreSleep(ms) {
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function gateStoreSizes(dir) {
  const out = {};
  for (const s of gateStoreSegments(dir)) {
    try { out[s.name] = fs.statSync(path.join(dir, s.name)).size; } catch { /* vanished */ }
  }
  return out;
}

// gateStoreCompact(store, {now, env, procStart, settleMs, log}) => {outcome, states, ...}
// outcome: COMPACTED | COMPACTION_BUSY | ROLLED_BACK (states lists COMPACTING, COMPACTION_ABORTED, ROLLED_BACK).
function gateStoreCompact(store, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const fault = env.DO_IT_FAULT || '';
  const now = Number.isFinite(o.now) ? o.now : Date.now();
  const log = o.log || ((m) => process.stderr.write(m + '\n'));
  const settleMs = Number.isFinite(o.settleMs) ? o.settleMs : 250;
  if (!store || !store.dir) return { outcome: 'GATE_STORE_UNAVAILABLE', states: [] };
  const states = ['COMPACTING'];
  const lock = gateStoreLock(store, o);
  if (!lock.ok) return { outcome: 'COMPACTION_BUSY', states: ['COMPACTION_BUSY'], owner: lock.owner || null };
  const dir = store.dir;
  const tmpDir = path.join(dir, 'tmp');
  const tmpBase = path.join(tmpDir, 'base-' + lock.nonce + '.jsonl');
  try {
    // 2: freeze the active file as the next segment
    const before = gateStoreReadAll(store, { withActive: false });
    let maxN = 0;
    for (const s of gateStoreSegments(dir)) maxN = Math.max(maxN, s.n);
    for (const name of Object.keys(before.absorbedOld)) {
      const m = GATE_STORE_SEG_RE.exec(name);
      if (m) maxN = Math.max(maxN, Number(m[1]));
    }
    const active = path.join(dir, GATE_STORE_ROWS);
    let st = null;
    try { st = fs.statSync(active); } catch { st = null; }
    if (st && st.size > 0) fs.renameSync(active, path.join(dir, 'results.seg-' + (maxN + 1) + '.jsonl'));
    // 3: wait until every frozen segment's size is stable across two reads settleMs apart
    let prev = gateStoreSizes(dir);
    for (let i = 0; i < 40; i++) {
      gateStoreSleep(settleMs);
      const cur = gateStoreSizes(dir);
      if (canonicalJson(cur) === canonicalJson(prev)) break;
      prev = cur;
    }
    // 4: read base + segment tails, reduce, write the temp base
    const read = gateStoreReadAll(store, { withActive: false });
    if (read.source !== 'local') throw fail('GATE_STORE_UNAVAILABLE', 1, {});
    const late = read.lines.filter((l) => l.tail && Object.prototype.hasOwnProperty.call(read.absorbedOld, l.from)).length;
    const kept = gateStoreReduce(read.lines);
    const absorbed = {};
    for (const [name, size] of Object.entries(read.segSizes)) absorbed[name] = size;
    const metaBody = { schema: GATE_STORE_BASE_SCHEMA, absorbed, at: new Date(now).toISOString() };
    const metaLine = canonicalJson({ ...metaBody, crc: gateRowCrc(metaBody) });
    const buf = Buffer.from([metaLine, ...kept].join('\n') + '\n', 'utf8');
    atomicWrite(tmpBase, buf);
    if (fault === 'compact_after_tmp') throw fail('FAULT_INJECTED', 1, { fault });
    if (fault === 'compact_steal_lock') {
      atomicWrite(path.join(dir, '.lock', 'owner.json'), Buffer.from(JSON.stringify({ pid: process.pid, pid_start: null, cwd: process.cwd(), at: new Date().toISOString(), nonce: 'stolen-' + crypto.randomBytes(4).toString('hex') }) + '\n', 'utf8'));
    }
    const owner = gateStoreLockOwner(path.join(dir, '.lock'));
    if (!owner || owner.nonce !== lock.nonce) throw fail('COMPACTION_LOCK_LOST', 1, {});
    fs.renameSync(tmpBase, path.join(dir, GATE_STORE_BASE));
    if (fault === 'compact_after_base_rename') throw fail('FAULT_INJECTED', 1, { fault });
    // 5: segments absorbed by the previous compaction are now absorbed twice over; remove them
    for (const name of Object.keys(read.absorbedOld)) {
      try { fs.unlinkSync(path.join(dir, name)); } catch { /* already gone */ }
    }
    if (late > 0) log('[gate-results] ' + late + ' late rows recovered');
    // 6: release. The quarantine view (views/flaky.json, do-it-gate-flaky-view/1) has one writer, `gate run`
    // (gateVerdictWriteView); compaction never folds rows into a second format (CP F-V2-3).
    gateStoreUnlock(store, lock);
    states.push('COMPACTED');
    return { outcome: 'COMPACTED', states, kept: kept.length, read: read.lines.length, late };
  } catch (e) {
    states.push('COMPACTION_ABORTED');
    try { fs.rmSync(tmpBase, { force: true }); } catch { /* best effort */ }
    for (const d of [dir, tmpDir]) {
      let names = [];
      try { names = fs.readdirSync(d); } catch { names = []; }
      for (const n of names) if (/\.tmp-\d+-[0-9a-f]{8}$/.test(n)) { try { fs.unlinkSync(path.join(d, n)); } catch { /* best effort */ } }
    }
    gateStoreUnlock(store, lock);
    states.push('ROLLED_BACK');
    return { outcome: 'ROLLED_BACK', states, error: e && (e.outcome || e.code || e.message) };
  }
}

// ---- gate-run.mjs ----
// `do-it gate run` (resumable test gates, epics V1 and V2; PRD-2 D1-D3, D11-D14, D16, D20; CONTRACT §3, §8 M2,
// §11 A1, A4, A7-A9, A14). Run-free: never selects a do-it run and needs no .do-it/ directory.
// M2: QUEUED -> ADMITTED -> SELECTING -> RUNNING -> COMPOSING -> PASSED | FAILED; RUNNING -> INTERRUPTED.

const GATE_RUN_EXIT = { GATE_PASS_COMPOSED: 0, GATE_PASS_FRESH: 0, GATE_FAIL: 1, GATE_INTERRUPTED: 3, GATE_WAIT_TIMEOUT: 3, GATE_QUEUE_REJECTED: 1 };
const GATE_RUN_STATE = { GATE_PASS_COMPOSED: 'PASSED', GATE_PASS_FRESH: 'PASSED', GATE_FAIL: 'FAILED', GATE_INTERRUPTED: 'INTERRUPTED', GATE_WAIT_TIMEOUT: 'WAIT_TIMEOUT', GATE_QUEUE_REJECTED: 'REJECTED' };

// == where the bundle and the adapters live ==
function gateRunBundlePath() {
  const self = fileURLToPath(import.meta.url);
  if (typeof EMBEDDED_SCHEMAS !== 'undefined') return self;
  return path.join(path.dirname(self), '..', 'do-it.mjs');
}

// DO_IT_GATE_ADAPTERS (test switch, A11) replaces the built-in directory; else beside the bundle (plugin
// scripts/../gates/adapters, repo core/spine/../gates/adapters) or beside the sources (src/../../gates/adapters).
function gateRunAdaptersDir(ctx) {
  if (ctx.env.DO_IT_GATE_ADAPTERS) return path.resolve(ctx.cwd, ctx.env.DO_IT_GATE_ADAPTERS);
  const self = fileURLToPath(import.meta.url);
  if (typeof EMBEDDED_SCHEMAS !== 'undefined') return path.join(path.dirname(self), '..', 'gates', 'adapters');
  return path.join(path.dirname(self), '..', '..', 'gates', 'adapters');
}

// Descriptor `{adaptersDir}/{runner}/adapter.json` (A2): {runner, files[], command[], inject[], solo[], version}.
// A missing descriptor, an unreadable one or an absent declared file is "no adapter" (CONTRACT §6).
function gateRunDescriptor(ctx, runner) {
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(runner)) return { missing: 'runner name' };
  const root = gateRunAdaptersDir(ctx);
  const dir = path.join(root, runner);
  let desc;
  try { desc = readJsonRegular(path.join(dir, 'adapter.json'), 1024 * 1024); } catch { return { missing: 'descriptor unreadable', root }; }
  if (!desc || typeof desc !== 'object') return { missing: 'no descriptor', root };
  for (const f of Array.isArray(desc.files) ? desc.files : []) {
    if (typeof f !== 'string' || f.includes('..') || !fs.existsSync(path.join(dir, f))) return { missing: 'adapter file absent: ' + f, root };
  }
  return { root, dir, desc };
}

function gateRunSubst(list, dir) {
  return (Array.isArray(list) ? list : []).map((a) => String(a).split('{adapter}').join(dir).split('{node}').join(process.execPath));
}

// Descriptor `env` (A2): {NAME: value} added to the runner's environment, `{adapter}` and `{node}` substituted; a PATH-like
// name (PYTHONPATH, NODE_PATH, PATH) is prepended to the inherited value. => object of strings.
function gateRunDescEnv(found, base) {
  const out = {};
  const raw = found && found.desc && found.desc.env;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(k) || typeof v !== 'string') continue;
    const val = gateRunSubst([v], found.dir)[0];
    const prev = base && typeof base[k] === 'string' && base[k] !== '' ? base[k] : '';
    out[k] = /PATH$/.test(k) && prev ? val + path.delimiter + prev : val;
  }
  return out;
}

// The command: a passthrough whose first token is not an option is the whole command; otherwise the descriptor's
// command comes first. The descriptor's inject argv is appended (selection hook, reporter, manifest channel).
function gateRunCommand(found, passthrough, extra) {
  const p = passthrough || [];
  const base = p.length && !String(p[0]).startsWith('-') ? p.slice() : [...gateRunSubst(found.desc.command, found.dir), ...p];
  return [...base, ...gateRunSubst(found.desc.inject, found.dir), ...(extra || [])];
}

// == run ids (D13) ==
function gateRunNewId(taken) {
  for (let i = 0; i < 16; i++) {
    const d = new Date().toISOString();
    const id = 'g-' + d.slice(0, 4) + d.slice(5, 7) + d.slice(8, 10) + 'T' + d.slice(11, 13) + d.slice(14, 16) + d.slice(17, 19) + 'Z-' + crypto.randomBytes(2).toString('hex');
    if (!taken || !taken.has(id)) return id;
  }
  throw fail('INTERNAL_ERROR', 1, { message: 'no free gate run id after 16 draws' });
}

// == git: dirty tree (D11, R11, G-9) ==
function gateRunGit(repo, args, env) {
  try {
    return cp.execFileSync('git', args, { cwd: repo, env: { ...env, GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
  } catch {
    return null;
  }
}

function gateRunPorcelain(repo, env) {
  const out = gateRunGit(repo, ['status', '--porcelain=v1', '--untracked-files=normal', '-z'], env);
  if (out === null) return null;
  const parts = out.toString('utf8').split('\0');
  const paths = [];
  for (let i = 0; i < parts.length; i++) {
    const rec = parts[i];
    if (rec.length < 4) continue;
    const xy = rec.slice(0, 2);
    paths.push(rec.slice(3));
    if (xy[0] === 'R' || xy[0] === 'C') { if (parts[i + 1]) paths.push(parts[i + 1]); i++; }
  }
  return paths;
}

function gateRunHead(repo, env) {
  const out = gateRunGit(repo, ['rev-parse', '--verify', '-q', 'HEAD'], env);
  const s = out ? out.toString('utf8').trim() : '';
  return /^[0-9a-f]{40,64}$/.test(s) ? s : null;
}

function gateRunRelevant(paths, relevant) {
  if (paths === null) return true;
  const hit = (p) => {
    if (p.startsWith('.do-it/')) return false;
    if (!relevant) return true;
    if (relevant.has(p)) return true;
    if (p.endsWith('/')) { for (const r of relevant) if (r.startsWith(p)) return true; }
    return false;
  };
  return paths.some(hit);
}

// == running the runner ==
// stdout of the runner goes to our stderr: stdout carries exactly one verdict line (D8).
function gateRunSpawn(argv, opts, sig) {
  return new Promise((resolve) => {
    let child;
    let done = false;
    const finish = (r) => { if (!done) { done = true; sig.child = null; resolve(r); } };
    try {
      child = cp.spawn(argv[0], argv.slice(1), { cwd: opts.cwd, env: opts.env, stdio: ['ignore', 2, 2] });
    } catch (e) {
      finish({ exit: 127, signal: null, startError: (e && e.code) || 'error' });
      return;
    }
    sig.child = child;
    child.on('error', (e) => {
      if (child.pid === undefined || (e && (e.code === 'ENOENT' || e.code === 'EACCES'))) finish({ exit: 127, signal: null, startError: (e && e.code) || 'error' });
    });
    child.on('exit', (code, signal) => finish({ exit: code, signal: signal || null, startError: null }));
  });
}

// Pre-run selection for a runner with no selection hook (descriptor `select`, A1/A3): the helper runs with the runner's own
// arguments after `--`, prints one file per line; its lines become the runner's file filters. Exit non-zero means "run
// unfiltered" (fail toward running, never toward skipping); a zero exit with no output means every file is reused.
// => {filters: [file] | null, allReused: bool}
function gateRunSelectSpawn(argv, opts, sig) {
  return new Promise((resolve) => {
    let out = '';
    let child;
    let done = false;
    const finish = (code) => { if (!done) { done = true; sig.child = null; resolve({ code, out }); } };
    try {
      child = cp.spawn(argv[0], argv.slice(1), { cwd: opts.cwd, env: opts.env, stdio: ['ignore', 'pipe', 2] });
    } catch {
      finish(127);
      return;
    }
    sig.child = child;
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', () => finish(127));
    child.on('close', (code, signal) => finish(signal ? 1 : code));
  });
}

async function gateRunSelect(found, passthrough, opts, sig) {
  const sel = gateRunSubst(found.desc.select, found.dir);
  if (!sel.length) return { filters: null, allReused: false };
  const r = await gateRunSelectSpawn([...sel, '--cwd', opts.cwd, '--', ...passthrough], opts, sig);
  if (r.code !== 0) return { filters: null, allReused: false };
  const filters = r.out.split('\n').map((x) => x.trim()).filter(Boolean);
  return { filters, allReused: filters.length === 0 };
}

// SIGINT/SIGTERM/SIGHUP while the runner runs: forward to it and record the run as INTERRUPTED (M2).
function gateRunTrap() {
  const sig = { child: null, got: null, handlers: [] };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    const h = () => {
      sig.got = sig.got || s;
      if (sig.child) { try { sig.child.kill(s); } catch { /* gone */ } }
    };
    process.on(s, h);
    sig.handlers.push([s, h]);
  }
  sig.untrap = () => { for (const [s, h] of sig.handlers) process.removeListener(s, h); sig.handlers = []; };
  return sig;
}

// manifest.json (A1, F1's builder and schema). A descriptor-registered runner outside the schema's runner enum (the
// test stub) is validated under the nearest listed name and written with its own name (proposed amendment V1-b).
function gateRunWriteManifest(runDir, manifest) {
  const schema = loadSchemaFile('gate-manifest.1.schema.json');
  const enumOk = schema.properties && schema.properties.runner && Array.isArray(schema.properties.runner.enum) ? schema.properties.runner.enum : [];
  const probe = enumOk.includes(manifest.runner) ? manifest : { ...manifest, runner: enumOk[0] };
  const errors = validateSchema(schema, probe);
  if (errors.length) throw fail('GATE_MANIFEST_INVALID', 1, { errors: errors.map((e) => e.pointer + ' ' + e.message) });
  atomicWriteJson(path.join(runDir, 'manifest.json'), manifest, { cap: BULK_READ_CAP });
}

function gateRunMinimalManifest(spine, run) {
  return {
    schema: 'rtg-manifest/1', run_id: run.run_id, scope: run.scope, leg: run.leg, clean: !!run.clean, runner: run.runner,
    lines: [], components: {}, hashes: {}, wide_patterns: { node: '', python: '' }, wide_hits: [], wide_all: true,
    tree: sha256Bytes('rtg-tree/2\n'), dirty: [], never: run.never || [], env_names: [], env_files: [], platform_expect: null,
    store_dir: run.store_dir, reason: (spine && spine.reason) || 'fingerprint-error',
  };
}

function gateRunReadKeys(runDir) {
  const r = gateVerdictReadJson(path.join(runDir, 'keys.json'), BULK_READ_CAP);
  const v = r.value;
  if (!v || typeof v !== 'object' || !Array.isArray(v.files)) return null;
  return v;
}

// == sweep of run directories left by a killed gate run (SIGKILL leaves no chance to remove them) ==
// Removes {tmpdir}/do-it-gate-{run_id}/ only when spine.json names an owner that is provably gone: the pid answers
// ESRCH, or it answers but its start time differs from the recorded one. Unsure (no owner, unreadable, EPERM, no
// start time to compare) keeps the directory.
function gateRunSweep(ownRunId) {
  const root = path.dirname(gateFpRunDir('g-00000000T000000Z-0000'));
  let names = [];
  try { names = fs.readdirSync(root); } catch { return 0; }
  let removed = 0;
  for (const n of names) {
    const m = /^do-it-gate-(g-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4})$/.exec(n);
    if (!m || m[1] === ownRunId) continue;
    const dir = path.join(root, n);
    const sp = gateVerdictReadJson(path.join(dir, 'spine.json'), BULK_READ_CAP).value;
    const owner = sp && sp.owner;
    if (!owner || !Number.isInteger(owner.pid) || owner.pid <= 0) continue;
    let dead = false;
    try {
      process.kill(owner.pid, 0);
    } catch (e) {
      dead = !!e && e.code === 'ESRCH';
    }
    if (!dead && typeof owner.pid_start === 'string' && owner.pid_start) {
      let now = null;
      try { now = gateProcStart(owner.pid); } catch { now = null; }
      if (typeof now === 'string' && now && now !== owner.pid_start) dead = true;
    }
    if (!dead) continue;
    gateVerdictRemoveDir(dir);
    removed++;
  }
  return removed;
}

// == validation of the command line (D1, A7, A9) ==
function gateRunArgs(ctx, args) {
  const f = args.flags;
  const inherited = ctx.env.DO_IT_GATE_SCOPE === 'nightly';
  const warnings = [];
  if (f.resume === true && f.clean === true) throw fail('USAGE', 1, { message: 'gate run: --resume and --clean exclude each other' });
  if (typeof f.runner !== 'string' || !f.runner) throw fail('USAGE', 1, { message: 'gate run requires --runner R' });
  let scope = f.scope;
  if (scope !== undefined && (typeof scope !== 'string' || !GATE_VERDICT_SCOPES.includes(scope))) throw fail('USAGE', 1, { message: 'gate run: --scope must be one of ' + GATE_VERDICT_SCOPES.join(', ') });
  if (scope === undefined && !inherited) throw fail('USAGE', 1, { message: 'gate run requires --scope S (' + GATE_VERDICT_SCOPES.join(', ') + ')' });
  const leg = f.leg === undefined ? 'unit' : f.leg;
  if (typeof leg !== 'string' || !/^[A-Za-z0-9_.:-]+$/.test(leg)) throw fail('USAGE', 1, { message: 'gate run: --leg must match [A-Za-z0-9_.:-]+' });
  if (!inherited && scope === 'nightly' && f.resume === true) throw fail('USAGE', 1, { message: 'gate run: a nightly run is clean; --resume is refused' });
  let clean = f.clean === true || scope === 'nightly';
  let resume = f.resume === true;
  if (inherited) {
    // A9: an inherited DO_IT_GATE_SCOPE=nightly runs clean whatever the flags (G-5)
    scope = 'nightly';
    if (f.clean !== true) warnings.push('DO_IT_GATE_SCOPE=nightly: running clean; add --clean to the gates.nightly command');
    clean = true;
    resume = false;
  }
  return { scope, leg, runner: f.runner, clean, resume, warnings, passthrough: Array.isArray(args.passthrough) ? args.passthrough.map(String) : [] };
}

// == entry ==
async function gateRunCmd(ctx, args) {
  const a = gateRunArgs(ctx, args);
  const settings = loadSettings(ctx, args.sets);
  const gates = gateRunInert(settings, settings.values.gates || {}, a.warnings);
  const found = gateRunDescriptor(ctx, a.runner);
  const label = path.basename(ctx.repo || ctx.cwd) + ':' + a.scope + ':' + a.leg;
  // QUEUED -> ADMITTED (D3, G-10): inherited from a live holder above us, else self-admission in process
  let admission = 'inherited';
  let admitted = null;
  if (!gateQueueHeldBySelf(ctx)) {
    admission = 'self';
    const said = [];
    const qctx = {
      ...ctx,
      stderrWrite: (s) => {
        process.stderr.write(s);
        const line = String(s).replace(/\n+$/, '');
        if (/^\[(WAIT-TIMEOUT|REJECTED)\]/.test(line)) said.push(line);
      },
    };
    const res = await gateQueueAdmit(qctx, { peakMb: gates.peak_mb == null ? null : gates.peak_mb, label, timeoutS: null });
    if (res.outcome !== 'GATE_QUEUE_ADMITTED') {
      const outcome = res.outcome;
      return {
        outcome, exit: typeof res.exit === 'number' ? res.exit : (GATE_RUN_EXIT[outcome] === undefined ? 1 : GATE_RUN_EXIT[outcome]),
        state: GATE_RUN_STATE[outcome] || outcome, scope: a.scope, leg: a.leg, admission, say: said, line: said[0] || null,
        warnings: a.warnings, queue: { seq: res.seq === undefined ? null : res.seq, waited_s: res.waited_s === undefined ? null : res.waited_s },
      };
    }
    admitted = res;
  }
  let result;
  try {
    result = await gateRunAdmitted(ctx, a, gates, found, admission);
  } finally {
    if (admitted) { try { admitted.release(result ? result.exit : 1); } catch { /* the holder file is reclaimed by liveness */ } }
  }
  return result;
}

// A33: `gates.inert` is honoured from the project (workspace) settings and a run flag, never from the global layer: an
// inert declaration is a per-repository assertion that no test reads those files, and a global one would silently
// narrow every repository. A declared list is named on every run, so it is never on by accident.
function gateRunInert(settings, gates, warnings) {
  const entry = (settings.entries || []).find((e) => e.key === 'gates.inert');
  const list = Array.isArray(gates.inert) ? gates.inert.map(String) : [];
  if (entry && entry.source === 'global' && list.length) {
    warnings.push('gates.inert ignored: set it in the project settings, not the global layer');
    return { ...gates, inert: [] };
  }
  if (list.length) warnings.push('gates.inert: ' + list.length + ' pattern(s) declared inert (owner assertion that no test reads them): ' + list.join(', '));
  return { ...gates, inert: list };
}

// CONTRACT §6, D12: no adapter means the runner runs unchanged, no rows at all, files not counted.
async function gateRunNoAdapter(ctx, a, admission, why) {
  if (!a.passthrough.length) throw fail('USAGE', 1, { message: 'gate run --runner ' + a.runner + ': no adapter (' + why + '); give the runner command after --' });
  const runId = gateRunNewId(null);
  const sig = gateRunTrap();
  let r;
  try { r = await gateRunSpawn(a.passthrough, { cwd: ctx.cwd, env: ctx.env }, sig); } finally { sig.untrap(); }
  const tail = ' · 0 reused from 0 runs (oldest none) · files not counted · reuse unavailable: no adapter] run=' + runId;
  let outcome;
  let line;
  if (r.startError) { outcome = 'GATE_FAIL'; line = '[FAIL ' + a.scope + ': runner did not start: exit 127' + tail; } else if (r.signal || sig.got) { outcome = 'GATE_INTERRUPTED'; line = '[FAIL ' + a.scope + ': interrupted (' + (r.signal || sig.got) + ')' + tail; } else if (r.exit === 0) { outcome = 'GATE_PASS_FRESH'; line = '[FRESH ' + a.scope + ': runner exit 0' + tail; } else { outcome = 'GATE_FAIL'; line = '[FAIL ' + a.scope + ': runner exited ' + r.exit + tail; }
  return {
    outcome, exit: GATE_RUN_EXIT[outcome], state: GATE_RUN_STATE[outcome], scope: a.scope, leg: a.leg, run_id: runId, line, say: [line],
    adapter: null, reuse: 'unavailable: no adapter (' + why + ')', runner_exit: r.exit, admission, warnings: a.warnings,
  };
}

async function gateRunAdmitted(ctx, a, gates, found, admission) {
  if (found.missing) return gateRunNoAdapter(ctx, a, admission, found.missing);
  const store = gateStoreOpen({ cwd: ctx.cwd, env: ctx.env });
  if (!store) return gateRunNoAdapter(ctx, a, admission, 'no git repository');
  const warnings = a.warnings.slice();
  fs.mkdirSync(store.dir, { recursive: true });
  const repo = ctx.repo;
  // SELECTING. A clean run reads no rows before COMPOSING (G-5, D16).
  let scan0 = null;
  if (!a.clean) {
    scan0 = gateStoreScan(store);
    if (scan0.source === 'unavailable') warnings.push('store unreadable: reuse disabled');
  }
  const taken = new Set(((scan0 && scan0.items) || []).filter((it) => it.ok && it.row.type === 'run_start').map((it) => it.row.run_id));
  const runId = gateRunNewId(taken);
  const reuse = gates.reuse || {};
  const spine = gateFpSpine({ repo, runner: a.runner, store, env: ctx.env, reuse, inert: gates.inert || [], adaptersDir: found.root, argv: a.passthrough, log: (m) => process.stderr.write(m + '\n') });
  if (spine.reason) warnings.push('reuse unavailable: ' + spine.reason);
  const spineComp = spine.table ? gateVerdictSpineComponents(spine) : {};
  try { if (spine.table) gateFpComponentsWrite(store, spine); } catch { /* --why detail only */ }
  const porcelain0 = gateRunPorcelain(repo, ctx.env);
  const head = gateRunHead(repo, ctx.env);
  const dirty0 = gateRunRelevant(porcelain0, null);
  let swept = 0;
  if (!ctx.env.DO_IT_GATE_KEEP_RUN_DIR) { try { swept = gateRunSweep(runId); } catch { swept = 0; } }
  let pidStart = null;
  try { pidStart = gateProcStart(process.pid); } catch { pidStart = null; }
  const runDir = gateFpRunDir(runId);
  fs.mkdirSync(runDir, { recursive: true });
  const run = {
    owner: { pid: process.pid, pid_start: typeof pidStart === 'string' ? pidStart : null },
    schema: 'do-it-gate-spine-run/1', run_id: runId, phase: 'main', scope: a.scope, leg: a.leg, clean: a.clean, resume: a.resume,
    runner: a.runner, runner_version: typeof found.desc.version === 'string' ? found.desc.version : null, argv: a.passthrough,
    store_dir: store.dir, repo, solo: [], spine: spine.table ? gateVerdictSpineDump(spine) : { reason: spine.reason || 'fingerprint-error', never: [] },
  };
  let manifest;
  try {
    manifest = spine.table ? gateFpManifestBuild(spine, { run_id: runId, scope: a.scope, leg: a.leg, clean: a.clean, argv: a.passthrough, store_dir: store.dir }) : gateRunMinimalManifest(spine, run);
    manifest.runner = a.runner;
    gateRunWriteManifest(runDir, manifest);
  } catch (e) {
    manifest = gateRunMinimalManifest(spine, run);
    gateRunWriteManifest(runDir, manifest);
    warnings.push('reuse unavailable: manifest ' + ((e && (e.outcome || e.code)) || 'error'));
  }
  atomicWriteJson(path.join(runDir, 'spine.json'), run, { cap: BULK_READ_CAP });
  try {
    gateStoreAppend(store, {
      type: 'run_start', run_id: runId, at: new Date().toISOString(), leg: a.leg, scope: a.scope, clean: a.clean, tree_dirty: dirty0,
      pid: process.pid, pid_start: pidStart === undefined ? null : pidStart, components: spineComp,
    });
  } catch (e) {
    warnings.push('run_start not recorded: ' + ((e && (e.outcome || e.code)) || 'error'));
  }
  // RUNNING: one runner invocation (A1), then the suspect-killer solo passes (D14)
  const env = {
    ...ctx.env,
    ...gateRunDescEnv(found, ctx.env),
    DO_IT_GATE_MANIFEST: path.join(runDir, 'manifest.json'),
    DO_IT_GATE_DECIDE: JSON.stringify([process.execPath, gateRunBundlePath(), 'gate', 'decide']),
  };
  const sig = gateRunTrap();
  let main;
  let decision = null;
  let keysRaw = null;
  const soloKilled = new Set();
  let report = null;
  let filters = null;
  let allReused = false;
  try {
    if (Array.isArray(found.desc.select) && found.desc.select.length) {
      const picked = await gateRunSelect(found, a.passthrough, { cwd: ctx.cwd, env }, sig);
      filters = picked.filters;
      allReused = picked.allReused && !sig.got;
    }
    if (allReused) {
      // every file reused: no runner starts (vitest with no filter would run everything); an honest report stands in for it
      main = { exit: 0, signal: null, startError: null };
      try {
        atomicWriteJson(path.join(runDir, 'runner-report.json'), {
          schema: 'rtg-runner-report/1', run_id: runId, tainted: false, reason: null, reasons: [], interrupted: false, unhandled_errors: 0,
          force_exited_workers: 0, open_handles: 0, sent: 0, received: 0, files_received: 0, files_seen: 0, all_reused: true,
        }, { cap: BULK_READ_CAP });
      } catch { /* compose then reports the missing report as taint */ }
    } else if (sig.got) {
      main = { exit: null, signal: sig.got, startError: null };
    } else {
      main = await gateRunSpawn(gateRunCommand(found, a.passthrough, filters || []), { cwd: ctx.cwd, env }, sig);
    }
    decision = gateVerdictReadJson(path.join(runDir, 'decision.json'), BULK_READ_CAP).value || null;
    if (decision && (decision.run_id !== runId || !Array.isArray(decision.files))) decision = null;
    keysRaw = gateRunReadKeys(runDir);
    report = gateVerdictReadJson(path.join(runDir, 'runner-report.json')).value || null;
    const interruptedMain = !!(main.signal || sig.got);
    const solo = decision ? decision.files.filter((d) => d.decision === 'solo').map((d) => d.file) : [];
    if (!interruptedMain && !main.startError) {
      for (const file of solo) {
        run.phase = 'solo';
        run.solo = [file];
        atomicWriteJson(path.join(runDir, 'spine.json'), run, { cap: BULK_READ_CAP });
        for (const n of ['run-list.json', 'decision.json']) { try { fs.unlinkSync(path.join(runDir, n)); } catch { /* absent */ } }
        const r = await gateRunSpawn(gateRunCommand(found, a.passthrough, gateRunSubst(found.desc.solo, found.dir)), { cwd: ctx.cwd, env }, sig);
        if (r.signal && !sig.got) soloKilled.add(file);
        if (sig.got) break;
      }
    }
  } finally {
    sig.untrap();
  }
  if (!decision) warnings.push('reuse unavailable: decide failed');
  // COMPOSING: re-read the store (never trust the pre-run decision as the record)
  const now = Date.now();
  const scan1 = gateStoreScan(store);
  let readable = scan1.source !== 'unavailable';
  let ownItems;
  if (readable) ownItems = scan1.items.filter((it) => it.ok && it.row.run_id === runId);
  else ownItems = gateVerdictMirrorRows(path.join(runDir, 'rows.jsonl')).filter((it) => it.row.run_id === runId);
  const fresh = new Map();
  const freshStarts = new Set();
  for (const it of ownItems) {
    const r = it.row;
    if ((r.leg || 'unit') !== a.leg) continue;
    if (r.type === 'finish' && !fresh.has(r.file)) fresh.set(r.file, r);
    if (r.type === 'start') freshStarts.add(r.file);
  }
  const otherItems = readable && !a.clean ? scan1.items.filter((it) => !(it.ok && it.row.run_id === runId)) : [];
  let liveRuns = new Set();
  if (readable && !a.clean) { liveRuns = gateStoreLiveRuns(otherItems); liveRuns.delete(runId); }
  const interrupted = !!(main.signal || sig.got);
  const keysFiles = keysRaw ? keysRaw.files.map((x) => (typeof x === 'string' ? x : x && x.file)).filter((x) => typeof x === 'string') : [];
  const v = gateVerdictCompose({
    runId, leg: a.leg, scope: a.scope, decision, keysFiles, fresh, freshStarts, soloKilled,
    runnerExit: main.exit, runnerSignal: main.signal, startFailed: !!main.startError, interrupted,
    report, reportExpected: true, items: otherItems, resume: a.resume, liveRuns, spineComp, now,
  });
  // dirty tree (D11): relevant paths changed before or after, or a fresh row keyed differently than decided
  const porcelain1 = gateRunPorcelain(repo, ctx.env);
  let relevant = null;
  if (keysRaw) {
    relevant = new Set(v.files.map((e) => e.file));
    for (const x of keysRaw.files) {
      if (!x || typeof x !== 'object') continue;
      for (const d of Array.isArray(x.deps) ? x.deps : []) relevant.add(typeof d === 'string' ? d : Array.isArray(d) ? String(d[0]) : d && d.path ? String(d.path) : '');
    }
    for (const l of (spine.core && spine.core.lines) || []) if (l[0] === 'c') relevant.add(l[1]);
  }
  let dirty = gateRunRelevant(porcelain0, relevant) || gateRunRelevant(porcelain1, relevant);
  if (decision) {
    for (const d of decision.files) {
      const row = fresh.get(d.file);
      if (row && d.key_now && row.key !== d.key_now) dirty = true;
    }
  }
  // V2: post-run folds for flaky-excluded, unstable[] (clean runs) and prior FAILs on the same key
  let after = { flaky: [], unstable: [], prior: new Map() };
  if (readable && decision) {
    after = gateVerdictAfter(scan1.items, { runId, leg: a.leg, now, tainted: v.tainted, outcome: v.outcome, liveRuns, decisionFiles: decision.files });
  } else if (a.clean && !readable) warnings.push('unstable check skipped: store unreadable');
  const listed = new Set(v.files.map((e) => e.file));
  const flakyExcluded = after.flaky.filter((f) => listed.has(f)).length;
  const verdict = { ...v, run_id: runId, scope: a.scope, flaky_excluded: flakyExcluded, dirty, head_sha: head };
  const line = gateVerdictLine(verdict);
  const outcome = v.outcome;
  // run_end (D13): if it cannot be recorded the verdict still stands; the run then has no run_end, so its rows are
  // reused only under --resume (compensation by eligibility, never by rewriting rows)
  try {
    if (ctx.env.DO_IT_FAULT === 'gate_run_end') throw fail('FAULT_INJECTED', 1, { fault: 'gate_run_end' });
    gateStoreAppend(store, {
      type: 'run_end', run_id: runId, at: new Date().toISOString(), leg: a.leg, scope: a.scope, clean: a.clean, tree_dirty: dirty,
      tainted: v.tainted, reason: v.taint_reason, verdict: outcome,
    });
  } catch {
    warnings.push('run_end not recorded');
  }
  // a completed, untainted clean run marks the TTL horizon (R9, A4); an interrupted or tainted one does not
  if (a.clean && !v.tainted && outcome !== 'GATE_INTERRUPTED') {
    try { gateStoreAppend(store, { type: 'clean', run_id: runId, at: new Date().toISOString(), leg: a.leg, scope: a.scope }); } catch { warnings.push('clean row not recorded'); }
  }
  // the quarantine view is derived; it is never read for a decision (D22)
  if (readable) {
    try { gateVerdictWriteView(store, gateStoreScan(store).items, Date.now()); } catch { /* derived */ }
  }
  // DO_IT_GATE_KEEP_RUN_DIR: do-it-internal test switch (A11 family) that keeps the run directory for decide-parity checks
  if (!ctx.env.DO_IT_GATE_KEEP_RUN_DIR) gateVerdictRemoveDir(runDir);
  const failedFiles = v.failed_files.map((x) => ({ ...x, prior_fail_on_same_key: !!after.prior.get(x.file) }));
  return {
    outcome, exit: GATE_RUN_EXIT[outcome], state: GATE_RUN_STATE[outcome], scope: a.scope, leg: a.leg, run_id: runId, line, say: [line], all_reused: allReused,
    passed: v.counts.passed, total: v.counts.total, reused: v.counts.reused, ran_now: v.counts.ran, skipped: v.counts.skipped,
    flaky_excluded: flakyExcluded, source_runs: v.source_runs, oldest_reused_at: v.oldest_reused_at, resumed_from: v.resumed_from,
    failed_files: failedFiles, unstable: a.clean ? after.unstable : [], tainted: v.tainted, taint_reason: v.taint_reason,
    tree: { dirty, commit: dirty ? null : head }, admission, clean: a.clean, resume: a.resume, store: store.dir,
    runner_exit: main.exit, runner_signal: main.signal, adapter: a.runner, run_dir: ctx.env.DO_IT_GATE_KEEP_RUN_DIR ? runDir : null, swept_run_dirs: swept, warnings,
  };
}

// ---- gate-schedule.mjs ----
// The push and nightly stages and the schedule printer (resumable test gates, epic S2; PRD-5 PD15, PD17;
// CONTRACT §3, §11 A7, A9). Both stages are run-free and run their command only through the gate queue (G-10).

const GATE_NIGHTLY_LABEL = 'com.devotts.do-it.nightly';
const GATE_NIGHTLY_CRON = '0 3 * * *';
const GATE_NIGHTLY_CLEAN_WARNING = '[warn] nightly: gate command has no --clean; a nightly is meant to run clean';

function gateSchedRepoName(ctx) {
  return path.basename(ctx.git && ctx.git.top ? ctx.git.top : ctx.cwd);
}

function gateSchedFlags(args, label, peakMb) {
  const flags = { label };
  if (peakMb !== null && peakMb !== undefined) flags['peak-mb'] = peakMb;
  if (args.flags['peak-mb'] !== undefined) flags['peak-mb'] = args.flags['peak-mb'];
  if (args.flags['timeout-s'] !== undefined) flags['timeout-s'] = args.flags['timeout-s'];
  return flags;
}

async function gateSchedRun(ctx, args, stage, flags, command) {
  const r = await gateQueueCmd(ctx, { positionals: args.positionals, flags, sets: args.sets, passthrough: gateQueueShellArgv(command) });
  return { ...r, stage };
}

// `do-it gate push` (A7, PD17): gates.on_push under the queue, or the visible skip line, exit 0 (G-13). No scope marker.
async function gatePushCmd(ctx, args) {
  const values = loadSettings(ctx, args.sets).values;
  const stage = gatesStage(values, 'on_push');
  if (!stage.declared) return { outcome: 'GATE_SKIP_NO_GATE', exit: 0, stage: 'on_push', line: stage.line, say: [stage.line] };
  const label = typeof args.flags.label === 'string' ? args.flags.label : 'push:' + gateSchedRepoName(ctx);
  return gateSchedRun(ctx, args, 'on_push', gateSchedFlags(args, label, values.gates.peak_mb), stage.command);
}

// `do-it gate nightly` (A9, PD15): gates.nightly under the queue in the checkout. DO_IT_GATE_SCOPE=nightly is set on
// the child (a caller's own value is overwritten), so a `gate run` inside it runs clean.
async function gateNightlyCmd(ctx, args) {
  const values = loadSettings(ctx, args.sets).values;
  const stage = gatesStage(values, 'nightly');
  if (!stage.declared) return { outcome: 'GATE_SKIP_NO_GATE', exit: 0, stage: 'nightly', line: stage.line, say: [stage.line] };
  const warnings = [];
  if (!/(^|\s)--clean(\s|$)/.test(stage.command)) {
    warnings.push(GATE_NIGHTLY_CLEAN_WARNING);
    process.stderr.write(GATE_NIGHTLY_CLEAN_WARNING + '\n');
  }
  const child = { ...ctx, env: { ...ctx.env, DO_IT_GATE_SCOPE: 'nightly' } };
  const r = await gateSchedRun(child, args, 'nightly', gateSchedFlags(args, 'nightly:' + gateSchedRepoName(ctx), values.gates.peak_mb), stage.command);
  if (warnings.length) { r.warnings = warnings; r.say = [...warnings, ...(r.say || [])]; }
  return r;
}

function gateSchedXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function gateSchedShell(s) {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(s) ? s : "'" + String(s).replace(/'/g, "'\\''") + "'";
}

// `do-it gate schedule --print` (R15): text only. It writes no file and runs no `launchctl` or `crontab`.
function gateScheduleCmd(ctx, args) {
  if (!args.flags.print) throw fail('USAGE', 1, { message: 'usage: do-it gate schedule --print (it prints the schedule text and never installs it)' });
  const repo = ctx.git && ctx.git.top ? ctx.git.top : ctx.cwd;
  const bundle = gateRunBundlePath();
  const node = process.execPath;
  const plistName = GATE_NIGHTLY_LABEL + '.plist';
  const plist = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>Label</key><string>' + GATE_NIGHTLY_LABEL + '</string>',
    '  <key>ProgramArguments</key>',
    '  <array>',
    '    <string>' + gateSchedXml(node) + '</string>',
    '    <string>' + gateSchedXml(bundle) + '</string>',
    '    <string>gate</string>',
    '    <string>nightly</string>',
    '  </array>',
    '  <key>WorkingDirectory</key><string>' + gateSchedXml(repo) + '</string>',
    '  <key>StartCalendarInterval</key>',
    '  <dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>0</integer></dict>',
    '</dict>',
    '</plist>',
  ];
  const cron = GATE_NIGHTLY_CRON + ' cd ' + gateSchedShell(repo) + ' && ' + gateSchedShell(node) + ' ' + gateSchedShell(bundle) + ' gate nightly';
  const lines = [
    '# do-it gate nightly: schedule text only. Nothing is installed, written or run by this command.',
    '# launchd: save the plist below as ~/Library/LaunchAgents/' + plistName + ', then run',
    '#   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/' + plistName,
    ...plist,
    '# cron: add this line with `crontab -e`',
    cron,
  ];
  return { outcome: 'GATE_SCHEDULE_PRINTED', exit: 0, label: GATE_NIGHTLY_LABEL, repo, lines };
}

// ---- gate-signals.mjs ----
// Memory signals and process liveness for the gate queue (CONTRACT §2.5, §4.5, §6; PRD-4 D3–D8).
// Every top-level name here starts with gateSignals or gateProc (bundle unique-name rule, G-15).
// MB = 1,048,576 bytes everywhere. The darwin free-page count and the OS free-memory
// call under-read badly on a compressing kernel; the available estimate is the compressor-aware one.

const gateSignalsSwapWindowMs = 5000;
const gateSignalsMB = 1048576;
const gateSignalsSmallCap = 1024 * 1024;

function gateSignalsPressureName(level) {
  const n = Number(level);
  if (n === 1) return 'normal';
  if (n === 2) return 'warn';
  if (n === 4) return 'critical';
  // anything other than 1 waits (PRD-4 D4); an unknown level is named, never guessed
  return Number.isFinite(n) ? 'level ' + n : null;
}

// `vm_stat` text -> { pagesize, counters by label }. Labels are matched by name, never by line position.
function gateSignalsParseVmStat(text) {
  const out = { pagesize: null, counters: {} };
  const head = /page size of (\d+) bytes/.exec(text || '');
  if (head) out.pagesize = Number(head[1]);
  for (const line of String(text || '').split('\n')) {
    const m = /^"?([^":]+)"?:\s+(\d+)\.?\s*$/.exec(line.trim());
    if (m) out.counters[m[1].trim()] = Number(m[2]);
  }
  return out;
}

// `vm.swapusage` text -> used MB (`used = 4602.81M`), or null.
function gateSignalsParseSwapUsage(text) {
  const m = /used = ([\d.]+)([KMG])/.exec(text || '');
  if (!m) return null;
  const v = Number(m[1]);
  const mult = m[2] === 'K' ? 1 / 1024 : m[2] === 'G' ? 1024 : 1;
  return Math.round(v * mult * 100) / 100;
}

// Pure darwin parse over captured text (Q1-01). Returns the signal object without the swap-out rate
// (that needs two reads; see gateSignalsSwapRate) plus the raw Swapouts counter.
function gateSignalsParseDarwin(cap) {
  const vm = gateSignalsParseVmStat(cap.vmstatText);
  const pagesize = Number(cap.pagesizeText) || vm.pagesize || null;
  const memsize = Number(String(cap.memsizeText || '').trim()) || null;
  const pressureRaw = String(cap.pressureText == null ? '' : cap.pressureText).trim();
  const pressure = pressureRaw === '' ? null : gateSignalsPressureName(pressureRaw);
  const unavailable = [];
  if (pressure == null) unavailable.push('pressure');
  const total_mb = memsize ? Math.round(memsize / gateSignalsMB) : null;
  let avail_est_bytes = null;
  const c = vm.counters;
  const anon = c['Anonymous pages'];
  const wired = c['Pages wired down'];
  const comp = c['Pages occupied by compressor'];
  if (memsize && pagesize && [anon, wired, comp].every(Number.isFinite)) {
    const totalPages = Math.floor(memsize / pagesize);
    avail_est_bytes = Math.max(0, totalPages - anon - wired - comp) * pagesize;
  } else unavailable.push('available memory');
  const swap_used_mb = gateSignalsParseSwapUsage(cap.swapText);
  if (swap_used_mb == null) unavailable.push('swap used');
  const swapouts = Number.isFinite(c.Swapouts) ? c.Swapouts : null;
  return {
    source: 'darwin',
    pressure,
    total_mb,
    avail_est_bytes,
    avail_mb: avail_est_bytes == null ? null : Math.round(avail_est_bytes / gateSignalsMB),
    swap_used_mb,
    swapouts,
    pagesize,
    unavailable,
  };
}

// Swap-out rate in MB/s from two cumulative page-counter samples {at_ms, pages, pagesize}; null when the
// two reads are less than the 5 s window apart (CONTRACT §4.5) or a counter is missing.
function gateSignalsSwapRate(prev, cur) {
  if (!prev || !cur || !Number.isFinite(prev.pages) || !Number.isFinite(cur.pages)) return null;
  const dt = cur.at_ms - prev.at_ms;
  if (!(dt >= gateSignalsSwapWindowMs)) return null;
  const pages = Math.max(0, cur.pages - prev.pages);
  return Math.round((pages * (cur.pagesize || prev.pagesize || 4096) / gateSignalsMB / (dt / 1000)) * 1000) / 1000;
}

// Rolling sampler kept in the caller's per-process state: rate over the newest sample at least 5 s old.
function gateSignalsSample(state, sample) {
  if (!state.samples) state.samples = [];
  const s = state.samples;
  if (!Number.isFinite(sample.pages)) return { rate: null, window_ms: null, pending_ms: null };
  s.push(sample);
  let base = null;
  for (let i = s.length - 2; i >= 0; i--) {
    if (sample.at_ms - s[i].at_ms >= gateSignalsSwapWindowMs) { base = s[i]; break; }
  }
  // keep the window bounded: drop samples older than the chosen base
  if (base) { const k = s.indexOf(base); if (k > 0) s.splice(0, k); }
  if (s.length > 64) s.splice(0, s.length - 64);
  if (!base) return { rate: null, window_ms: null, pending_ms: gateSignalsSwapWindowMs - (sample.at_ms - s[0].at_ms) };
  return { rate: gateSignalsSwapRate(base, sample), window_ms: sample.at_ms - base.at_ms, pending_ms: 0 };
}

function gateSignalsExec(file, args) {
  return cp.execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000, env: { ...process.env, LC_ALL: 'C' } });
}

// Live darwin read (Q1-01). Each sysctl key is read on its own line; one failing key leaves only its signal
// unavailable. state carries the swap-out sampler between reads of one process.
function gateSignalsReadDarwin(state) {
  const st = state || {};
  const keys = ['kern.memorystatus_vm_pressure_level', 'vm.swapusage', 'hw.memsize', 'hw.pagesize'];
  const vals = {};
  for (const k of keys) {
    try { vals[k] = gateSignalsExec('/usr/sbin/sysctl', ['-n', k]).trim(); } catch { vals[k] = null; }
  }
  let vmstatText = '';
  try { vmstatText = gateSignalsExec('/usr/bin/vm_stat', []); } catch { vmstatText = ''; }
  const at_ms = Date.now();
  const sig = gateSignalsParseDarwin({
    pressureText: vals['kern.memorystatus_vm_pressure_level'],
    swapText: vals['vm.swapusage'],
    memsizeText: vals['hw.memsize'],
    pagesizeText: vals['hw.pagesize'],
    vmstatText,
  });
  const r = gateSignalsSample(st, { at_ms, pages: sig.swapouts, pagesize: sig.pagesize });
  sig.swapout_mb_per_s = r.rate;
  sig.swapout_window_ms = r.window_ms;
  sig.swapout_pending_ms = r.pending_ms;
  if (sig.swapouts == null) sig.unavailable.push('swap-out');
  sig.at = new Date(at_ms).toISOString();
  if (!sig.total_mb && sig.avail_mb == null && sig.pressure == null) return gateSignalsUnavailable(sig.at);
  return sig;
}

function gateSignalsReadSmall(file) {
  try { return readRegularFile(file, gateSignalsSmallCap).toString('utf8'); } catch { return null; }
}

function gateSignalsKb(text, name) {
  const m = new RegExp('^' + name + ':\\s+(\\d+)\\s*kB', 'm').exec(text || '');
  return m ? Number(m[1]) : null;
}

// PSI text -> 'warn' when some avg10 > 10 or full avg10 > 0, else 'normal'; null when unparseable.
function gateSignalsParsePsi(text) {
  const some = /^some\s+avg10=([\d.]+)/m.exec(text || '');
  const full = /^full\s+avg10=([\d.]+)/m.exec(text || '');
  if (!some && !full) return null;
  if (some && Number(some[1]) > 10) return 'warn';
  if (full && Number(full[1]) > 0) return 'warn';
  return 'normal';
}

// Linux read (Q1-02, PRD-4 D5) under a root path so tests feed a fixture tree. Swap-out pages are taken as
// 4 KiB (pswpout counts pages; flagged for a live Linux [REAL] run).
function gateSignalsReadLinux(root, state) {
  const st = state || {};
  const r = root || '/';
  const at_ms = Date.now();
  const meminfo = gateSignalsReadSmall(path.join(r, 'proc', 'meminfo'));
  const unavailable = [];
  const memTotalKb = gateSignalsKb(meminfo, 'MemTotal');
  const memAvailKb = gateSignalsKb(meminfo, 'MemAvailable');
  const swapTotalKb = gateSignalsKb(meminfo, 'SwapTotal');
  const swapFreeKb = gateSignalsKb(meminfo, 'SwapFree');
  let total_mb = memTotalKb == null ? null : Math.round(memTotalKb / 1024);
  let avail_mb = memAvailKb == null ? null : Math.round(memAvailKb / 1024);
  const cg = path.join(r, 'sys', 'fs', 'cgroup');
  const maxText = gateSignalsReadSmall(path.join(cg, 'memory.max'));
  const limit = maxText && /^\d+\s*$/.test(maxText) ? Number(maxText.trim()) : null;
  let psiText = null;
  if (limit != null) {
    const limitMb = Math.round(limit / gateSignalsMB);
    total_mb = total_mb == null ? limitMb : Math.min(total_mb, limitMb);
    const curText = gateSignalsReadSmall(path.join(cg, 'memory.current'));
    if (curText && /^\d+\s*$/.test(curText)) {
      const room = Math.round(Math.max(0, limit - Number(curText.trim())) / gateSignalsMB);
      avail_mb = avail_mb == null ? room : Math.min(avail_mb, room);
    }
    psiText = gateSignalsReadSmall(path.join(cg, 'memory.pressure'));
  }
  if (psiText == null) psiText = gateSignalsReadSmall(path.join(r, 'proc', 'pressure', 'memory'));
  const pressure = gateSignalsParsePsi(psiText);
  if (pressure == null) unavailable.push('pressure');
  if (avail_mb == null) unavailable.push('available memory');
  const swap_used_mb = swapTotalKb != null && swapFreeKb != null ? Math.round((swapTotalKb - swapFreeKb) / 1024 * 100) / 100 : null;
  if (swap_used_mb == null) unavailable.push('swap used');
  const vmstat = gateSignalsReadSmall(path.join(r, 'proc', 'vmstat'));
  const pm = /^pswpout\s+(\d+)/m.exec(vmstat || '');
  const pages = pm ? Number(pm[1]) : null;
  if (pages == null) unavailable.push('swap-out');
  const rr = gateSignalsSample(st, { at_ms, pages, pagesize: 4096 });
  const at = new Date(at_ms).toISOString();
  if (total_mb == null && avail_mb == null && pressure == null) return gateSignalsUnavailable(at);
  return {
    source: 'linux', pressure, total_mb, avail_mb, swap_used_mb,
    swapout_mb_per_s: rr.rate, swapout_window_ms: rr.window_ms, swapout_pending_ms: pages == null ? null : rr.pending_ms,
    unavailable, at,
  };
}

function gateSignalsUnavailable(at, totalMb) {
  return {
    source: 'unavailable', pressure: null,
    total_mb: totalMb || Math.round(os.totalmem() / gateSignalsMB),
    avail_mb: null, swap_used_mb: null, swapout_mb_per_s: null, swapout_window_ms: null, swapout_pending_ms: null,
    unavailable: ['pressure', 'available memory', 'swap used', 'swap-out'], at: at || new Date().toISOString(),
  };
}

// R19 test seam: DO_IT_GATE_SIGNALS names a JSON fixture, re-read on every poll; no sysctl, no 5 s window.
function gateSignalsReadFixture(file) {
  let fx = null;
  try { fx = readJsonRegular(file, gateSignalsSmallCap); } catch { fx = null; }
  const at = new Date().toISOString();
  if (!fx || typeof fx !== 'object') return gateSignalsUnavailable(at);
  if (fx.unavailable === true) return gateSignalsUnavailable(at, Number(fx.total_mb) || null);
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const sig = {
    source: 'fixture',
    pressure: typeof fx.pressure === 'string' ? fx.pressure : null,
    total_mb: num(fx.total_mb) || Math.round(os.totalmem() / gateSignalsMB),
    avail_mb: num(fx.avail_mb),
    swap_used_mb: num(fx.swap_used_mb),
    swapout_mb_per_s: num(fx.swapout_mb_per_s),
    swapout_window_ms: null, swapout_pending_ms: null,
    unavailable: [], at,
  };
  if (sig.pressure == null) sig.unavailable.push('pressure');
  if (sig.avail_mb == null) sig.unavailable.push('available memory');
  if (sig.swap_used_mb == null) sig.unavailable.push('swap used');
  if (sig.swapout_mb_per_s == null) sig.unavailable.push('swap-out');
  return sig;
}

// One read of the machine (fixture, darwin, linux, or unavailable). opts.env (ctx.env), opts.platform and
// opts.linuxRoot exist for tests. Never blocks for the swap-out window; see gateSignalsReadSettled.
function gateSignalsRead(opts, state) {
  const o = opts || {};
  const env = o.env || process.env;
  if (env.DO_IT_GATE_SIGNALS) return gateSignalsReadFixture(env.DO_IT_GATE_SIGNALS);
  const platform = o.platform || process.platform;
  if (platform === 'darwin') return gateSignalsReadDarwin(state);
  if (platform === 'linux') return gateSignalsReadLinux(o.linuxRoot || '/', state);
  return gateSignalsUnavailable();
}

// A read whose swap-out rate spans the full 5 s window: when the sampler has no old-enough sample yet, wait
// (abortable) and read again. opts.sleep(ms) -> Promise<boolean aborted>.
async function gateSignalsReadSettled(opts, state) {
  let sig = gateSignalsRead(opts, state);
  for (let i = 0; i < 4 && sig.swapout_mb_per_s == null && sig.swapout_pending_ms > 0; i++) {
    const aborted = opts && opts.sleep ? await opts.sleep(sig.swapout_pending_ms + 50) : await new Promise((res) => setTimeout(() => res(false), sig.swapout_pending_ms + 50));
    if (aborted) return sig;
    sig = gateSignalsRead(opts, state);
  }
  return sig;
}

// Budget-only when no memory signal is readable (CONTRACT §6).
function gateSignalsBudgetOnly(sig) {
  return sig.source === 'unavailable' || (sig.pressure == null && sig.avail_mb == null && sig.swap_used_mb == null && sig.swapout_mb_per_s == null);
}

function gateSignalsGb(mb) {
  return (mb / 1024).toFixed(1);
}

// R13 conditions in order (PRD-4 D11). peakMb null = exclusive: reserves the whole budget, and the
// available-memory check is skipped (no declared number to compare; pressure and swap still guard).
// Returns { admit, reason, wait_for } — wait_for is the reason without its "(now …)" detail.
function gateSignalsDecide(sig, q) {
  const peak = q.peakMb == null ? q.budgetMb : q.peakMb;
  if (sig.pressure != null && sig.pressure !== 'normal') {
    return { admit: false, reason: 'memory pressure normal (now ' + sig.pressure + ')', wait_for: 'memory pressure normal' };
  }
  if (sig.swapout_mb_per_s != null && sig.swapout_mb_per_s > 1) {
    return { admit: false, reason: 'swap-out to stop (' + sig.swapout_mb_per_s.toFixed(1) + ' MB/s)', wait_for: 'swap-out to stop' };
  }
  if (q.peakMb != null && sig.avail_mb != null && sig.avail_mb < q.peakMb) {
    return { admit: false, reason: gateSignalsGb(q.peakMb) + ' GB free (' + gateSignalsGb(sig.avail_mb) + ' GB now)', wait_for: gateSignalsGb(q.peakMb) + ' GB free' };
  }
  if (q.swapUsedMaxMb != null && sig.swap_used_mb != null && sig.swap_used_mb > q.swapUsedMaxMb) {
    return { admit: false, reason: 'swap used below ' + q.swapUsedMaxMb + ' MB (' + Math.round(sig.swap_used_mb) + ' MB now)', wait_for: 'swap used below ' + q.swapUsedMaxMb + ' MB' };
  }
  if (q.heldMb + peak > q.budgetMb) {
    return { admit: false, reason: 'budget (' + q.heldMb + ' MB held + ' + peak + ' MB > ' + q.budgetMb + ' MB)', wait_for: 'budget' };
  }
  return { admit: true, reason: null, wait_for: null };
}

// == process start time and liveness (CONTRACT §2.5, PRD-4 D3) ==

// Start times for many pids in one `ps` call (darwin) or /proc reads (linux). Map pid -> 'darwin:{text}' |
// 'linux:{ticks}'. A pid missing from the map had no readable start time (dead, hidden, or ps failed).
function gateProcStartMany(pids, platform) {
  const plat = platform || process.platform;
  const out = new Map();
  const list = Array.from(new Set(pids.filter((p) => Number.isInteger(p) && p > 0)));
  if (!list.length) return out;
  if (plat === 'darwin') {
    let text = '';
    try {
      text = gateSignalsExec('/bin/ps', ['-o', 'pid=,lstart=', '-p', list.join(',')]);
    } catch (e) {
      text = e && typeof e.stdout === 'string' ? e.stdout : '';
    }
    for (const line of text.split('\n')) {
      const m = /^\s*(\d+)\s+(.*\S)\s*$/.exec(line);
      if (m) out.set(Number(m[1]), 'darwin:' + m[2]);
    }
    return out;
  }
  if (plat === 'linux') {
    for (const pid of list) {
      const stat = gateSignalsReadSmall('/proc/' + pid + '/stat');
      if (!stat) continue;
      const rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      // fields after "pid (comm)" start at field 3; starttime is field 22
      if (rest[19] && /^\d+$/.test(rest[19])) out.set(pid, 'linux:' + rest[19]);
    }
  }
  return out;
}

function gateProcStart(pid) {
  return gateProcStartMany([pid]).get(pid) || null;
}

function gateProcSignalZero(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}

// 'alive' | 'alive-unverified' (answers kill 0, start time unreadable: fail toward waiting) | 'dead' |
// 'start time differs'. starts: optional Map from gateProcStartMany for batching.
function gateProcState(pid, start, starts) {
  if (!Number.isInteger(pid) || pid <= 0) return 'dead';
  if (!gateProcSignalZero(pid)) return 'dead';
  if (!start) return 'alive-unverified';
  const now = starts ? starts.get(pid) : gateProcStart(pid);
  if (!now) return gateProcSignalZero(pid) ? 'alive-unverified' : 'dead';
  return now === start ? 'alive' : 'start time differs';
}

function gateProcAlive(pid, start, starts) {
  const s = gateProcState(pid, start, starts);
  return s === 'alive' || s === 'alive-unverified';
}

// Parent pid (for the ancestor walk of nested admission).
function gateProcParent(pid, platform) {
  const plat = platform || process.platform;
  if (plat === 'linux') {
    const stat = gateSignalsReadSmall('/proc/' + pid + '/stat');
    if (!stat) return null;
    const rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return Number(rest[1]) || null;
  }
  try {
    const t = gateSignalsExec('/bin/ps', ['-o', 'ppid=', '-p', String(pid)]).trim();
    return Number(t) || null;
  } catch { return null; }
}

// ---- gate-train.mjs ----
// The train gate (resumable test gates, epic S2; PRD-5 PD7-PD13; CONTRACT §2.6, §8 M4, §9 G-9, G-10, G-14).
// M4: TRAIN_OPEN -> TRAIN_INCOMPLETE | TRAIN_SKIPPED | TRAIN_GATING -> TRAIN_PASSED | TRAIN_FAILED -> (retry) | ESCALATED.
// The state is derived from gate-train.json, the board row and the event log; no new state field is stored.

const GATE_TRAIN_WAKE_S = 1800;
const GATE_TRAIN_ROW = 'gate-train';
const GATE_TRAIN_SKIP_LINE = '[skip] on_train_complete: no gate declared';
const gateTrainLocks = ['package-lock.json', 'poetry.lock'];
const gateTrainVerdictRe = /^\[(COMPOSED|FRESH|FAIL) train: /;
const gateTrainSigNo = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 };

function gateTrainFile(ctx, runId) {
  return path.join(runDir(ctx, runId), 'gate-train.json');
}

function gateTrainEvidence(runId) {
  return 'runs/' + runId + '/gate-train.json';
}

function gateTrainGit(ctx, args, cwd) {
  const r = cp.spawnSync('git', args, { cwd: cwd || ctx.repo, env: ctx.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 });
  return { ok: !r.error && r.status === 0, status: r.error ? null : r.status, out: String(r.stdout || '').trim(), err: String(r.stderr || '').trim() };
}

// The target: refs/remotes/origin/{branch} when it exists, else the local branch (PD8).
function gateTrainTarget(ctx, flags) {
  if (!ctx.git) throw fail('TRAIN_NO_REPO', 1, { message: 'gate train needs a git repository' });
  let branch = typeof flags.branch === 'string' && flags.branch ? flags.branch : null;
  if (!branch) {
    const h = gateTrainGit(ctx, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
    if (h.ok && h.out.startsWith('origin/')) branch = h.out.slice('origin/'.length);
  }
  if (!branch) branch = 'main';
  if (!/^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(branch) || branch.includes('..')) throw fail('USAGE', 1, { message: 'not a usable branch name: ' + JSON.stringify(branch) });
  for (const ref of ['refs/remotes/origin/' + branch, 'refs/heads/' + branch]) {
    const c = gateTrainGit(ctx, ['rev-parse', '--verify', '-q', ref + '^{commit}']);
    if (!c.ok) continue;
    const t = gateTrainGit(ctx, ['rev-parse', '--verify', '-q', ref + '^{tree}']);
    if (!t.ok) continue;
    return { branch, ref, sha: c.out, tree: t.out };
  }
  throw fail('TRAIN_NO_BRANCH', 1, { branch, message: 'neither origin/' + branch + ' nor the local branch ' + branch + ' exists' });
}

// With no gate declared the step must still close as a visible skip (PRD-5 G-13: a project with no gates block behaves
// as before), so a branch or repository that cannot be resolved is not an error there: the record takes the current
// branch and its HEAD tree, or null outside git. A declared gate keeps the strict target above.
function gateTrainSkipTarget(ctx, flags) {
  try {
    return gateTrainTarget(ctx, flags);
  } catch (e) {
    if (!e || (e.outcome !== 'TRAIN_NO_BRANCH' && e.outcome !== 'TRAIN_NO_REPO')) throw e;
  }
  const c = ctx.git ? gateTrainGit(ctx, ['rev-parse', '--verify', '-q', 'HEAD^{commit}']) : { ok: false };
  const t = c.ok ? gateTrainGit(ctx, ['rev-parse', '--verify', '-q', 'HEAD^{tree}']) : { ok: false };
  if (!c.ok || !t.ok) return { branch: null, ref: null, sha: null, tree: null };
  const b = gateTrainGit(ctx, ['symbolic-ref', '--short', '-q', 'HEAD']);
  return { branch: b.ok && b.out ? b.out : null, ref: 'HEAD', sha: c.out, tree: t.out };
}

// Newest result per slice that carries a non-null head_sha (by file time, ties by name).
function gateTrainHeads(ctx, runId) {
  const dir = path.join(runDir(ctx, runId), 'results');
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { names = []; }
  const seen = new Map();
  for (const name of names) {
    let doc;
    let st;
    try {
      st = fs.statSync(path.join(dir, name));
      doc = readJsonRegular(path.join(dir, name), STATE_READ_CAP);
    } catch { continue; }
    if (!doc || typeof doc !== 'object' || typeof doc.slice_id !== 'string') continue;
    const has = typeof doc.head_sha === 'string' && doc.head_sha !== '';
    const rec = { name, mtime: st.mtimeMs, head: has ? doc.head_sha : null };
    const cur = seen.get(doc.slice_id) || [];
    cur.push(rec);
    seen.set(doc.slice_id, cur);
  }
  const heads = new Map();
  for (const [id, list] of seen) {
    const withHead = list.filter((r) => r.head !== null).sort((a, b) => (b.mtime - a.mtime) || (a.name < b.name ? 1 : -1));
    heads.set(id, withHead.length ? withHead[0].head : null);
  }
  return heads;
}

// The owner's `train-closed` answer counts only from a reply (never a default or a recommendation) (G-14).
function gateTrainClosedByOwner(ctx, runId) {
  let pack = null;
  let doc = null;
  try { pack = readJsonIfExists(packPath(ctx, runId)); doc = readJsonIfExists(path.join(runDir(ctx, runId), 'answers.json')); } catch { return false; }
  if (!pack || !Array.isArray(pack.questions) || !doc || !Array.isArray(doc.answers)) return false;
  const asked = new Set(pack.questions.filter((q) => q.kind === 'train-closed' && q.status !== 'withdrawn').map((q) => q.n));
  return doc.answers.some((a) => asked.has(a.n) && a.source === 'reply' && String(a.answer).trim().toLowerCase() === 'closed');
}

// R12/G-14: a slice is merged only when its newest head_sha is an ancestor of the target ref. Slice DONE is never read
// as merged; a git failure counts as not merged.
function gateTrainDetect(ctx, runId, state, target) {
  const heads = gateTrainHeads(ctx, runId);
  const slices = [];
  for (const s of state.slices || []) {
    const head = heads.has(s.id) ? heads.get(s.id) : null;
    if (!head) { slices.push({ slice_id: s.id, merged: false, head_sha: null, reason: 'no head_sha recorded' }); continue; }
    let merged = false;
    if (/^[0-9a-fA-F]{7,64}$/.test(head)) {
      const r = cp.spawnSync('git', ['merge-base', '--is-ancestor', head, target.ref], { cwd: ctx.repo, env: ctx.env, stdio: 'ignore', timeout: 60000 });
      merged = !r.error && r.status === 0;
    }
    slices.push({ slice_id: s.id, merged, head_sha: head, reason: merged ? null : 'head_sha not on ' + target.branch });
  }
  const incomplete = slices.filter((s) => !s.merged);
  const closed = incomplete.length > 0 && gateTrainClosedByOwner(ctx, runId);
  return { slices, incomplete, closed, complete: incomplete.length === 0 || closed };
}

function gateTrainLockDiffs(ctx, sha) {
  const diffs = [];
  for (const lock of gateTrainLocks) {
    const t = cp.spawnSync('git', ['show', sha + ':' + lock], { cwd: ctx.repo, env: ctx.env, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 });
    const targetHas = !t.error && t.status === 0;
    let mine = null;
    try { mine = readRegularFile(path.join(ctx.repo, lock), BULK_READ_CAP); } catch { mine = null; }
    if (!targetHas && mine === null) continue;
    if (targetHas !== (mine !== null) || !t.stdout.equals(mine)) diffs.push(lock);
  }
  return diffs;
}

function gateTrainWtRoot(ctx) {
  const c = gateTrainGit(ctx, ['rev-parse', '--git-common-dir']);
  if (!c.ok) throw fail('TRAIN_NO_REPO', 1, { message: 'cannot resolve the git common dir' });
  return path.join(path.resolve(ctx.repo, c.out), 'do-it', 'gate-wt');
}

function gateTrainAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// A scratch worktree whose owner died (SIGKILL) is residue; remove it before a new one is added.
function gateTrainSweep(ctx, root) {
  let names = [];
  try { names = fs.readdirSync(root); } catch { return; }
  for (const n of names) {
    const m = /-(\d+)$/.exec(n);
    if (!m || gateTrainAlive(Number(m[1]))) continue;
    gateTrainRemove(ctx, path.join(root, n));
  }
  gateTrainGit(ctx, ['worktree', 'prune']);
}

function gateTrainRemove(ctx, wt) {
  try { fs.unlinkSync(path.join(wt, 'node_modules')); } catch { /* absent or a real directory: git removes it below */ }
  gateTrainGit(ctx, ['worktree', 'remove', '--force', wt]);
  try { fs.rmSync(wt, { recursive: true, force: true }); } catch { /* reported by the worktree list */ }
  gateTrainGit(ctx, ['worktree', 'prune']);
}

function gateTrainPrepare(ctx, wt, envFiles) {
  for (const rel of envFiles) {
    if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) continue;
    const src = path.join(ctx.repo, rel);
    let st;
    try { st = fs.lstatSync(src); } catch { continue; }
    if (!st.isFile()) continue;
    try {
      fs.mkdirSync(path.dirname(path.join(wt, rel)), { recursive: true });
      fs.copyFileSync(src, path.join(wt, rel));
    } catch { /* an env file that cannot be copied is simply absent in the scratch tree */ }
  }
  const nm = path.join(ctx.repo, 'node_modules');
  try {
    if (fs.statSync(nm).isDirectory() && !fs.existsSync(path.join(wt, 'node_modules'))) fs.symlinkSync(nm, path.join(wt, 'node_modules'), 'dir');
  } catch { /* no dependencies to link */ }
}

function gateTrainClip(text, n) {
  return text.length > n ? text.slice(text.length - n) : text;
}

// One re-invocation of the own entry as `gate queue ... -- sh -c command`, cwd the scratch worktree. Resolves
// { code, signal, signalled, out, err, spawn_error }. A signal to this process is forwarded to the queue, which
// ends its gate's process group (G-11); the caller then removes the worktree.
function gateTrainQueue(ctx, o) {
  return new Promise((resolve) => {
    const argv = [process.execPath, gateRunBundlePath(), 'gate', 'queue', '--json', '--label', o.label];
    if (o.peakMb !== null && o.peakMb !== undefined) argv.push('--peak-mb', String(o.peakMb));
    argv.push('--', ...gateQueueShellArgv(o.command));
    let out = '';
    let err = '';
    let signalled = null;
    let killer = null;
    const handlers = [];
    const done = (r) => {
      for (const [sig, h] of handlers) process.removeListener(sig, h);
      if (killer) clearTimeout(killer);
      resolve({ signalled, out, err, ...r });
    };
    let child;
    try {
      child = cp.spawn(argv[0], argv.slice(1), { cwd: o.cwd, env: ctx.env, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { done({ code: null, signal: null, spawn_error: String(e && e.code ? e.code : e) }); return; }
    child.stdout.on('data', (d) => { out = gateTrainClip(out + d, 4 * 1024 * 1024); process.stderr.write(d); });
    child.stderr.on('data', (d) => { err = gateTrainClip(err + d, 1024 * 1024); process.stderr.write(d); });
    child.on('error', (e) => done({ code: null, signal: null, spawn_error: String(e && e.code ? e.code : e) }));
    child.on('close', (code, signal) => done({ code, signal }));
    for (const sig of Object.keys(gateTrainSigNo)) {
      const h = () => {
        if (!signalled) signalled = sig;
        try { child.kill(sig); } catch { /* already gone */ }
        if (!killer) { killer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, 30000); killer.unref(); }
      };
      process.on(sig, h);
      handlers.push([sig, h]);
    }
  });
}

// The verdict line: the last output line that starts a train verdict (CONTRACT §4.3); a line is synthesized when the
// command printed none, and it is never a bare OK (G-4).
function gateTrainVerdict(stdout, exit) {
  const lines = String(stdout || '').split('\n').map((l) => l.replace(/\r$/, ''));
  let found = null;
  for (const l of lines) if (gateTrainVerdictRe.test(l)) found = l;
  if (exit === 0) {
    return { line: found && !found.startsWith('[FAIL ') ? found : '[FRESH train: command exit 0 · reuse unavailable: no adapter]', synthesized: !(found && !found.startsWith('[FAIL ')) };
  }
  if (found && found.startsWith('[FAIL ')) return { line: found, synthesized: false };
  return { line: '[FAIL train: command exit ' + exit + ']', synthesized: true };
}

function gateTrainSourceRuns(line) {
  const ids = [];
  for (const m of String(line).matchAll(/\brun=([A-Za-z0-9._-]+)/g)) if (!ids.includes(m[1])) ids.push(m[1]);
  return ids;
}

function gateTrainClass(line) {
  const l = String(line || '');
  if (/^\[(COMPOSED|FRESH) train: /.test(l)) return 'pass';
  if (l.startsWith('[skip] on_train_complete:')) return 'skip';
  if (/^\[FAIL train: /.test(l)) return 'fail';
  return 'unknown';
}

function gateTrainBoard(ctx, state, runId, runPatch, stepPatch) {
  const fl = readFinishLine(ctx);
  const adopt = adoptsUnattributed(state);
  finishLineUpsert(fl, GATE_TRAIN_ROW + ':' + runId, { kind: 'package', ...runPatch }, runId, adopt);
  finishLineUpsert(fl, GATE_TRAIN_ROW, { kind: 'wave', ...stepPatch }, runId, adopt);
  writeFinishLine(ctx, fl);
}

function gateTrainEvent(ctx, state, runId, event, verdict, detail) {
  appendEvent(ctx, runId, { event, stage: state.stage, host: state.host, verdict, detail });
}

function gateTrainFailedRounds(ctx, runId) {
  let text = '';
  try { text = readText(eventsPath(ctx, runId), BULK_READ_CAP); } catch { return 0; }
  let n = 0;
  for (const l of text.split('\n')) {
    if (!l) continue;
    try { if (JSON.parse(l).event === 'gate_train_failed') n++; } catch { /* a damaged line counts for nothing */ }
  }
  return n;
}

function gateTrainWrite(ctx, runId, target, line, now) {
  const rec = { tree_sha: target.tree, branch: target.branch, verdict_line: line, source_runs: gateTrainSourceRuns(line), at: now };
  atomicWriteJson(gateTrainFile(ctx, runId), rec);
  return rec;
}

function gateTrainDone(ctx, state, runId) {
  const evidence = gateTrainEvidence(runId);
  gateTrainBoard(ctx, state, runId, { state: 'DONE', evidence, reason: null, owner_question: null }, { state: 'DONE', evidence, reason: null, owner_question: null });
}

async function gateTrainCmd(ctx, args) {
  const f = args.flags;
  const runId = selectRunId(ctx, f);
  const state = loadState(ctx, runId);
  if (f['check-tree'] !== undefined) return gateTrainCheckTree(ctx, args, runId, state);
  if (state.status === 'DONE' || state.status === 'ESCALATED') {
    throw fail('TRANSITION_REFUSED', 1, { from: state.status, run_id: runId, message: 'run ' + runId + ' is ' + state.status + '; the train gate does not run on a finished run' });
  }
  const values = loadSettings(ctx, args.sets).values;
  const stage = gatesStage(values, 'on_train_complete');
  const target = stage.declared ? gateTrainTarget(ctx, f) : gateTrainSkipTarget(ctx, f);
  // no gate declared: nothing waits on merged ancestry (PRD-5 G-13 "behaves as today"), the step closes as a skip
  const det = stage.declared ? gateTrainDetect(ctx, runId, state, target) : { slices: [], incomplete: [], closed: false, complete: true };
  if (!det.complete) {
    const say = det.incomplete.map((s) => 'slice ' + s.slice_id + ': ' + s.reason);
    return {
      outcome: 'TRAIN_INCOMPLETE', exit: 3, run_id: runId, branch: target.branch, incomplete: det.incomplete.map((s) => ({ slice_id: s.slice_id, reason: s.reason, head_sha: s.head_sha })),
      slices: det.slices.length, say: ['TRAIN_INCOMPLETE: ' + det.incomplete.length + ' of ' + det.slices.length + ' slices not merged on ' + target.branch, ...say],
    };
  }
  const now = ctx.now();
  if (!stage.declared) {
    gateTrainWrite(ctx, runId, target, GATE_TRAIN_SKIP_LINE, now);
    gateTrainDone(ctx, state, runId);
    gateTrainEvent(ctx, state, runId, 'gate_train_skipped', 'TRAIN_SKIPPED', { tree_sha: target.tree, branch: target.branch });
    return { outcome: 'TRAIN_SKIPPED', exit: 0, run_id: runId, branch: target.branch, tree_sha: target.tree, verdict_line: GATE_TRAIN_SKIP_LINE, closed_by_owner: det.closed, say: [GATE_TRAIN_SKIP_LINE] };
  }
  const diffs = gateTrainLockDiffs(ctx, target.sha).filter(() => fs.existsSync(path.join(ctx.repo, 'node_modules')) || fs.existsSync(path.join(ctx.repo, '.venv')));
  if (diffs.length) {
    return {
      outcome: 'TRAIN_BLOCKED', exit: 1, run_id: runId, branch: target.branch, lockfiles: diffs,
      message: 'the lockfile differs between ' + target.branch + ' and this checkout (' + diffs.join(', ') + '): the linked dependencies would not match the gated tree; update this checkout, then run again',
    };
  }
  return gateTrainRun(ctx, args, { runId, state, target, command: stage.command, det, values });
}

async function gateTrainRun(ctx, args, o) {
  const { runId, state, target, values } = o;
  const root = gateTrainWtRoot(ctx);
  gateTrainSweep(ctx, root);
  const wt = path.join(root, target.sha.slice(0, 12) + '-' + process.pid);
  fs.mkdirSync(root, { recursive: true });
  const add = gateTrainGit(ctx, ['worktree', 'add', '--detach', wt, target.sha]);
  if (!add.ok) throw fail('TRAIN_WORKTREE_FAILED', 1, { message: 'git worktree add failed: ' + add.err.split('\n')[0] });
  gateTrainEvent(ctx, state, runId, 'gate_train_gating', 'TRAIN_GATING', { tree_sha: target.tree, branch: target.branch, worktree: wt });
  let q;
  try {
    gateTrainPrepare(ctx, wt, Array.isArray(values.gates.reuse && values.gates.reuse.env_files) ? values.gates.reuse.env_files : []);
    q = await gateTrainQueue(ctx, { cwd: wt, label: 'train:' + runId, peakMb: values.gates.peak_mb, command: o.command });
  } finally {
    gateTrainRemove(ctx, wt);
  }
  const lines = q.out.split('\n').filter(Boolean);
  let qres = null;
  try { const last = JSON.parse(lines[lines.length - 1]); if (last && typeof last === 'object' && typeof last.outcome === 'string') qres = last; } catch { qres = null; }
  const body = qres ? lines.slice(0, -1).join('\n') : q.out;
  if (q.signalled) {
    return { outcome: 'GATE_INTERRUPTED', exit: 128 + gateTrainSigNo[q.signalled], run_id: runId, signal: q.signalled, message: 'train gate interrupted by ' + q.signalled + '; the scratch worktree is removed' };
  }
  if (q.spawn_error) throw fail('TRAIN_QUEUE_FAILED', 1, { message: 'cannot start the gate queue: ' + q.spawn_error });
  if ((qres && qres.outcome === 'GATE_WAIT_TIMEOUT') || (q.code === 3 && /\[WAIT-TIMEOUT\]/.test(q.err))) {
    const resetAt = new Date(Date.parse(ctx.now()) + GATE_TRAIN_WAKE_S * 1000).toISOString();
    const parked = cmdPark(ctx, { flags: { run: runId, reason: 'gate_queue_wait_timeout', 'reset-at': resetAt }, positionals: [], sets: [] });
    const waited = /\[WAIT-TIMEOUT\][^\n]*/.exec(q.err);
    return {
      outcome: 'GATE_WAIT_TIMEOUT', exit: 3, run_id: runId, status: parked.status, reason: 'gate_queue_wait_timeout', reset_at: resetAt, wake: parked.wake, wake_id: parked.wake_id,
      say: [(waited ? waited[0] : '[WAIT-TIMEOUT] gate-queue') + ' · the train gate parked the run and will resume it', ...(parked.say || [])],
    };
  }
  if (qres && qres.outcome === 'GATE_QUEUE_REJECTED') {
    return { outcome: 'GATE_QUEUE_REJECTED', exit: 1, run_id: runId, message: 'the gate queue rejected the train gate: its peak is above the budget' };
  }
  if (qres && qres.outcome === 'QUEUE_SETTINGS_INVALID') {
    return { outcome: 'QUEUE_SETTINGS_INVALID', exit: 1, run_id: runId, message: qres.message || 'queue settings invalid' };
  }
  const exit = q.code === null ? 1 : q.code;
  const verdict = gateTrainVerdict(body, exit);
  const now = ctx.now();
  const rec = gateTrainWrite(ctx, runId, target, verdict.line, now);
  if (exit === 0) {
    gateTrainDone(ctx, state, runId);
    gateTrainEvent(ctx, state, runId, 'gate_train_passed', 'TRAIN_PASSED', { tree_sha: target.tree, branch: target.branch, source_runs: rec.source_runs });
    return { outcome: 'TRAIN_PASSED', exit: 0, run_id: runId, branch: target.branch, tree_sha: target.tree, verdict_line: verdict.line, source_runs: rec.source_runs, say: [verdict.line] };
  }
  gateTrainEvent(ctx, state, runId, 'gate_train_failed', 'TRAIN_FAILED', { tree_sha: target.tree, branch: target.branch, exit, verdict_line: verdict.line });
  const rounds = gateTrainFailedRounds(ctx, runId);
  const cap = values.review.max_rounds;
  if (rounds < cap) {
    gateTrainBoard(ctx, state, runId, { state: 'BLOCKED', reason: verdict.line, evidence: null, owner_question: null }, { state: 'OPEN', evidence: null, reason: null });
    return { outcome: 'TRAIN_FAILED', exit: 1, run_id: runId, branch: target.branch, tree_sha: target.tree, verdict_line: verdict.line, rounds, cap, say: [verdict.line] };
  }
  const text = 'The train gate (gate-train) failed ' + rounds + ' rounds for run ' + runId + ' (' + verdict.line + '). Fix the failures and run `do-it gate train` again, or stop the run?';
  const added = packAppend(ctx, runId, [{ kind: 'review-cap', source: 'gate-train', text, options: ['retry after fix', 'stop run'], recommendation: 'retry after fix', default: null, reversible: true }]);
  gateTrainBoard(ctx, state, runId, { state: 'PARKED', owner_question: text, reason: null, evidence: null }, { state: 'OPEN', evidence: null, reason: null });
  const from = state.status;
  state.status = 'ESCALATED';
  state.status_reason = { status: 'ESCALATED', reason: 'gate-train failed ' + rounds + ' rounds (review.max_rounds ' + cap + ')', stage: state.stage, at: ctx.now() };
  writeState(ctx, state);
  gateTrainEvent(ctx, state, runId, 'gate_train_escalated', 'ESCALATED', { from, rounds, cap, ...(added.length ? { question: added[0].n } : {}) });
  return {
    outcome: 'ESCALATED', exit: 2, run_id: runId, status: 'ESCALATED', branch: target.branch, tree_sha: target.tree, verdict_line: verdict.line, rounds, cap,
    ...(added.length ? { pack_question: added[0].n } : {}), say: [verdict.line, 'ESCALATED: ' + text],
  };
}

// --check-tree SHA (PD13, A7, A13): exit 0 only when the file, the board row and the branch tip agree on one gated
// tree that passed (or was skipped). SHA may name a tree or a commit.
function gateTrainCheckTree(ctx, args, runId, state) {
  const f = args.flags;
  if (typeof f['check-tree'] !== 'string' || !f['check-tree']) throw fail('USAGE', 1, { message: '--check-tree needs the SHA of the tree about to ship' });
  const file = gateTrainFile(ctx, runId);
  let rec = null;
  try { rec = readJsonIfExists(file); } catch { rec = null; }
  // the branch the train recorded is the default target (a skip off `main` records the current branch)
  const recBranch = rec && typeof rec === 'object' && typeof rec.branch === 'string' && rec.branch ? rec.branch : null;
  const target = gateTrainTarget(ctx, typeof f.branch === 'string' && f.branch ? f : { ...f, branch: recBranch || undefined });
  const asked = gateTrainGit(ctx, ['rev-parse', '--verify', '-q', f['check-tree'] + '^{tree}']);
  const askedTree = asked.ok ? asked.out : f['check-tree'];
  const row = findRow(readFinishLine(ctx), GATE_TRAIN_ROW + ':' + runId, runId, adoptsUnattributed(state));
  const base = { run_id: runId, branch: target.branch, asked_tree: askedTree, tip_tree: target.tree };
  if (!rec || typeof rec !== 'object' || !row) {
    return { outcome: 'TRAIN_NOT_PASSED', exit: 1, ...base, message: 'no train verdict recorded for run ' + runId + ': run `do-it gate train` first' };
  }
  const cls = gateTrainClass(rec.verdict_line);
  const goodRow = row.state === 'DONE' && row.evidence === gateTrainEvidence(runId);
  const badRow = row.state === 'BLOCKED' || row.state === 'PARKED';
  if (cls === 'unknown' || (cls === 'fail' ? !badRow : !goodRow)) {
    return { outcome: 'TRAIN_RECORD_MISMATCH', exit: 1, ...base, file_verdict: rec.verdict_line, row_state: row.state, message: 'gate-train.json and the board row ' + GATE_TRAIN_ROW + ':' + runId + ' disagree: the record is not trusted' };
  }
  if (cls === 'skip') {
    // CP-03 F-2: a skip is only honest while no train gate is declared; a record that says skip while settings now declare one is not trusted
    let declared = false;
    try { declared = gatesStage(loadSettings(ctx, args.sets).values, 'on_train_complete').declared; } catch { declared = false; }
    if (declared) {
      return { outcome: 'TRAIN_RECORD_MISMATCH', exit: 1, ...base, file_verdict: rec.verdict_line, row_state: row.state, message: 'the record is a skip but settings declare the train gate gates.on_train_complete: the skip is not trusted, run `do-it gate train` again' };
    }
  }
  if (cls === 'fail') {
    return { outcome: 'TRAIN_NOT_PASSED', exit: 1, ...base, verdict_line: rec.verdict_line, message: 'the last train gate for run ' + runId + ' failed' };
  }
  if (rec.tree_sha !== askedTree || rec.tree_sha !== target.tree) {
    return { outcome: 'TRAIN_TREE_MISMATCH', exit: 1, ...base, recorded_tree: rec.tree_sha, message: 'the gated tree ' + rec.tree_sha + ' is not the tree being shipped (' + askedTree + ') or the branch tip (' + target.tree + '): run `do-it gate train` again' };
  }
  return { outcome: cls === 'skip' ? 'TRAIN_SKIPPED' : 'TRAIN_PASSED', exit: 0, ...base, checked: true, tree_sha: rec.tree_sha, verdict_line: rec.verdict_line, source_runs: rec.source_runs, say: [rec.verdict_line] };
}

// ---- gate-verdict.mjs ----
// Gate verdict (resumable test gates, epics V1 and V2; PRD-2 D4-D10, D15-D22; CONTRACT §4.3, §4.4, §11 A1, A3-A5).
// The one reuse decision (`gate decide`), the composition of a verdict, the verdict line, `gate results` and the
// quarantine view. The M1 fold is L1's gateFold (A3); this module owns only what the fold does not decide: the
// NEVER set, keys.json errors, the five-component re-check, source-run eligibility inputs, the TTL horizon per leg,
// composition and the line. Every error path runs more, never less (G-1). A bare OK token is never printed (G-4).

const GATE_VERDICT_SCOPES = ['edit', 'push', 'train', 'nightly'];
const GATE_VERDICT_SPINE_KEYS = ['gate', 'core', 'installed', 'env', 'platform'];
const GATE_VERDICT_DAY_MS = 86400000;

// == small helpers ==
function gateVerdictReadJson(file, cap) {
  try {
    return { value: readJsonRegular(file, cap || STATE_READ_CAP) };
  } catch (e) {
    return { error: (e && (e.code || e.message)) || 'error' };
  }
}

function gateVerdictMinute(at) {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return 'none';
  return new Date(t).toISOString().slice(0, 16) + 'Z';
}

function gateVerdictCmpStr(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// == the spine object handed from `gate run` to `gate decide` (spine.json in the run directory) ==
// The adapter-visible manifest.json is the A1 contract; spine.json is spine-private and carries exactly what
// gateKeyFor needs, so decide never re-hashes the repository and never trusts the adapter for gate, core,
// installed, env or platform (A1: the spine recomputes them).
function gateVerdictSpineDump(spine) {
  const wide = {};
  const table = (spine && spine.table) || { hashes: {}, wide: {} };
  for (const [p, w] of Object.entries(table.wide || {})) if (w && (w[0] || w[1])) wide[p] = w;
  return {
    repo: spine.repo || null,
    runner: spine.runner || null,
    reason: spine.reason || null,
    lines: spine.lines || [],
    hashes: table.hashes || {},
    facts: table.facts || {},
    wide,
    wide_all: !!spine.wideAll,
    tree: spine.tree || null,
    core_digest: spine.core ? spine.core.digest : null,
    env_file_tokens: spine.envFileTokens ? Array.from(spine.envFileTokens.entries()) : [],
    never: spine.neverGlobs || [],
    // A34: decide's digest needs the inert globs; CORE members and the symlink map are kept for reports (no claim set)
    core_members: Array.isArray(spine.coreMembers) ? spine.coreMembers : [],
    links: table.links || {},
    inert: Array.isArray(spine.inert) ? spine.inert : [],
  };
}

function gateVerdictSpineLoad(d) {
  const o = d || {};
  return {
    repo: o.repo,
    runner: o.runner,
    reason: o.reason || null,
    lines: Array.isArray(o.lines) ? o.lines : [],
    table: { hashes: o.hashes || {}, facts: o.facts && typeof o.facts === 'object' ? o.facts : {}, wide: o.wide || {}, links: o.links && typeof o.links === 'object' ? o.links : {} },
    wideHits: new Set(Object.keys(o.wide || {})),
    wideAll: !!o.wide_all,
    tree: o.tree,
    core: { digest: o.core_digest },
    envFileTokens: new Map(Array.isArray(o.env_file_tokens) ? o.env_file_tokens : []),
    neverGlobs: Array.isArray(o.never) ? o.never : [],
    // A34: the digest reads only the hashes and the inert globs; a spine.json without inert has nothing inert (safe)
    coreMembers: Array.isArray(o.core_members) ? o.core_members.map(String) : [],
    inert: Array.isArray(o.inert) ? o.inert.map(String) : [],
  };
}

// A34: the whole-tree digest of this run (gateFpUnclaimed; no claim set). null when it cannot be computed (gateKeyFor
// then puts the tree digest on every NARROW key: reuse is lost, never safety).
function gateVerdictUnclaimed(spine, keys, opts) {
  try {
    const entries = keys.files.map((f) => ({ file: f.file, deps: f.deps, unresolved: f.unresolved, wide: f.cls === 'WIDE', error: keys.errors.has(f.file) }));
    return gateFpUnclaimed(spine, entries, { log: (opts && opts.log) || (() => {}) });
  } catch {
    return null;
  }
}

// The five spine components of this run as row components (same digests gateFpComponents puts on a row).
function gateVerdictSpineComponents(spine) {
  const out = {};
  const lines = (spine && spine.lines) || [];
  const one = (tag) => lines.find((l) => Array.isArray(l) && l[0] === tag) || null;
  if (one('gate')) out.gate = one('gate')[1];
  if (spine && spine.core && /^[0-9a-f]{64}$/.test(String(spine.core.digest || ''))) out.core = spine.core.digest;
  if (one('installed')) out.installed = one('installed')[1];
  const env = lines.filter((l) => Array.isArray(l) && l[0] === 'env').map((l) => gateFpLineText(l)).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  out.env = sha256Bytes(env.map((t) => t + '\n').join(''));
  if (one('platform')) out.platform = sha256Bytes(gateFpLineText(one('platform')));
  if (spine && /^[0-9a-f]{64}$/.test(String(spine.tree || ''))) out.tree = spine.tree;
  for (const k of Object.keys(out)) if (!/^[0-9a-f]{64}$/.test(String(out[k]))) delete out[k];
  return out;
}

// == store bucketing: one pass over the scan, then each (file, leg) fold sees only its own rows ==
// Run-level rows go to every file; a `clean` row only to its own leg (the TTL horizon is per leg, R9, §11 A4);
// a corrupt line that cannot be attributed to a file goes to every file (A5).
function gateVerdictBucket(items) {
  const runLevel = [];
  const byFile = new Map();
  for (const it of items || []) {
    if (!it) continue;
    let file;
    if (it.ok) file = it.row.type === 'start' || it.row.type === 'finish' ? it.row.file : undefined;
    else file = it.file;
    if (file === undefined) { runLevel.push(it); continue; }
    if (!byFile.has(file)) byFile.set(file, []);
    byFile.get(file).push(it);
  }
  return { runLevel, byFile };
}

function gateVerdictItemsFor(bucket, file, leg) {
  const own = bucket.byFile.get(file) || [];
  const run = bucket.runLevel.filter((it) => !(it.ok && it.row.type === 'clean' && (it.row.leg || 'unit') !== leg));
  return run.concat(own);
}

function gateVerdictRuns(items) {
  const runs = new Map();
  for (const it of items || []) {
    if (!it || !it.ok) continue;
    const r = it.row;
    if (r.type !== 'run_start' && r.type !== 'run_end') continue;
    const run = runs.get(r.run_id) || { start: null, end: null };
    if (r.type === 'run_start' && !run.start) run.start = r;
    if (r.type === 'run_end' && !run.end) run.end = r;
    runs.set(r.run_id, run);
  }
  return runs;
}

// The finish row a fold's passRow names (the decisive PASS on the current key).
function gateVerdictPassRow(items, fold, file, leg, key) {
  if (!fold || !fold.passRow) return null;
  for (const it of items) {
    if (!it.ok) continue;
    const r = it.row;
    if (r.type === 'finish' && r.run_id === fold.passRow.run_id && r.file === file && (r.leg || 'unit') === leg && r.key === key) return r;
  }
  return null;
}

// Independent re-check (PRD-2 D5, A1): a reusable PASS row's stored gate, core, installed, env and platform equal the
// spine's digests for this run, and a WIDE row's tree equals the current tree. Returns null when it holds, else the
// first component that differs.
function gateVerdictRecheck(row, spineComp) {
  const c = (row && row.components) || {};
  for (const k of GATE_VERDICT_SPINE_KEYS) {
    const want = spineComp[k] === undefined ? null : spineComp[k];
    const got = c[k] === undefined ? null : c[k];
    if (want === null || got !== want) return k;
  }
  if (c.class === 'WIDE' && (!spineComp.tree || c.tree !== spineComp.tree)) return 'tree';
  return null;
}

// == keys.json (A1): {runner:{name, version}, files:[{file, class, deps, unknown, error}], errors:[{file, error}]} ==
function gateVerdictDeps(deps) {
  const out = [];
  for (const d of Array.isArray(deps) ? deps : []) {
    if (typeof d === 'string') out.push(d);
    else if (Array.isArray(d) && typeof d[0] === 'string') out.push(d[0]);
    else if (d && typeof d === 'object' && typeof d.path === 'string') out.push(d.path);
  }
  return out;
}

function gateVerdictKeys(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.files)) return null;
  const errors = new Map();
  for (const e of Array.isArray(raw.errors) ? raw.errors : []) if (e && typeof e.file === 'string') errors.set(e.file, String(e.error || 'error'));
  const files = [];
  const seen = new Set();
  for (const f of raw.files) {
    const file = typeof f === 'string' ? f : f && typeof f.file === 'string' ? f.file : null;
    if (!file || seen.has(file)) continue;
    seen.add(file);
    const o = typeof f === 'object' ? f : {};
    if (o.unknown === true && !errors.has(file)) errors.set(file, 'unknown closure');
    if (typeof o.error === 'string' && !errors.has(file)) errors.set(file, o.error);
    files.push({ file, cls: o.class === 'WIDE' ? 'WIDE' : 'NARROW', deps: gateVerdictDeps(o.deps), unresolved: Number.isInteger(o.unresolved) ? o.unresolved : 0 });
  }
  for (const file of errors.keys()) if (!seen.has(file)) { seen.add(file); files.push({ file, cls: 'NARROW', deps: [], unresolved: 0 }); }
  files.sort((a, b) => gateVerdictCmpStr(a.file, b.file));
  const runner = raw.runner && typeof raw.runner === 'object' ? raw.runner : {};
  const argv = Array.isArray(runner.argv) && runner.argv.every((a) => typeof a === 'string') ? runner.argv : null;
  return { files, errors, runner: { name: typeof runner.name === 'string' ? runner.name : null, version: typeof runner.version === 'string' ? runner.version : null, argv } };
}

// == gateSelect (D5): every file of keys.json gets a decision ==
// run = spine.json contents; keys = gateVerdictKeys(); scan = gateStoreScan result or null (clean or unreadable).
function gateSelect(run, keys, scan, opts) {
  const o = opts || {};
  const now = Number.isFinite(o.now) ? o.now : Date.now();
  const spine = gateVerdictSpineLoad(run.spine);
  const spineComp = gateVerdictSpineComponents(spine);
  const never = gateNeverCompile(spine.neverGlobs, { log: () => {} });
  const leg = run.leg || 'unit';
  const items = scan ? scan.items : [];
  const bucket = gateVerdictBucket(items);
  const live = o.liveRuns || new Set();
  const out = [];
  const version = keys.runner.version || run.runner_version || '-';
  const name = run.runner;
  const solo = new Set(Array.isArray(run.solo) ? run.solo : []);
  // A34: the whole-tree digest, computed once before any key (the caller may hand in the one it already made)
  const unclaimed = o.unclaimed !== undefined ? o.unclaimed : gateVerdictUnclaimed(spine, keys);
  const unclaimedDigest = unclaimed && unclaimed.digest ? unclaimed.digest : null;
  for (const f of keys.files) {
    const d = { file: f.file, key_now: null, components: null, class: null, decision: 'run', why: null, source: null };
    out.push(d);
    let k = null;
    try {
      // the runner line is a per-run fact the adapter reports (keys.runner: the argv the runner really received, A1 / F1
      // gateKeyFor entry); without one the spine's own passthrough argv is used. gate/core/installed/env/platform stay spine-only.
      k = gateKeyFor(spine, { file: f.file, runner: { name, version, argv: keys.runner.argv || run.argv || [] }, deps: f.deps, unresolved: f.unresolved, wide: f.cls === 'WIDE', unclaimed: unclaimedDigest });
    } catch (e) {
      k = { key: null, reason: 'key-error' };
    }
    if (k && k.key) { d.key_now = k.key; d.components = k.components; d.class = k.class; }
    if (run.phase === 'solo') { d.decision = solo.has(f.file) ? 'run' : 'skip'; d.why = solo.has(f.file) ? 'solo' : 'not-solo'; continue; }
    const nv = never.match(f.file);
    if (nv && nv.never) { d.why = 'never-set'; continue; }
    if (keys.errors.has(f.file)) { d.why = 'keys-error: ' + keys.errors.get(f.file); continue; }
    if (!d.key_now) { d.why = 'key-unknown' + (k && k.reason ? ': ' + k.reason : ''); continue; }
    if (run.clean) { d.why = 'clean'; continue; }
    if (!scan || scan.source === 'unavailable') { d.why = 'store-unavailable'; continue; }
    // the adapter-independent components must equal the ones recorded at run_start (spine.json not tampered)
    const drift = GATE_VERDICT_SPINE_KEYS.find((c) => (d.components[c] || null) !== (o.startComponents ? o.startComponents[c] || null : d.components[c] || null));
    if (drift) { d.why = 'spine-drift: ' + drift; continue; }
    const fi = gateVerdictItemsFor(bucket, f.file, leg);
    const fold = gateFold(fi, { key: d.key_now, components: d.components }, now, { file: f.file, leg, resume: !!run.resume, liveRuns: live, source: scan.source });
    d.fold = fold.state;
    d.streak = fold.flakyPasses;
    if (fold.state === 'SUSPECT_KILLER') { d.decision = 'solo'; d.why = 'suspect-killer'; continue; }
    if (fold.reuse !== 'PASS') { d.why = fold.state === 'NEVER_RUN' ? fold.reason : fold.state.toLowerCase() + (fold.reason && fold.reason !== fold.state.toLowerCase() ? ': ' + fold.reason : ''); continue; }
    const row = gateVerdictPassRow(fi, fold, f.file, leg, d.key_now);
    const bad = row ? gateVerdictRecheck(row, spineComp) : 'pass-row-missing';
    if (bad) { d.why = 'recheck: ' + bad; continue; }
    d.decision = 'reuse';
    d.why = 'reuse';
    d.source = { run_id: row.run_id, at: row.at };
  }
  return out;
}

// == `do-it gate decide --run-dir D` (internal, run-free; A1, D4) ==
function gateDecideCmd(ctx, args) {
  const dirFlag = args.flags['run-dir'];
  if (typeof dirFlag !== 'string' || !dirFlag) throw fail('USAGE', 1, { message: 'gate decide requires --run-dir D' });
  const dir = path.resolve(ctx.cwd, dirFlag);
  const runR = gateVerdictReadJson(path.join(dir, 'spine.json'), BULK_READ_CAP);
  if (!runR.value || typeof runR.value !== 'object') throw fail('GATE_DECIDE_REFUSED', 1, { message: 'run directory has no readable spine.json', run_dir: dir });
  const run = runR.value;
  if (!/^g-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4}$/.test(String(run.run_id || ''))) throw fail('GATE_DECIDE_REFUSED', 1, { message: 'spine.json names no valid run_id' });
  const keysR = gateVerdictReadJson(path.join(dir, 'keys.json'), BULK_READ_CAP);
  const keys = keysR.value ? gateVerdictKeys(keysR.value) : null;
  if (!keys) throw fail('GATE_DECIDE_REFUSED', 1, { message: 'keys.json missing or unreadable', run_id: run.run_id });
  let scan = null;
  let startComponents = null;
  let liveRuns = new Set();
  if (!run.clean) {
    // clean mode never opens the store (G-5, D16); otherwise the run must exist in the store (adversarial: a copied or
    // forged run directory never yields a run list, D4)
    const store = run.store_dir ? { backend: 'local', dir: run.store_dir } : null;
    scan = gateStoreScan(store);
    if (scan.source === 'unavailable') throw fail('GATE_DECIDE_REFUSED', 1, { message: 'store unreadable', run_id: run.run_id });
    const start = scan.items.find((it) => it.ok && it.row.type === 'run_start' && it.row.run_id === run.run_id);
    if (!start) throw fail('GATE_DECIDE_REFUSED', 1, { message: 'no run_start row for ' + run.run_id + ' in the store', run_id: run.run_id });
    startComponents = start.row.components || {};
    liveRuns = gateStoreLiveRuns(scan.items);
    liveRuns.delete(run.run_id);
  }
  const unclaimed = gateVerdictUnclaimed(gateVerdictSpineLoad(run.spine), keys, { log: (m) => process.stderr.write(m + '\n') });
  const files = gateSelect(run, keys, scan, { now: Date.now(), startComponents, liveRuns, unclaimed });
  const list = files.filter((d) => d.decision === 'run').map((d) => d.file);
  const decision = {
    schema: 'do-it-gate-decision/1',
    run_id: run.run_id,
    phase: run.phase || 'main',
    leg: run.leg || 'unit',
    scope: run.scope,
    clean: !!run.clean,
    resume: !!run.resume,
    at: new Date().toISOString(),
    runner: { name: run.runner, version: keys.runner.version || run.runner_version || '-' },
    // A33: adapters put this digest on their own NARROW keys (the `@unclaimed/` dep line) so they compose the spine's key
    unclaimed: unclaimed ? unclaimed.digest : null,
    unclaimed_stats: unclaimed ? { unclaimed: unclaimed.unclaimed, claimed: unclaimed.claimed, inert: unclaimed.inert, total: unclaimed.total } : null,
    files,
  };
  atomicWrite(path.join(dir, 'decision.json'), Buffer.from(JSON.stringify(decision) + '\n', 'utf8'));
  const runList = { schema: 'do-it-gate-run-list/1', run_id: run.run_id, files: list, entries: files.filter((d) => d.decision === 'run').map((d) => ({ file: d.file, key: d.key_now, why: d.why })) };
  atomicWrite(path.join(dir, 'run-list.json'), Buffer.from(JSON.stringify(runList) + '\n', 'utf8'));
  return { outcome: 'GATE_DECIDED', exit: 0, run_id: run.run_id, run: list.length, reuse: files.filter((d) => d.decision === 'reuse').length, solo: files.filter((d) => d.decision === 'solo').map((d) => d.file) };
}

// == composition (D7) ==
// in: {runId, leg, scope, decision (main, or null when decide failed), keysFiles, fresh: Map file -> finish row,
//   freshStarts: Set file, soloKilled: Set, runnerExit, runnerSignal, startFailed, interrupted, report, reportExpected,
//   items (store scan for the re-check, own rows excluded), resume, liveRuns, spineComp, now}
function gateVerdictCompose(input) {
  const i = input;
  const leg = i.leg || 'unit';
  const decMap = new Map();
  for (const d of (i.decision && i.decision.files) || []) decMap.set(d.file, d);
  // the listed files: the decision's, plus every file keys.json or this run's own rows name (a decision.json that lost
  // a file can never shrink the total; such a file is unsatisfied unless it has a fresh result)
  const listed = Array.from(new Set([...decMap.keys(), ...(i.keysFiles || []), ...(i.freshStarts || []), ...i.fresh.keys()]));
  listed.sort(gateVerdictCmpStr);
  const bucket = gateVerdictBucket(i.items || []);
  const runs = gateVerdictRuns(i.items || []);
  const files = [];
  const counts = { total: listed.length, passed: 0, reused: 0, ran: 0, skipped: 0, failed: 0, unsatisfied: 0, finished: 0 };
  const sources = new Map();
  for (const file of listed) {
    const d = decMap.get(file) || null;
    const row = i.fresh.get(file) || null;
    const e = { file, decision: d ? d.decision : 'run', status: null, reason: null, row, source: null };
    files.push(e);
    if (row) {
      counts.ran++;
      counts.finished++;
      let res = row.result === 'DESELECTED' ? 'SKIPPED' : row.result;
      if (res === 'PASS' && !gatePassInvariant(row)) res = 'FAIL';
      if (res === 'PASS') { e.status = 'pass'; counts.passed++; } else if (res === 'SKIPPED') { e.status = 'skipped'; counts.skipped++; } else { e.status = 'failed'; e.reason = 'FAIL'; counts.failed++; }
      continue;
    }
    if (d && d.decision === 'reuse' && d.key_now) {
      // satisfied-reused only if still reusable now: compose never trusts the pre-run decision as the record
      const fi = gateVerdictItemsFor(bucket, file, leg);
      const fold = gateFold(fi, { key: d.key_now, components: d.components }, i.now, { file, leg, resume: !!i.resume, liveRuns: i.liveRuns || new Set(), source: 'local' });
      const pr = fold.reuse === 'PASS' ? gateVerdictPassRow(fi, fold, file, leg, d.key_now) : null;
      if (pr && !gateVerdictRecheck(pr, i.spineComp || {})) {
        e.status = 'reused';
        e.source = { run_id: pr.run_id, at: pr.at };
        counts.passed++;
        counts.reused++;
        const s = sources.get(pr.run_id) || { run_id: pr.run_id, rows: 0, oldest_at: pr.at, newest_at: pr.at, ended: false, resumed: false };
        s.rows++;
        if (Date.parse(pr.at) < Date.parse(s.oldest_at)) s.oldest_at = pr.at;
        if (Date.parse(pr.at) > Date.parse(s.newest_at)) s.newest_at = pr.at;
        const run = runs.get(pr.run_id);
        s.ended = !!(run && run.end);
        s.resumed = !(run && run.end) || run.end.verdict === 'GATE_INTERRUPTED';
        sources.set(pr.run_id, s);
        continue;
      }
    }
    e.status = 'unsatisfied';
    e.reason = i.soloKilled && i.soloKilled.has(file) ? 'suspect_killer' : 'no_result';
    counts.unsatisfied++;
  }
  const sourceRuns = Array.from(sources.values()).sort((a, b) => gateVerdictCmpStr(a.oldest_at, b.oldest_at) || gateVerdictCmpStr(a.run_id, b.run_id));
  const oldest = sourceRuns.length ? sourceRuns.reduce((m, s) => (Date.parse(s.oldest_at) < Date.parse(m) ? s.oldest_at : m), sourceRuns[0].oldest_at) : null;
  // taint (D20): evidence that PASS rows may be wrong; interruption is not taint (A4)
  let tainted = false;
  let taintReason = null;
  const runnerFailedQuietly = !i.interrupted && !i.startFailed && i.runnerExit !== 0 && i.runnerExit !== null && counts.failed === 0;
  if (!i.interrupted && !i.startFailed) {
    const rep = i.report;
    if (runnerFailedQuietly) { tainted = true; taintReason = 'runner exited ' + i.runnerExit + ' with no failing file'; } else if (i.reportExpected && !rep) { tainted = true; taintReason = 'runner report missing'; } else if (rep) {
      const n = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
      if (n(rep.unhandled_errors)) { tainted = true; taintReason = 'unhandled errors: ' + n(rep.unhandled_errors); } else if (n(rep.force_exited_workers)) { tainted = true; taintReason = 'force-exited workers: ' + n(rep.force_exited_workers); } else if (n(rep.open_handles)) { tainted = true; taintReason = 'open handles: ' + n(rep.open_handles); } else if (rep.tainted === true) { tainted = true; taintReason = typeof rep.reason === 'string' && rep.reason ? rep.reason : 'runner reported taint'; }
    }
  }
  // verdict head precedence: interrupted, then failed or unsatisfied files, then runner exit, then taint, then zero files
  // and zero-pass (D7)
  let head = null;
  let outcome;
  const bad = files.filter((e) => e.status === 'failed' || e.status === 'unsatisfied');
  if (i.interrupted) {
    head = 'interrupted after ' + counts.finished + ' of ' + counts.total + ' files';
    outcome = 'GATE_INTERRUPTED';
  } else if (i.startFailed) {
    head = 'runner did not start: exit 127';
    outcome = 'GATE_FAIL';
  } else if (bad.length) {
    const shown = bad.slice(0, 5).map((e) => e.file + (e.reason === 'no_result' ? ' no result' : e.reason === 'suspect_killer' ? ' suspect-killer' : ''));
    head = bad.length + ' of ' + counts.total + ' files FAIL (' + shown.join(', ') + (bad.length > 5 ? ', +' + (bad.length - 5) + ' more' : '') + ')';
    outcome = 'GATE_FAIL';
  } else if (runnerFailedQuietly) {
    head = 'runner exited ' + i.runnerExit + ' with no failing file';
    outcome = 'GATE_FAIL';
  } else if (tainted) {
    head = 'tainted: ' + taintReason;
    outcome = 'GATE_FAIL';
  } else if (counts.total === 0) {
    head = '0 test files listed';
    outcome = 'GATE_FAIL';
  } else if (counts.passed === 0) {
    head = '0 files PASS (all ' + counts.total + ' skipped)';
    outcome = 'GATE_FAIL';
  } else if (counts.passed + counts.skipped !== counts.total) {
    head = (counts.total - counts.passed - counts.skipped) + ' of ' + counts.total + ' files FAIL';
    outcome = 'GATE_FAIL';
  } else outcome = counts.reused > 0 ? 'GATE_PASS_COMPOSED' : 'GATE_PASS_FRESH';
  return {
    outcome, head, files, counts, tainted, taint_reason: taintReason,
    source_runs: sourceRuns.map((s) => ({ run_id: s.run_id, rows: s.rows, oldest_at: s.oldest_at, newest_at: s.newest_at, ended: s.ended })),
    resumed_from: sourceRuns.filter((s) => s.resumed).map((s) => s.run_id),
    oldest_reused_at: oldest,
    failed_files: bad.map((e) => ({ file: e.file, reason: e.reason, failure_ref: e.row && e.row.failure_ref ? e.row.failure_ref : null })),
  };
}

// == the verdict line (D8, CONTRACT §4.3) ==
function gateVerdictLine(v) {
  const c = v.counts;
  const n = v.source_runs.length;
  const mid = c.reused + ' reused from ' + n + (n === 1 ? ' run' : ' runs') + ' (oldest ' + (v.oldest_reused_at ? gateVerdictMinute(v.oldest_reused_at) : 'none') + ') · ' +
    c.ran + ' ran now · ' + c.skipped + ' skipped · ' + (v.flaky_excluded || 0) + ' flaky-excluded';
  const tail = '] run=' + v.run_id + (v.dirty ? ' · for WORKING TREE (dirty), not ' + (v.head_sha ? v.head_sha.slice(0, 12) : 'no-commit') : '');
  if (v.outcome === 'GATE_PASS_COMPOSED') return '[COMPOSED ' + v.scope + ': ' + c.passed + '/' + c.total + ' files PASS · ' + mid + tail;
  if (v.outcome === 'GATE_PASS_FRESH') return '[FRESH ' + v.scope + ': ' + c.passed + '/' + c.total + ' files PASS · ' + mid + tail;
  return '[FAIL ' + v.scope + ': ' + v.head + ' · ' + mid + tail;
}

// == post-run folds: FLAKY / UNSTABLE counting, unstable[], prior FAILs on the same key (V2 D17, D18, D21) ==
// items = store scan including this run's rows; a synthetic run_end for this run is appended so its own PASS rows
// count as a completed run's (the real run_end is written right after).
function gateVerdictAfter(items, input) {
  const i = input;
  const leg = i.leg || 'unit';
  const pos = items.length ? Math.max(...items.map((it) => it.pos)) + 1 : 0;
  const synthetic = { pos, ok: true, row: { schema: 'do-it-gate-result/1', type: 'run_end', run_id: i.runId, at: new Date(i.now).toISOString(), tainted: !!i.tainted, verdict: i.outcome === 'GATE_INTERRUPTED' ? 'GATE_INTERRUPTED' : 'GATE_FAIL' } };
  const all = items.concat([synthetic]);
  const bucket = gateVerdictBucket(all);
  const live = new Set(i.liveRuns || []);
  live.delete(i.runId);
  const flaky = [];
  const unstable = [];
  const prior = new Map();
  for (const d of i.decisionFiles || []) {
    if (!d.key_now) continue;
    const fi = gateVerdictItemsFor(bucket, d.file, leg);
    const fold = gateFold(fi, { key: d.key_now, components: d.components }, i.now, { file: d.file, leg, resume: false, liveRuns: live, source: 'local' });
    if (fold.state === 'FLAKY' || fold.state === 'UNSTABLE_UNDER_REUSE') flaky.push(d.file);
    if (fold.state === 'UNSTABLE_UNDER_REUSE') unstable.push(d.file);
    let p = false;
    for (const it of fi) {
      if (!it.ok) continue;
      const r = it.row;
      if (r.type === 'finish' && r.run_id !== i.runId && r.key === d.key_now && (r.leg || 'unit') === leg && r.result === 'FAIL') { p = true; break; }
    }
    prior.set(d.file, p);
  }
  return { flaky, unstable, prior };
}

// == fold every (file, leg) at its newest key (gate results, quarantine view) ==
function gateVerdictFoldAll(items, now, opts) {
  const o = opts || {};
  const bucket = gateVerdictBucket(items);
  const newest = new Map();
  for (const it of items) {
    if (!it.ok || it.row.type !== 'finish') continue;
    const k = it.row.file + '\0' + (it.row.leg || 'unit');
    const prev = newest.get(k);
    if (!prev || it.pos > prev.pos) newest.set(k, { pos: it.pos, row: it.row });
  }
  const out = [];
  for (const [k, n] of newest) {
    const [file, leg] = k.split('\0');
    const fi = gateVerdictItemsFor(bucket, file, leg);
    const fold = gateFold(fi, { key: n.row.key, components: n.row.components || {} }, now, { file, leg, resume: !!o.resume, liveRuns: o.liveRuns || new Set(), source: 'local' });
    out.push({ file, leg, newest: n.row, fold, items: fi });
  }
  out.sort((a, b) => gateVerdictCmpStr(a.file, b.file) || gateVerdictCmpStr(a.leg, b.leg));
  return out;
}

// == quarantine view (V2 D22): derived, rebuilt at the end of every run, never read for a decision ==
function gateVerdictFlakyView(items, now) {
  const files = [];
  for (const f of gateVerdictFoldAll(items, now)) {
    if (f.fold.state !== 'FLAKY' && f.fold.state !== 'UNSTABLE_UNDER_REUSE') continue;
    const onKey = f.items.filter((it) => it.ok && it.row.type === 'finish' && it.row.key === f.newest.key && (it.row.leg || 'unit') === f.leg);
    let since = null;
    if (f.fold.state === 'UNSTABLE_UNDER_REUSE') {
      const cleanFails = f.items.filter((it) => it.ok && it.row.type === 'finish' && it.row.clean === true && it.row.result === 'FAIL' && (it.row.leg || 'unit') === f.leg);
      since = cleanFails.length ? cleanFails[cleanFails.length - 1].row.at : null;
    } else {
      const fails = f.items.filter((it) => it.ok && it.row.type === 'finish' && it.row.result === 'FAIL' && (it.row.leg || 'unit') === f.leg);
      const retried = onKey.filter((it) => it.row.retried === true);
      const last = [...fails, ...retried].sort((a, b) => a.pos - b.pos).pop();
      since = last ? last.row.at : null;
    }
    files.push({
      file: f.file, leg: f.leg, state: f.fold.state, key: f.newest.key, since,
      until: f.fold.unstableUntil ? new Date(f.fold.unstableUntil).toISOString() : null,
      streak: f.fold.flakyPasses || 0,
      run_ids: Array.from(new Set(onKey.map((it) => it.row.run_id))).slice(-5),
    });
  }
  return { schema: 'do-it-gate-flaky-view/1', built_at: new Date(now).toISOString(), files };
}

function gateVerdictWriteView(store, items, now) {
  const view = gateVerdictFlakyView(items, now);
  atomicWrite(path.join(store.dir, 'views', 'flaky.json'), Buffer.from(JSON.stringify(view, null, 2) + '\n', 'utf8'));
  return view;
}

// == `do-it gate results [--why FILE] [--json]` (D15; read-only, run-free, exit 0) ==
function gateVerdictAge(at, now) {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return '?';
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 60) return m + ' min';
  if (m < 2880) return Math.floor(m / 60) + ' h';
  return Math.floor(m / 1440) + ' d';
}

function gateResultsCmd(ctx, args) {
  const f = args.flags;
  const now = Date.now();
  const store = gateStoreOpen({ cwd: ctx.cwd, env: ctx.env });
  const scan = gateStoreScan(store);
  const items = scan.items;
  const runs = gateVerdictRuns(items);
  const live = gateStoreLiveRuns(items);
  const folds = gateVerdictFoldAll(items, now, { liveRuns: live });
  const lastClean = {};
  for (const it of items) {
    if (!it.ok || it.row.type !== 'clean') continue;
    const run = runs.get(it.row.run_id);
    if (run && run.end && run.end.tainted === true) continue;
    lastClean[it.row.leg || 'unit'] = { run_id: it.row.run_id, at: it.row.at, started_at: run && run.start ? run.start.at : it.row.at };
  }
  const rows = folds.map((x) => ({
    file: x.file, leg: x.leg, state: x.fold.state, reason: x.fold.reason, key: x.newest.key,
    last_result: x.newest.result, at: x.newest.at, run_id: x.newest.run_id,
    source_run: x.fold.passRow ? x.fold.passRow.run_id : null, flaky_passes: x.fold.flakyPasses,
    unstable_until: x.fold.unstableUntil ? new Date(x.fold.unstableUntil).toISOString() : null,
  }));
  // red-baseline (V2 D21): files whose newest finish on their newest key is FAIL; a baseline, never a discount
  const failSet = folds.filter((x) => x.newest.result === 'FAIL').map((x) => ({ file: x.file, leg: x.leg, key: x.newest.key, run_id: x.newest.run_id, at: x.newest.at, failure_ref: x.newest.failure_ref || null }));
  const header = '[gate-results] store ' + (store ? store.dir : 'none') + ' · ' + scan.source + ' · corrupt: ' + scan.corrupt + ' · last clean: ' +
    (Object.keys(lastClean).length ? Object.keys(lastClean).sort().map((l) => l + ' ' + lastClean[l].run_id + ' (' + gateVerdictMinute(lastClean[l].at) + ')').join(', ') : 'none');
  const say = [header];
  const out = { outcome: 'GATE_RESULTS', exit: 0, store: store ? store.dir : null, source: scan.source, corrupt: scan.corrupt, last_clean: lastClean, files: rows, fail_set: failSet };
  if (typeof f.why === 'string') {
    const file = f.why;
    const mine = folds.filter((x) => x.file === file && (f.leg === undefined || x.leg === f.leg));
    const why = [];
    for (const x of mine) {
      const prefix = mine.length > 1 ? '[' + x.leg + '] ' : '';
      const newest = x.newest;
      // newest PASS row on another key: which component changed
      let otherPass = null;
      for (const it of x.items) {
        if (it.ok && it.row.type === 'finish' && it.row.result === 'PASS' && it.row.key !== newest.key && (it.row.leg || 'unit') === x.leg) otherPass = it.row;
      }
      if (otherPass) for (const l of gateWhy(otherPass.components || {}, newest.components || {}, { store })) why.push(prefix + l);
      const st = x.fold.state;
      if (st === 'EXPIRED' && x.fold.passRow) {
        const at = Date.parse(x.fold.passRow.at);
        why.push(prefix + (at < now - GATE_VERDICT_DAY_MS ? 'EXPIRED 24 h' : 'EXPIRED older than last clean'));
      } else if (st === 'FLAKY') why.push(prefix + 'FLAKY ' + x.fold.flakyPasses + ' of 2');
      else if (st === 'UNSTABLE_UNDER_REUSE') why.push(prefix + 'UNSTABLE until ' + new Date(x.fold.unstableUntil).toISOString());
      else if (x.fold.reason === 'tainted-run') why.push(prefix + 'tainted run ' + newest.run_id);
      else why.push(prefix + st + (x.fold.reason ? ' (' + x.fold.reason + ')' : ''));
    }
    if (!mine.length) why.push('no rows for ' + file);
    out.why = why;
    say.push(...why);
  } else {
    for (const r of rows) say.push(r.state + ' ' + r.file + (r.leg !== 'unit' ? ' [' + r.leg + ']' : '') + ' key ' + String(r.key).slice(0, 12) + ' last ' + r.last_result + ' ' + gateVerdictAge(r.at, now) + ' ago run ' + r.run_id);
  }
  out.say = say;
  return out;
}

// rows mirrored by the adapter into the run directory (used only when the store cannot be read)
function gateVerdictMirrorRows(file) {
  let bytes = null;
  try { bytes = readRegularFile(file, BULK_READ_CAP); } catch { return []; }
  const out = [];
  bytes.toString('utf8').split('\n').forEach((raw, pos) => {
    if (!raw.trim()) return;
    const row = gateRowParse(raw);
    if (row) out.push({ pos, ok: true, row });
  });
  return out;
}

function gateVerdictRemoveDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* swept later by age */ }
}

// ---- handoff.mjs ----
const HANDOFF_MAX_CHARS = 32000;
const HANDOFF_EVENTS = 5;
const HANDOFF_EVENT_CLIP = 700;

function handoffPath(ctx, runId) {
  return path.join(runDir(ctx, runId), 'handoff.md');
}

// Files a fresh process needs: the run's own files plus whatever the last result
// listed in resume.state_files. Declared files that are gone are returned as missing.
function collectStateFiles(ctx, runId, state) {
  const dir = runDir(ctx, runId);
  const found = [];
  const missing = [];
  const add = (abs, required) => {
    if (fs.existsSync(abs)) { if (!found.includes(abs)) found.push(abs); } else if (required) missing.push(abs);
  };
  for (const n of ['state.json', 'events.jsonl', 'ledger.json', 'owner-pack.json']) add(path.join(dir, n), n === 'state.json');
  add(path.join(ctx.home, 'finish-line.json'), false);
  add(path.join(ctx.home, 'plan', 'READINESS.json'), false);
  const declared = state.handoff_state && Array.isArray(state.handoff_state.state_files) ? state.handoff_state.state_files : [];
  for (const rel of declared) add(path.resolve(ctx.repo, rel), true);
  return { files: found, missing };
}

function nextActionOf(state) {
  const h = state.handoff_state;
  if (h && typeof h.next_action === 'string' && h.next_action.trim()) return h.next_action.trim();
  return 'run `do-it next --run ' + state.run_id + '` and follow its action';
}

function resumeCommand(runId) {
  return 'do-it resume --run ' + runId;
}

function lastEvents(ctx, runId, n) {
  let lines = [];
  try { lines = readText(eventsPath(ctx, runId), BULK_READ_CAP).split('\n').filter(Boolean); } catch { /* none yet */ }
  return lines.slice(-n).map((l) => (l.length > HANDOFF_EVENT_CLIP ? l.slice(0, HANDOFF_EVENT_CLIP) : l));
}

function renderHandoff(ctx, state, files, board, events) {
  const lines = [
    '# do-it handoff ' + state.run_id,
    '',
    'resume_prompt: You are the fresh conductor for run ' + state.run_id + '. Read this file, call `' + resumeCommand(state.run_id) + '`, then `do-it next` and follow it.',
    'run_status: ' + state.status,
    'next_action: ' + nextActionOf(state),
    '',
    'state_files:',
    ...files.map((f) => '- ' + f),
    '',
    'board:',
    board,
    '',
    'events (last ' + HANDOFF_EVENTS + '):',
    ...events.map((e) => '- ' + e),
    '',
  ];
  return lines.join('\n');
}

function runContinueHook(ctx, hook, file) {
  const r = cp.spawnSync(hook, [file], { env: ctx.env, cwd: ctx.cwd, stdio: 'ignore', timeout: 120000 });
  return { ok: !r.error && r.status === 0, status: r.error ? null : r.status, error: r.error ? r.error.code || 'spawn_error' : null };
}

function escalateHandoffCap(ctx, runId, state, cap) {
  packAppend(ctx, runId, [{
    kind: 'owner-gate',
    text: 'The handoff cap of ' + cap + ' was reached without a fresh conductor starting. Start one by hand (' + resumeCommand(runId) + ') or stop the run?',
    options: ['start by hand', 'stop run'],
    recommendation: 'start by hand',
    default: 'start by hand',
    reversible: true,
  }]);
  if (state.status !== 'ESCALATED') {
    const from = state.status;
    state.status = 'ESCALATED';
    writeState(ctx, state);
    appendEvent(ctx, runId, { event: 'handoff_escalated', stage: state.stage, host: state.host, verdict: 'ESCALATED', detail: { from, handoffs: state.handoffs, cap } });
  }
  return { outcome: 'ESCALATED', exit: 2, run_id: runId, status: 'ESCALATED', handoffs: state.handoffs, cap, message: 'handoff cap of ' + cap + ' reached; owner pack asks' };
}

// M3: write handoff.md, count the attempt, then start a fresh conductor through the
// host's continue hook (env DO_IT_HOST_CONTINUE, the handoff path as its only argument).
function cmdHandoff(ctx, args) {
  const runId = selectRunId(ctx, args.flags);
  const state = loadState(ctx, runId);
  const settings = loadSettings(ctx, args.sets).values.handoff;
  const cap = settings.max_per_run;
  if (state.handoffs >= cap) return escalateHandoffCap(ctx, runId, state, cap);

  const { files, missing } = collectStateFiles(ctx, runId, state);
  if (missing.length) throw fail('HANDOFF_PATH_INVALID', 1, { run_id: runId, missing });
  const board = renderBoard(rowsForRun(readFinishLine(ctx), runId, adoptsUnattributed(state)));
  const events = lastEvents(ctx, runId, HANDOFF_EVENTS);
  let text = renderHandoff(ctx, state, files, board, events);
  if (text.length > HANDOFF_MAX_CHARS) text = renderHandoff(ctx, state, files, board.slice(0, 1200), events.map((e) => e.slice(0, 200))).slice(0, HANDOFF_MAX_CHARS);
  const file = handoffPath(ctx, runId);
  atomicWrite(file, text);

  state.handoffs += 1;
  state.handoff_state = { ...(typeof state.handoff_state === 'object' && state.handoff_state ? state.handoff_state : {}), path: file, written_at: ctx.now(), state_files: (state.handoff_state && state.handoff_state.state_files) || [] };
  const hook = ctx.env.DO_IT_HOST_CONTINUE;
  const mode = settings.mode === 'ask' || !hook ? 'ask' : 'auto';
  writeState(ctx, state);
  appendEvent(ctx, runId, { event: 'handoff_written', stage: state.stage, host: state.host, verdict: mode, detail: { path: file, attempt: state.handoffs } });

  if (mode === 'ask') {
    const line = 'Run: ' + resumeCommand(runId) + '   (handoff: ' + file + ')';
    return { outcome: 'HANDOFF_ASK', exit: 2, run_id: runId, mode, handoffs: state.handoffs, handoff: file, command: line, say: [line] };
  }
  const hr = runContinueHook(ctx, hook, file);
  if (hr.ok) {
    appendEvent(ctx, runId, { event: 'handoff_started', stage: state.stage, host: state.host, verdict: 'HANDOFF_STARTED', detail: { attempt: state.handoffs } });
    return { outcome: 'HANDOFF_STARTED', exit: 0, run_id: runId, mode, handoffs: state.handoffs, handoff: file };
  }
  appendEvent(ctx, runId, { event: 'handoff_failed', stage: state.stage, host: state.host, verdict: 'HANDOFF_FAILED', detail: { attempt: state.handoffs, exit: hr.status, error: hr.error } });
  if (state.handoffs >= cap) return escalateHandoffCap(ctx, runId, state, cap);
  throw fail('HANDOFF_FAILED', 1, { run_id: runId, mode, handoffs: state.handoffs, handoff: file, hook_exit: hr.status, retry_allowed: true });
}

// ---- hash.mjs ----
function sha256Bytes(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(file) {
  return sha256Bytes(readRegularFile(file, BULK_READ_CAP));
}

function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}

// ---- init.mjs ----
const ENV_EXAMPLE_TEXT = [
  '# Credential NAMES only. Values live in the secrets provider named in',
  '# .do-it/settings.json (references only), never in this file.',
  '# Add one NAME= line per credential the project needs, with no value.',
  '',
].join('\n');

const GITIGNORE_LINES = ['.do-it/runs/', '.secrets/'];

function writeIfDifferent(file, text) {
  let current = null;
  try { current = readText(file); } catch { /* absent */ }
  if (current === text) return false;
  atomicWrite(file, text);
  return true;
}

function cmdInit(ctx, args) {
  const f = args.flags;
  const provider = f['secrets-provider'];
  const ref = f['secrets-ref'];
  const schema = loadSchemaFile('settings.schema.json');
  fs.mkdirSync(ctx.home, { recursive: true });
  const settingsFile = path.join(ctx.home, 'settings.json');
  let settings;
  let existed = fs.existsSync(settingsFile);
  if (existed) {
    try { settings = JSON.parse(readText(settingsFile)); } catch (e) {
      throw fail('SETTINGS_INVALID', 1, { errors: [{ file: settingsFile, pointer: '', message: 'JSON parse error: ' + e.message }] });
    }
  } else {
    settings = settingsClone(SETTINGS_DEFAULTS);
  }
  if (!isPlainObject(settings.secrets)) settings.secrets = settingsClone(SETTINGS_DEFAULTS.secrets);
  if (provider !== undefined) settings.secrets.provider = provider;
  if (ref !== undefined) settings.secrets.ref = ref;
  const secretHits = settingsScanSecrets(settings, '', []);
  if (secretHits.length) {
    throw fail('SETTINGS_SECRET_VALUE', 1, { errors: secretHits.map((k) => ({ file: settingsFile, key: k, pointer: '/' + k.split('.').join('/') })) });
  }
  const errors = validateSchema(schema, settings);
  if (errors.length) throw fail('SETTINGS_INVALID', 1, { errors: errors.map((e) => ({ file: settingsFile, pointer: e.pointer, message: e.message })) });

  const changed = [];
  if (writeIfDifferent(settingsFile, JSON.stringify(settings, null, 2) + '\n')) changed.push(settingsFile);
  const envExample = path.join(ctx.home, '.env.example');
  if (!fs.existsSync(envExample) && writeIfDifferent(envExample, ENV_EXAMPLE_TEXT)) changed.push(envExample);

  const ignoreFile = path.join(ctx.projectRepo || ctx.repo, '.gitignore');
  let ignoreText = '';
  try { ignoreText = readText(ignoreFile); } catch { /* absent */ }
  const present = new Set(ignoreText.split(/\r?\n/).map((l) => l.trim()));
  const missing = GITIGNORE_LINES.filter((l) => !present.has(l));
  if (missing.length) {
    const prefix = ignoreText.length && !ignoreText.endsWith('\n') ? '\n' : '';
    atomicWrite(ignoreFile, ignoreText + prefix + missing.join('\n') + '\n');
    changed.push(ignoreFile);
  }
  return {
    outcome: changed.length ? 'INIT_OK' : 'INIT_NOOP',
    exit: 0,
    root: ctx.root,
    home: ctx.home,
    changed,
    secrets: settings.secrets,
  };
}

// ---- install.mjs ----
function installSource() {
  const self = fileURLToPath(import.meta.url);
  if (path.basename(self) === 'do-it.mjs') return self;
  return path.join(path.dirname(self), '..', 'do-it.mjs');
}

function cmdInstall(ctx, args = { flags: {} }) {
  const source = installSource();
  if (!fs.existsSync(source)) throw fail('INSTALL_NO_BUILD', 1, { message: 'run node core/spine/build.mjs first', source });
  const binDir = ctx.env.DO_IT_BIN_DIR ? path.resolve(ctx.cwd, ctx.env.DO_IT_BIN_DIR) : path.join(ctx.userHome, '.do-it', 'bin');
  const dest = path.join(binDir, 'do-it');
  // --dry-run never touches disk: it reports the plan only (CP-04 part A, D1).
  if (args && args.flags && args.flags['dry-run']) return { outcome: 'INSTALL_PLANNED', exit: 0, dry_run: true, bin_dir: binDir, path: dest, version: DO_IT_VERSION, source };
  fs.mkdirSync(binDir, { recursive: true });
  atomicWrite(dest, readRegularFile(source, BULK_READ_CAP));
  fs.chmodSync(dest, 0o755);
  let printed = '';
  try {
    printed = cp.execFileSync(process.execPath, [dest, '--version'], { encoding: 'utf8', env: ctx.env, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    throw fail('INSTALL_VERIFY_FAILED', 1, { dest, message: 'installed file did not run: ' + e.message });
  }
  if (printed !== DO_IT_VERSION) throw fail('INSTALL_VERIFY_FAILED', 1, { dest, printed, expected: DO_IT_VERSION });
  return { outcome: 'INSTALLED', exit: 0, bin_dir: binDir, path: dest, version: printed, sha256: sha256File(dest) };
}

function loadCompanions(ctx) {
  const candidates = [
    path.join(path.dirname(installSource()), '..', 'companions.json'),
    path.join(ctx.root, 'core', 'companions.json'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return JSON.parse(readText(file));
  }
  throw fail('INSTALL_NO_COMPANIONS', 1, { message: 'core/companions.json not found', tried: candidates });
}

// Fallback for hosts without a plugin manifest: one `npx skills add` per
// required companion, in order, recorded per host so a re-run installs only the
// missing ones. Stops at the first failure (PARTIAL_FAILURE).
function cmdInstallCompanions(ctx, args) {
  const host = args.flags.host;
  const dry = !!args.flags['dry-run'];
  const required = loadCompanions(ctx).companions.filter((c) => c.required);
  const stateFile = path.join(ctx.home, 'companions-installed.json');
  let done = {};
  try { done = JSON.parse(readText(stateFile)); } catch { done = {}; }
  const have = new Set(done[host] || []);
  const cmdOf = (c) => ['skills', 'add', c.repo, '-a', host];
  const todo = required.filter((c) => !have.has(c.name));
  const finished = required.filter((c) => have.has(c.name)).map((c) => c.name);
  if (dry) {
    // Optional companions are listed (never installed by this command) so the owner can opt in by hand.
    const optional = loadCompanions(ctx).companions.filter((c) => !c.required && c.status === 'published');
    const lines = todo.map((c) => 'npx ' + cmdOf(c).join(' '));
    for (const c of optional) lines.push('optional: npx ' + cmdOf(c).join(' ') + '  # ' + c.name + ' ' + c.version);
    return { outcome: 'INSTALL_DRY_RUN', exit: 0, host, lines };
  }
  for (const c of todo) {
    const r = cp.spawnSync('npx', cmdOf(c), { encoding: 'utf8', env: ctx.env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status !== 0) {
      return {
        outcome: 'PARTIAL_FAILURE',
        exit: 1,
        host,
        failed: c.name,
        finished,
        missing: todo.slice(todo.indexOf(c)).map((x) => x.name),
        message: ((r.stderr || '') + (r.error ? String(r.error.message) : '')).trim(),
      };
    }
    finished.push(c.name);
    done[host] = finished.slice();
    atomicWriteJson(stateFile, done);
  }
  return { outcome: 'INSTALLED_COMPANIONS', exit: 0, host, finished, missing: [] };
}

// ---- ladder.mjs ----
// Failure ladder (D14, CONTRACT M1): FAILED, retry one tier up once with a
// written reason, second failure ESCALATED.
const TIER_UP = { T3: 'T2', T2: 'T1', T1: 'T1' };
const RETRY_REASON = 'retry after FAILED';
const LADDER_MAX_ATTEMPTS = 2;

function ladderEscalated(slice) {
  return (slice.attempts || 0) >= LADDER_MAX_ATTEMPTS;
}

// Called by `next`: every FAILED slice with one attempt is requeued one tier up.
// Returns the changes so the caller can log them.
function ladderRetry(state) {
  const changes = [];
  for (const s of state.slices) {
    if (s.status !== 'FAILED' || ladderEscalated(s)) continue;
    const from = s.tier || 'T2';
    s.tier = TIER_UP[from] || 'T1';
    s.escalations = (s.escalations || 0) + 1;
    s.status = 'READY';
    changes.push({ slice_id: s.id, from, to: s.tier, reason: RETRY_REASON });
  }
  return changes;
}

function escalationQuestion(slice) {
  return {
    kind: 'owner-gate',
    text: 'Slice ' + slice.id + ' failed twice (attempts ' + slice.attempts + ', last tier ' + (slice.tier || 'unknown') + ') and was escalated. How should it proceed?',
    options: ['re-plan slice', 'take over manually', 'drop slice'],
    recommendation: 're-plan slice',
    default: 're-plan slice',
    reversible: true,
  };
}

// ---- ledger.mjs ----
function ledgerPath(ctx, runId) {
  return path.join(ctx.home, 'runs', runId, 'ledger.json');
}

function readLedger(ctx, runId) {
  const l = readJsonIfExists(ledgerPath(ctx, runId));
  if (!l || !Array.isArray(l.rows)) return { schema: 'do-it-ledger/1', run_id: runId, rows: [] };
  return l;
}

function writeLedger(ctx, ledger) {
  const errors = validateSchema(loadSchemaFile('ledger.schema.json'), ledger);
  if (errors.length) throw fail('LEDGER_INVALID', 1, { errors });
  atomicWriteJson(ledgerPath(ctx, ledger.run_id), ledger);
}

// One row per id: the latest verdict wins, recorded_at is kept from the first write.
function ledgerUpsert(ledger, row) {
  const i = ledger.rows.findIndex((r) => r.row === row.row);
  if (i === -1) {
    ledger.rows.push(row);
  } else {
    ledger.rows[i] = { ...row, recorded_at: ledger.rows[i].recorded_at };
  }
}

// ---- legs.mjs ----
// Deploy legs (D17): the multi-leg cascade PARTIAL_FAILURE -> ROLLED_BACK -> re-verify,
// or ESCALATED when a compensation fails. Pure planning; record.mjs persists it.
const LEG_PASSED = 'DEPLOYED_VERIFIED';

function legsLookRolledBack(state, result) {
  if (result.rollback === true) return true;
  const legs = result.legs || [];
  if (legs.some((l) => l.state === 'ROLLED_BACK' || l.state === 'ROLLBACK_FAILED')) return true;
  const plan = state.deploy && state.deploy.rollback_plan;
  if (state.status === 'PARTIAL_FAILURE' && Array.isArray(plan) && plan.length) {
    return legs.length > 0 && legs.every((l) => plan.includes(l.leg) && !String(l.state).startsWith('DEPLOYED'));
  }
  return false;
}

function legRow(leg, resolved, now, extra) {
  const base = {
    evidence: leg.evidence || null,
    evidence_path: resolved ? resolved.path : null,
    evidence_sha256: resolved ? resolved.sha256 : null,
    real: false,
    reason: null,
    recorded_at: now,
    updated_at: now,
  };
  return { ...base, ...extra };
}

// Returns { runStatus, outcome, exit, deploy, ledgerRows, events, questions, flOps }.
function planDeploy(ctx, runId, state, result, resolveLeg) {
  const now = ctx.now();
  const legs = result.legs;
  const prev = state.deploy || { legs: [], rollback_plan: [], rollback_event_ts: null };
  const plan = { ledgerRows: [], events: [], questions: [], flOps: [] };

  if (legsLookRolledBack(state, result)) {
    const legStates = prev.legs.map((l) => ({ ...l }));
    const failedLegs = [];
    for (const leg of legs) {
      const r = resolveLeg(leg);
      const rolled = leg.state === 'ROLLED_BACK' && result.status !== 'failed';
      const existing = legStates.find((l) => l.leg === leg.leg);
      const entry = { leg: leg.leg, state: rolled ? 'ROLLED_BACK' : 'ROLLBACK_FAILED', evidence: leg.evidence || null, evidence_sha256: r ? r.sha256 : null, compensate: existing ? existing.compensate : null };
      if (existing) Object.assign(existing, entry); else legStates.push(entry);
      if (rolled) {
        plan.ledgerRows.push(legRow(leg, r, now, { row: 'ROLLBACK:' + leg.leg, verdict: 'VERIFIED' }));
        plan.ledgerRows.push(legRow(leg, null, now, { row: 'DEPLOY:' + leg.leg, verdict: 'IMPLEMENTED-NOT-VERIFIED', evidence: null, reason: 'rolled_back' }));
      } else {
        failedLegs.push({ leg: leg.leg, evidence: leg.evidence || null });
      }
    }
    if (failedLegs.length) {
      const f = failedLegs[0];
      plan.questions.push({
        kind: 'owner-gate',
        text: 'Rollback of leg ' + f.leg + ' failed (evidence: ' + (f.evidence || 'none') + '). The deploy is half rolled back; how should it be resolved?',
        options: ['retry rollback', 'manual rollback', 'leave as is'],
        recommendation: 'manual rollback',
        default: 'manual rollback',
        reversible: false,
      });
      plan.events.push({ event: 'rollback_failed', stage: result.stage, verdict: 'ESCALATED', detail: { legs: failedLegs.map((x) => x.leg) } });
      plan.runStatus = 'ESCALATED';
      plan.outcome = 'ESCALATED';
      plan.exit = 2;
      plan.deploy = { ...prev, legs: legStates };
      return plan;
    }
    const order = prev.rollback_plan || [];
    const complete = order.length > 0 && order.every((name) => (legStates.find((l) => l.leg === name) || {}).state === 'ROLLED_BACK');
    plan.deploy = { ...prev, legs: legStates, rollback_event_ts: complete ? now : prev.rollback_event_ts };
    if (complete) {
      plan.events.push({ event: 'rolled_back', stage: result.stage, verdict: 'ROLLED_BACK', ts: now, detail: { legs: order } });
      plan.runStatus = 'ROLLED_BACK';
      plan.outcome = 'ROLLED_BACK';
      plan.exit = 0;
    } else {
      plan.events.push({ event: 'rollback_recorded', stage: result.stage, verdict: null, detail: { legs: legs.map((l) => l.leg) } });
      plan.runStatus = state.status;
      plan.outcome = 'RECORDED';
      plan.exit = 0;
    }
    return plan;
  }

  const legStates = legs.map((leg) => {
    const r = resolveLeg(leg);
    return { leg: leg.leg, state: leg.state, evidence: leg.evidence || null, evidence_sha256: r ? r.sha256 : null, compensate: leg.compensate === undefined ? null : leg.compensate };
  });
  for (const leg of legs) {
    const r = resolveLeg(leg);
    const passed = leg.state === LEG_PASSED;
    plan.ledgerRows.push(legRow(leg, r, now, { row: 'DEPLOY:' + leg.leg, verdict: passed ? 'VERIFIED' : 'IMPLEMENTED-NOT-VERIFIED', reason: passed ? null : 'leg_' + String(leg.state).toLowerCase() }));
  }
  const passedLegs = legs.filter((l) => l.state === LEG_PASSED).map((l) => l.leg);
  const anyFailed = legs.some((l) => l.state === 'FAILED');
  const needsHuman = legs.some((l) => l.state === 'NEEDS_HUMAN');
  plan.deploy = { legs: legStates, rollback_plan: [], rollback_event_ts: prev.rollback_event_ts || null };
  if (anyFailed && passedLegs.length) {
    plan.deploy.rollback_plan = passedLegs.slice().reverse();
    plan.runStatus = 'PARTIAL_FAILURE';
    plan.outcome = 'PARTIAL_FAILURE';
    plan.exit = 1;
    plan.events.push({ event: 'partial_failure', stage: result.stage, verdict: 'PARTIAL_FAILURE', detail: { passed: passedLegs, failed: legs.filter((l) => l.state === 'FAILED').map((l) => l.leg) } });
  } else if (anyFailed) {
    plan.runStatus = 'FAILED';
    plan.outcome = 'DEPLOY_FAILED';
    plan.exit = 1;
    plan.events.push({ event: 'deploy_failed', stage: result.stage, verdict: 'FAILED', detail: { failed: legs.map((l) => l.leg) } });
  } else if (needsHuman) {
    plan.runStatus = 'NEEDS_HUMAN';
    plan.outcome = 'RECORDED';
    plan.exit = 2;
  } else if (passedLegs.length === legs.length) {
    plan.runStatus = 'PROVING';
    plan.outcome = 'RECORDED';
    plan.exit = EXIT_FOR_STATUS[result.status];
    plan.events.push({ event: 'deploy_verified', stage: result.stage, verdict: 'PROVING', detail: { legs: passedLegs } });
  } else {
    plan.runStatus = 'DEPLOYING';
    plan.outcome = 'RECORDED';
    plan.exit = EXIT_FOR_STATUS[result.status];
  }
  return plan;
}

// ROLLED_BACK -> DEPLOYING demands evidence written after the rollback event.
function staleLegsAfterRollback(state, legs, resolveLeg) {
  const ts = state.deploy && state.deploy.rollback_event_ts;
  if (!ts) return [];
  const cutoff = Date.parse(ts);
  const stale = [];
  for (const leg of legs) {
    const r = resolveLeg(leg);
    if (!r || r.mtime_ms < cutoff) stale.push(leg.leg);
  }
  return stale;
}

// ---- meter.mjs ----
function meterPath(ctx, runId) {
  return path.join(ctx.home, 'runs', runId, 'token-meter.jsonl');
}

// meter --append --row '<json>' (or the individual flags). A row without a
// source is refused and never appended (ruling D17, G-6).
function cmdMeter(ctx, args) {
  const f = args.flags;
  if (!f.append) throw fail('USAGE', 1, { message: 'meter requires --append' });
  const runId = selectRunId(ctx, f);
  loadState(ctx, runId);
  let input = {};
  if (f.row !== undefined) {
    try { input = JSON.parse(f.row); } catch (e) { throw fail('METER_ROW_INVALID', 1, { message: 'row is not JSON: ' + e.message }); }
  } else {
    for (const [flag, key] of [['tokens-in', 'tokens_in'], ['tokens-out', 'tokens_out'], ['cache-read', 'cache_read'], ['cache-write', 'cache_write']]) {
      if (f[flag] !== undefined) input[key] = Number(f[flag]);
    }
    if (f.source !== undefined) input.source = f.source;
    if (f.estimated !== undefined) input.estimated = f.estimated === true || f.estimated === 'true';
    for (const [flag, key] of [['slice-id', 'slice_id'], ['stage', 'stage'], ['persona', 'persona'], ['tier', 'tier'], ['model', 'model'], ['host', 'host'], ['event', 'event'], ['parent-id', 'parent_id']]) {
      if (f[flag] !== undefined) input[key] = f[flag];
    }
  }
  if (input.source === undefined || input.source === null || input.source === '') {
    throw fail('METER_SOURCE_REQUIRED', 1, { message: 'a meter row needs source: provider, estimate or unknown' });
  }
  const row = buildEventRow(ctx, runId, { ...input, event: input.event || 'meter' });
  for (const k of ['tokens_in', 'tokens_out', 'cache_read', 'cache_write']) row[k] = input[k] === undefined ? 0 : input[k];
  row.estimated = input.estimated === undefined ? false : input.estimated;
  row.source = input.source;
  if (input.extra !== undefined) row.extra = input.extra;
  const errors = validateSchema(loadSchemaFile('token-meter.schema.json'), row);
  if (errors.length) throw fail('METER_ROW_INVALID', 1, { errors });
  appendJsonLine(meterPath(ctx, runId), row);
  return { outcome: 'METER_APPENDED', exit: 0, run_id: runId, row };
}

// ---- next.mjs ----
const SLICE_TERMINAL = ['DONE', 'BLOCKED', 'ESCALATED'];
const STEP_CLASS = { code: 'deterministic', checkpoint: 'gather', decision: 'gather', persona: 'implementation' };
const STEP_ACTION = { code: 'RUN_CODE', checkpoint: 'CHECKPOINT', decision: 'CHECKPOINT', persona: 'SPAWN' };

function none(runId, reason, extra) {
  return { outcome: 'NEXT', exit: 0, run_id: runId, action: 'NONE', reason, ...(extra || {}) };
}

function sliceRunnable(state, s) {
  if (s.status !== 'READY' && s.status !== 'PENDING' && s.status !== undefined) return false;
  const deps = Array.isArray(s.depends_on) ? s.depends_on : [];
  return deps.every((d) => {
    const dep = state.slices.find((x) => x.id === d);
    return dep && dep.status === 'DONE';
  });
}

function nextSlice(ctx, state, runId) {
  const retried = ladderRetry(state);
  if (retried.length) {
    writeState(ctx, state);
    for (const c of retried) {
      appendEvent(ctx, runId, { event: 'tier_escalated', slice_id: c.slice_id, stage: state.stage, host: state.host, tier: c.to, verdict: 'RETRY', detail: { from: c.from, to: c.to, reason: c.reason } });
    }
  }
  const s = state.slices.find((x) => sliceRunnable(state, x));
  if (!s) return null;
  const klass = s.class || 'implementation';
  const out = {
    outcome: 'NEXT', exit: 0, run_id: runId, action: 'SPAWN', slice_id: s.id, lane: s.lane === undefined ? null : s.lane,
    tier: s.tier || CLASS_TIER[klass] || 'T2', class: klass, attempts: s.attempts || 0, escalations: s.escalations || 0,
  };
  if (out.escalations > 0) out.reason = RETRY_REASON;
  return out;
}

function nextWave(ctx, state, runId, fl) {
  const pipe = loadPipeline(ctx, state.preset);
  if (!pipe || !pipe.steps.length) return { pipe: null };
  // a 1.1 run seeds and reads only its own rows; a 1.0.x board's rows with the same step ids are not its own
  const adopt = adoptsUnattributed(state);
  let seeded = false;
  for (const st of pipe.steps) {
    if (!hasRow(fl, st.id, runId, adopt)) { finishLineUpsert(fl, st.id, { kind: 'wave' }, runId, adopt); seeded = true; }
  }
  if (seeded) writeFinishLine(ctx, fl);
  const rowOf = (id) => findRow(fl, id, runId, adopt);
  for (const st of pipe.steps) {
    const row = rowOf(st.id);
    if (row.state !== 'OPEN') continue;
    if (!st.needs.every((n) => { const r = rowOf(n); return !!r && rowClosed(r); })) continue;
    const type = st.type || 'persona';
    const klass = st.class || STEP_CLASS[type] || 'implementation';
    return {
      pipe,
      out: {
        outcome: 'NEXT', exit: 0, run_id: runId, action: STEP_ACTION[type] || 'SPAWN', wave: st.id, step: st,
        tier: st.tier || CLASS_TIER[klass] || 'T2', class: klass,
      },
    };
  }
  return { pipe, out: null };
}

// `next` is a function of what is on disk. It advances only the deterministic
// bookkeeping the disk already implies: a FAILED slice is requeued one tier up.
function cmdNext(ctx, args) {
  const runId = selectRunId(ctx, args.flags);
  const state = loadState(ctx, runId);

  const blocked = ceilingBlock(ctx, state);
  if (blocked) return blocked;

  if (state.status === 'ESCALATED') return { outcome: 'NEXT', exit: 2, run_id: runId, action: 'NONE', reason: 'escalated' };
  if (state.status === 'PARTIAL_FAILURE') {
    const deploy = state.deploy || { legs: [], rollback_plan: [] };
    const actions = (deploy.rollback_plan || []).map((name) => {
      const leg = deploy.legs.find((l) => l.leg === name) || {};
      return { action: 'ROLLBACK', leg: name, compensate: leg.compensate === undefined ? null : leg.compensate };
    });
    return { outcome: 'NEXT', exit: 0, run_id: runId, action: 'ROLLBACK', legs: actions.map((a) => a.leg), actions };
  }
  if (state.status === 'DONE') return none(runId, 'done');
  if (state.status === 'PARKED') return { outcome: 'NEXT', exit: 3, run_id: runId, action: 'NONE', reason: 'parked' };
  if (state.status === 'NEEDS_HUMAN') return { outcome: 'NEXT', exit: 2, run_id: runId, action: 'NONE', reason: 'needs_human' };
  if (state.status === 'BLOCKED') {
    const fl = rowsForRun(readFinishLine(ctx), runId, adoptsUnattributed(state));
    return { outcome: 'BLOCKED', exit: 3, run_id: runId, action: 'NONE', reason: 'blocked', board: renderBoard(fl) };
  }

  const revoked = rereadReadiness(ctx, state);
  if (revoked) throw revoked;

  if (!state.preset) {
    return {
      outcome: 'NEXT', exit: 0, run_id: runId, action: 'ROUTE_MODEL', class: 'gather', tier: 'T3',
      request: state.request, presets: PRESET_NAMES,
      instruction: 'Pick exactly one preset for the request, then run: do-it gate route --preset <name> --reason "<why>"',
    };
  }

  const board = readFinishLine(ctx);
  // this run's rows only: another run's rows never decide it, and an unattributed row of an older board counts
  // only for a legacy run, the one run that may adopt it (CP-03 R3-S1-M6, the same rule as seeding)
  const adopt = adoptsUnattributed(state);
  const fl = rowsForRun(board, runId, adopt);
  if (state.slices.length) {
    const out = nextSlice(ctx, state, runId);
    if (out) return out;
    if (state.slices.some((s) => s.status === 'READY' || s.status === 'RUNNING' || s.status === 'NEEDS_HUMAN')) {
      return none(runId, 'waiting', { slices: state.slices.filter((s) => !SLICE_TERMINAL.includes(s.status)).map((s) => s.id) });
    }
    if (fl.rows.length && !openRows(fl).length) return { outcome: 'FINISH_LINE_REACHED', exit: 0, run_id: runId, action: 'NONE', board: renderBoard(fl) };
    return none(runId, 'awaiting_verification', { board: renderBoard(fl) });
  }

  const wave = nextWave(ctx, state, runId, board);
  if (wave.out) return wave.out;
  fl.rows = rowsForRun(board, runId, adopt).rows;
  if (wave.pipe) {
    if (!openRows(fl).length) return { outcome: 'FINISH_LINE_REACHED', exit: 0, run_id: runId, action: 'NONE', board: renderBoard(fl) };
    return none(runId, 'waiting', { board: renderBoard(fl) });
  }
  if (fl.rows.length && !openRows(fl).length) return { outcome: 'FINISH_LINE_REACHED', exit: 0, run_id: runId, action: 'NONE', board: renderBoard(fl) };
  return none(runId, 'no_runnable_work');
}

function gateRoute(ctx, args) {
  const f = args.flags;
  const runId = selectRunId(ctx, f);
  const state = loadState(ctx, runId);
  if (typeof f.preset !== 'string' || !PRESET_NAMES.includes(f.preset)) throw fail('USAGE', 1, { message: 'gate route requires --preset <name>', presets: PRESET_NAMES });
  if (typeof f.reason !== 'string' || !f.reason.trim()) throw fail('ROUTE_REASON_REQUIRED', 1, { message: 'a model route answer needs --reason' });
  if (state.preset) throw fail('ROUTE_ALREADY_SET', 1, { run_id: runId, preset: state.preset });
  state.preset = f.preset;
  writeState(ctx, state);
  appendEvent(ctx, runId, { event: 'route_model', stage: state.stage, host: state.host, tier: 'T3', verdict: f.preset, detail: { preset: f.preset, reason: f.reason.trim(), model_call: true } });
  return { outcome: 'ROUTED', exit: 0, run_id: runId, preset: f.preset };
}

// ---- one-home.mjs ----
// `do-it migrate` (one-home CONTRACT 6): move every legacy per-stage folder of a project under its one .do-it/.
// Only the folders of the resolver's layout table are ever touched (an allowlist): nothing else in the project is
// read for moving, renamed or deleted. --dry-run (the default) writes nothing.

const OH_IGNORED_BY_LAYOUT = ['.taskstate', '.build-it-reports', '.fable-it-reports', '.review-it'];
const OH_GITIGNORE_MARK = '# do-it one-home (migrate)';
const OH_GITIGNORE_OLD = ['.taskstate', '.plan-it/*.state.json', '.review-it', '.build-it-reports', '.fable-it-reports'];
const OH_GITIGNORE_NEW = ['.do-it/runs/', '.do-it/*/state/', '.do-it/plan/*.state.json', '.do-it/plan/state.json', '.do-it/build/reports/', '.do-it/deploy/router.lock', '.do-it/deploy/last-run.json'];
// copies an older `doctor --migrate` (ruling D12) made inside the home; reported, never touched
const OH_D12_COPIES = ['plan/plan-it', 'build/build-it-reports', 'build/fable-it-reports'];
const OH_LOCKS = [{ stage: 'build', kind: 'state', file: 'RUNLOCK' }, { stage: 'deploy', kind: undefined, file: 'router.lock' }];

// [{ legacy: '.plan-it', sub: 'plan', stage, kind }] in the layout's priority order.
// Amendment A1: .fable-it-reports keeps its own sub-folder (its lessons.md/report.md collide with build-it's);
// the link left at .fable-it-reports points there, so readers still get it as a read-only folder.
const OH_SUB_OVERRIDE = { '.fable-it-reports': 'build/reports/fable-it' };

function ohMoves() {
  const out = [];
  for (const [stage, kinds] of Object.entries(DO_IT_LAYOUT)) {
    for (const [kind, e] of Object.entries(kinds)) {
      for (const legacy of e.legacy) out.push({ legacy, sub: OH_SUB_OVERRIDE[legacy] || e.sub, stage, kind: kind || undefined });
    }
  }
  return out;
}

// Amendment A4: sub-project .plan-it folders stay where they are (merging them into one .do-it/plan would collide).
// Listed, never moved. Dot folders (legacy archives included) and node_modules are not searched.
const OH_NESTED_SCAN = { depth: 8, dirs: 50000 };
function ohNestedPlans(base) {
  const out = [];
  let seen = 0;
  const queue = [[base, 0]];
  while (queue.length && seen < OH_NESTED_SCAN.dirs) {
    const [dir, depth] = queue.shift();
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    entries.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (e.name === '.plan-it' && dir !== base) out.push(path.relative(base, path.join(dir, e.name)));
      if (e.name.startsWith('.') || e.name === 'node_modules' || depth >= OH_NESTED_SCAN.depth) continue;
      seen++;
      queue.push([path.join(dir, e.name), depth + 1]);
    }
  }
  return { nested: out.sort(), truncated: queue.length > 0 };
}

function ohLstat(p) {
  try { return fs.lstatSync(p); } catch { return null; }
}

// Files (and links, never followed) under dir, as paths relative to dir, sorted.
function ohWalk(dir, rel = '', out = []) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { return out; }
  entries.sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const e of entries) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) ohWalk(dir, r, out); else out.push(r);
  }
  return out;
}

function ohGit(base, args) {
  return cp.spawnSync('git', args, { cwd: base, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
}

function ohTracked(base, isGit, legacy) {
  if (!isGit) return new Set();
  const r = ohGit(base, ['ls-files', '-z', '--', legacy]);
  if (r.status !== 0) throw fail('MIGRATE_GIT', 1, { message: 'git ls-files failed: ' + (r.stderr || '').trim() });
  return new Set(r.stdout.split('\0').filter(Boolean).map((f) => f.slice(legacy.length + 1)));
}

function ohSameBytes(a, b) {
  const sa = ohLstat(a);
  const sb = ohLstat(b);
  if (!sa || !sb) return false;
  if (sa.isSymbolicLink() || sb.isSymbolicLink()) {
    return sa.isSymbolicLink() && sb.isSymbolicLink() && fs.readlinkSync(a) === fs.readlinkSync(b);
  }
  if (sa.size !== sb.size) return false;
  try { return sha256File(a) === sha256File(b); } catch { return false; }
}

function ohSize(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KiB';
  return (n / 1024 / 1024).toFixed(1) + ' MiB';
}

// What blocks --apply: a held lock (new or legacy location, CONTRACT 5) or a do-it run that is BUILDING.
function ohBlockers(ctx, base) {
  const blockers = [];
  for (const l of OH_LOCKS) {
    const e = DO_IT_LAYOUT[l.stage][l.kind || ''];
    for (const d of [path.join(base, '.do-it', e.sub), ...e.legacy.map((n) => path.join(base, n))]) {
      if (ohLstat(path.join(d, l.file))) blockers.push({ kind: 'lock', path: path.relative(base, path.join(d, l.file)) });
    }
  }
  for (const id of listRunIds(ctx)) {
    if (peekRunStatus(ctx, id) === 'BUILDING') blockers.push({ kind: 'run', run_id: id, status: 'BUILDING' });
  }
  return blockers;
}

// The full plan for one project. Reads only.
function ohPlan(ctx, base, isGit) {
  const moves = [];
  const unexpected = [];
  const conflicts = [];
  const pendingTargets = new Map();
  for (const m of ohMoves()) {
    const from = path.join(base, m.legacy);
    const st = ohLstat(from);
    if (!st) continue;
    const to = path.join(base, '.do-it', m.sub);
    if (st.isSymbolicLink()) {
      moves.push({ ...m, from: m.legacy, to: '.do-it/' + m.sub, state: 'linked', files: 0, bytes: 0, tracked: [], ignored: [], same: [] });
      continue;
    }
    if (!st.isDirectory()) { unexpected.push({ path: m.legacy, why: 'not a folder; left in place' }); continue; }
    const tracked = ohTracked(base, isGit, m.legacy);
    const files = ohWalk(from);
    let bytes = 0;
    const row = { ...m, from: m.legacy, to: '.do-it/' + m.sub, state: 'move', files: files.length, bytes: 0, tracked: [], ignored: [], same: [] };
    for (const f of files) {
      const s = ohLstat(path.join(from, f));
      bytes += s && s.isFile() ? s.size : 0;
      const dst = path.join(to, f);
      const key = m.sub + '/' + f;
      if (pendingTargets.has(key)) {
        if (!ohSameBytes(path.join(base, pendingTargets.get(key)), path.join(from, f))) conflicts.push({ file: m.legacy + '/' + f, target: '.do-it/' + key, with: pendingTargets.get(key) });
        else row.same.push(f);
        continue;
      }
      if (ohLstat(dst)) {
        if (ohSameBytes(dst, path.join(from, f))) row.same.push(f);
        else conflicts.push({ file: m.legacy + '/' + f, target: '.do-it/' + key });
        continue;
      }
      pendingTargets.set(key, m.legacy + '/' + f);
      (tracked.has(f) ? row.tracked : row.ignored).push(f);
    }
    row.bytes = bytes;
    const nested = files.filter((f) => f.split('/').slice(0, -1).includes('.do-it'));
    if (nested.length) unexpected.push({ path: m.legacy, why: 'holds a nested .do-it/ (' + nested.length + ' files); moved as ordinary content, never merged into the home' });
    if (OH_IGNORED_BY_LAYOUT.includes(m.legacy) && row.tracked.length) unexpected.push({ path: m.legacy, why: row.tracked.length + ' tracked files in a folder the layout ignores; moved with git mv' });
    moves.push(row);
  }
  for (const c of OH_D12_COPIES) {
    if (ohLstat(path.join(base, '.do-it', c))) unexpected.push({ path: '.do-it/' + c, why: 'copy left by an older doctor --migrate; left in place, delete it by hand once the move is checked' });
  }
  return { moves, unexpected, conflicts };
}

// .gitignore rewrite: old names lose their trailing slash (so the links left behind stay ignored), the old names and
// the new block are present once. Returns { text, changed, added, rewritten }.
function ohGitignore(text, linkNames) {
  const lines = text.length ? text.replace(/\r?\n$/, '').split(/\r?\n/) : [];
  const rewritten = [];
  const olds = new Set([...OH_GITIGNORE_OLD, ...linkNames]);
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    const bare = t.replace(/^\//, '').replace(/\/$/, '');
    if (t.endsWith('/') && olds.has(bare)) { rewritten.push(t); lines[i] = t.replace(/\/$/, ''); }
  }
  const present = new Set(lines.map((l) => l.trim().replace(/^\//, '')));
  const want = [...OH_GITIGNORE_OLD, ...linkNames.filter((n) => !OH_GITIGNORE_OLD.includes(n)), ...OH_GITIGNORE_NEW];
  const added = want.filter((l, i) => !present.has(l) && want.indexOf(l) === i);
  if (added.length) {
    const mark = lines.findIndex((l) => l.trim() === OH_GITIGNORE_MARK);
    if (mark === -1) {
      if (lines.length && lines[lines.length - 1].trim() !== '') lines.push('');
      lines.push(OH_GITIGNORE_MARK, ...added);
    } else {
      let end = mark + 1;
      while (end < lines.length && lines[end].trim() !== '') end++;
      lines.splice(end, 0, ...added);
    }
  }
  const out = lines.length ? lines.join('\n') + '\n' : '';
  return { text: out, changed: out !== text, added, rewritten };
}

function ohRemoveEmptyDirs(dir) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) if (e.isDirectory()) ohRemoveEmptyDirs(path.join(dir, e.name));
  try { if (!fs.readdirSync(dir).length) fs.rmdirSync(dir); } catch { /* not empty */ }
}

function ohGitMust(base, args) {
  const r = ohGit(base, args);
  if (r.status !== 0) throw fail('MIGRATE_GIT', 1, { message: 'git ' + args.join(' ') + ' failed: ' + (r.stderr || '').trim() });
}

function ohApplyMove(base, row, links) {
  const from = path.join(base, row.from);
  const to = path.join(base, row.to);
  const whole = !ohLstat(to) && !row.tracked.length && !row.same.length;
  if (whole) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
  } else {
    for (const f of row.tracked) {
      fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
      ohGitMust(base, ['mv', '--', row.from + '/' + f, row.to + '/' + f]);
    }
    for (const f of row.ignored) {
      fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
      fs.renameSync(path.join(from, f), path.join(to, f));
    }
    for (const f of row.same) {
      const tracked = ohGit(base, ['ls-files', '--error-unmatch', '--', row.from + '/' + f]).status === 0;
      if (tracked) ohGitMust(base, ['rm', '-q', '--', row.from + '/' + f]);
      else fs.rmSync(path.join(from, f), { force: true });
    }
    ohRemoveEmptyDirs(from);
  }
  if (ohLstat(from)) return { linked: false, left: ohWalk(from).length };
  if (links) {
    fs.symlinkSync(path.relative(path.dirname(from), to), from);
    return { linked: true, left: 0 };
  }
  return { linked: false, left: 0 };
}

// conclude-it's CLI entry: DO_IT_CONCLUDE_CLI (its bin/conclude-it.mjs, which a host adapter may locate and export),
// else an executable `conclude-it` on PATH. A DO_IT_CONCLUDE_CLI that names a missing file is reported, never
// silently replaced by another copy. argv: ledger convert --root R [--dry-run]
function ohConcludeCli(env) {
  const named = env.DO_IT_CONCLUDE_CLI;
  if (named) {
    if (!fs.existsSync(named)) return { missing: named };
    return /\.[cm]?js$/.test(named) ? { file: process.execPath, pre: [named], shown: named } : { file: named, pre: [], shown: named };
  }
  for (const dir of String(env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const p = path.join(dir, 'conclude-it');
    try {
      fs.accessSync(p, fs.constants.X_OK);
      if (fs.statSync(p).isFile()) return { file: p, pre: [], shown: p };
    } catch { /* not here */ }
  }
  return null;
}

function ohLedgerStep(base, dry, wanted, env) {
  const hist = path.join(base, '.agents', 'history');
  const needs = fs.existsSync(path.join(hist, 'INDEX.md')) && !fs.readdirSync(hist).includes('index.md');
  const cmd = 'node <conclude-it plugin>/bin/conclude-it.mjs ledger convert --root ' + base;
  if (!needs) return { state: 'none', note: 'no INDEX.md to convert' };
  if (!wanted) return { state: 'pending', run: cmd };
  // a dry run never starts another tool: "writes nothing" must not depend on that tool honouring a flag
  if (dry) return { state: 'pending', run: cmd, note: 'dry run: not started' };
  const cli = ohConcludeCli(env);
  if (!cli) return { state: 'pending', run: cmd, note: 'conclude-it not found: set DO_IT_CONCLUDE_CLI to its bin/conclude-it.mjs, or put conclude-it on PATH' };
  if (cli.missing) return { state: 'pending', run: cmd, note: 'DO_IT_CONCLUDE_CLI names a missing file: ' + cli.missing };
  const r = cp.spawnSync(cli.file, [...cli.pre, 'ledger', 'convert', '--root', base], { encoding: 'utf8', env });
  return { state: r.status === 0 ? 'converted' : 'failed', exit: r.status, output: ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-20) };
}

function ohAge(ms) {
  const m = Math.round(ms / 60000);
  return m < 120 ? m + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' days';
}

// `migrate --list-blockers`: what stops --apply, with enough detail to decide whether it is stale. Reads only.
function ohListBlockers(base, runHome, blockers) {
  const now = Date.now();
  const lines = [];
  for (const b of blockers) {
    if (b.kind === 'lock') {
      const p = path.join(base, b.path);
      const st = ohLstat(p);
      let head = '';
      try { head = readText(p, 4096).replace(/\s+/g, ' ').trim().slice(0, 160); } catch { /* unreadable or not a file */ }
      lines.push('lock ' + b.path + ' (modified ' + (st ? ohAge(now - st.mtimeMs) + ' ago' : '?') + ')' + (head ? ': ' + head : ''));
    } else {
      let s = {};
      try { s = JSON.parse(readText(path.join(runHome, 'runs', b.run_id, 'state.json'))); } catch { /* unreadable */ }
      const upd = Date.parse(s.updated_at || s.created_at || '');
      lines.push('run ' + b.run_id + ' BUILDING' + (Number.isNaN(upd) ? '' : ', last update ' + ohAge(now - upd) + ' ago') + (s.request ? ': ' + String(s.request).replace(/\s+/g, ' ').slice(0, 100) : ''));
    }
  }
  if (!lines.length) lines.push('nothing blocks migrate --apply');
  return { outcome: 'MIGRATE_BLOCKERS', exit: blockers.length ? 2 : 0, root: base, home: path.join(base, '.do-it'), lines, blockers: blockers.length };
}

function cmdOneHomeMigrate(ctx, args) {
  const f = args.flags;
  if (f.apply && f['dry-run']) throw fail('USAGE', 1, { message: 'migrate takes --dry-run or --apply, not both' });
  const dry = !f.apply;
  const links = !f['no-links'];
  // Only --root is an explicit choice. Without it the resolver picks the project (DO_IT_PROJECT_DIR, then cwd) under
  // amendment A5, so a migrate started inside another repository never moves the session project's folders.
  const explicit = typeof f.root === 'string';
  const start = explicit ? path.resolve(ctx.cwd, f.root) : ctx.cwd;
  if (!fs.existsSync(start)) throw fail('USAGE', 1, { message: 'migrate --root: no such folder ' + start });
  const info = explicit ? resolveProject({ cwd: start, project: start, env: ctx.env }) : resolveProject({ cwd: start, env: ctx.env });
  const base = info.git ? info.git.main : info.project;
  const isGit = !!info.git;
  const plan = ohPlan(ctx, base, isGit);
  // runs live in the project's home (or DO_IT_HOME when set), whatever folder migrate was started from
  const runHome = ctx.env.DO_IT_HOME ? ctx.home : path.join(base, '.do-it');
  const blockers = ohBlockers({ ...ctx, home: runHome }, base);
  if (f['list-blockers']) return ohListBlockers(base, runHome, blockers);
  const todo = plan.moves.filter((m) => m.state === 'move');
  const linkNames = plan.moves.map((m) => m.legacy);
  let ignoreText = '';
  try { ignoreText = readText(path.join(base, '.gitignore')); } catch { /* absent */ }
  const gi = isGit ? ohGitignore(ignoreText, linkNames) : { changed: false, added: [], rewritten: [] };

  const lines = [(dry ? 'DRY RUN (nothing written) ' : '') + 'do-it migrate ' + DO_IT_VERSION + ' in ' + base + (isGit ? '' : ' (not a git repo)')];
  if (ctx.env.DO_IT_HOME) lines.push('note: DO_IT_HOME is set; migrate still moves into ' + path.join(base, '.do-it'));
  for (const m of plan.moves) {
    if (m.state === 'linked') { lines.push(m.from + ' -> ' + m.to + ' (already migrated: link)'); continue; }
    const kinds = [m.tracked.length ? m.tracked.length + ' tracked' : null, m.ignored.length ? m.ignored.length + ' untracked/ignored' : null, m.same.length ? m.same.length + ' already at target' : null].filter(Boolean).join(', ');
    lines.push(m.from + ' -> ' + m.to + ' (' + (kinds || 'empty') + '; ' + m.files + ' files, ' + ohSize(m.bytes) + ')');
  }
  if (!plan.moves.length) lines.push('no legacy folders found');
  for (const u of plan.unexpected) lines.push('unexpected: ' + u.path + ': ' + u.why);
  const nested = ohNestedPlans(base);
  for (const n of nested.nested) lines.push('nested — left in place: ' + n);
  if (nested.truncated) lines.push('note: nested plan folder search stopped early (large tree); more may exist');
  for (const c of plan.conflicts) lines.push('CONFLICT: ' + c.file + ' differs from ' + (c.with || c.target));
  for (const b of blockers) lines.push('BLOCKED: ' + (b.kind === 'lock' ? 'lock held at ' + b.path : 'run ' + b.run_id + ' is BUILDING'));
  if (gi.rewritten.length) lines.push('.gitignore: drop trailing slash on ' + gi.rewritten.join(', '));
  if (gi.added.length) lines.push('.gitignore: add ' + gi.added.join(', '));
  const ledger = ohLedgerStep(base, dry, !!f.ledger && !plan.conflicts.length && !blockers.length, ctx.env);
  if (ledger.state === 'pending') lines.push('ledger: run `' + ledger.run + '`' + (ledger.note ? ' (' + ledger.note + ')' : ''));
  else if (ledger.state !== 'none') lines.push('ledger: ' + ledger.state + (ledger.state === 'failed' ? ' (exit ' + ledger.exit + ')' : ''));
  if (ledger.state === 'failed') for (const l of ledger.output || []) lines.push('ledger: ' + l);

  const summary = { root: base, git: isGit, dry_run: dry, moves: todo.length, files: todo.reduce((n, m) => n + m.files, 0), bytes: todo.reduce((n, m) => n + m.bytes, 0), unexpected: plan.unexpected.length, nested_plans: nested.nested.length, conflicts: plan.conflicts.length, blockers: blockers.length, ledger: ledger.state };
  const detail = f.json ? { plan: plan.moves.map((m) => ({ from: m.from, to: m.to, state: m.state, files: m.files, bytes: m.bytes, tracked: m.tracked.length, ignored: m.ignored.length, same: m.same.length })), unexpected: plan.unexpected, conflicts: plan.conflicts, blocked_by: blockers, nested_plans: nested.nested, gitignore: { add: gi.added, rewrite: gi.rewritten } } : {};
  if (dry) {
    const would = plan.conflicts.length || blockers.length ? 'apply would refuse (exit 2)' : (todo.length || gi.changed ? 'apply would move ' + todo.length + ' folders' : 'nothing to do');
    lines.push(would);
    return { outcome: 'MIGRATE_PLAN', exit: 0, root: base, home: path.join(base, '.do-it'), lines, summary, ...detail };
  }
  if (plan.conflicts.length || blockers.length) {
    return { outcome: 'MIGRATE_REFUSED', exit: 2, root: base, home: path.join(base, '.do-it'), lines: [...lines, 'refused: nothing moved'], summary, ...detail };
  }
  if (!todo.length && !gi.changed) return { outcome: 'MIGRATE_NOOP', exit: 0, root: base, home: path.join(base, '.do-it'), lines: [...lines, 'nothing to do'], summary, ...detail };
  const done = [];
  for (const m of todo) {
    const r = ohApplyMove(base, m, links);
    done.push({ from: m.from, to: m.to, files: m.files, bytes: m.bytes, tracked: m.tracked.length, ignored: m.ignored.length, same: m.same.length, linked: r.linked, left: r.left });
    if (r.left) lines.push('warning: ' + m.from + ' still holds ' + r.left + ' entries; no link left');
  }
  if (gi.changed) atomicWrite(path.join(base, '.gitignore'), gi.text);
  const recFile = path.join(base, '.do-it', 'migrate.json');
  let rec = { schema: 'do-it-migrate/1', runs: [] };
  try { const old = JSON.parse(readText(recFile)); if (old && Array.isArray(old.runs)) rec = old; } catch { /* first migration */ }
  rec.runs.push({ at: ctx.now(), by: 'do-it/' + DO_IT_VERSION, root: base, links, moved: done, gitignore: { added: gi.added, rewritten: gi.rewritten }, unexpected: plan.unexpected, ledger: ledger.state });
  atomicWrite(recFile, JSON.stringify(rec, null, 2) + '\n');
  lines.push('moved ' + done.length + ' folders; record ' + path.relative(base, recFile));
  if (done.some((d) => d.tracked)) lines.push('tracked files were moved with git mv and are staged: review and commit them');
  return { outcome: 'MIGRATED', exit: 0, root: base, home: path.join(base, '.do-it'), lines, summary, record: recFile, ...detail };
}

// ---- pack.mjs ----
function packPath(ctx, runId) {
  return path.join(ctx.home, 'runs', runId, 'owner-pack.json');
}

function packIdOf(questions) {
  return sha256Bytes(canonicalJson(questions));
}

// Stages only append questions; numbering is stable and duplicates by text are ignored (ruling D7).
// CP-03 R9-S1-M16: the pack is stored redacted, so a text is compared both as given and as it is stored.
// opts.stopGate (the gate's own park question only): nothing is added while the run already has an open
// question the gate wrote (stopGateMarks), so a park that is retried never asks the owner twice.
function packAppend(ctx, runId, questions, opts) {
  const file = packPath(ctx, runId);
  const pack = readJsonIfExists(file) || { pack_id: null, run_id: runId, questions: [], created_at: ctx.now() };
  const added = [];
  // CP-03 R10-S1-M17: the gate's own question is deduped only against OPEN questions (not withdrawn, not
  // answered): once the owner answered a park, the next park with the same rows asks again.
  const stop = !!(opts && opts.stopGate);
  const open = stop ? openOf(ctx, runId, pack, opts.onAnswersError) : null;
  const held = stop ? openStopGateQuestion(ctx, runId, pack, open) : null;
  if (held) {
    // CP-03 R10 L-d: the park reuses the gate's open question; its text is brought up to the current rows.
    // Only a row that is still the gate's own sentence is rewritten (an event can be forged, a text cannot).
    const q = questions[0];
    const row = pack.questions.find((x) => x.n === held.n);
    if (row && q && typeof q.text === 'string' && STOP_GATE_TEXT.test(q.text) && STOP_GATE_TEXT.test(row.text) && row.text !== q.text && row.text !== redactJsonValues(q.text)) {
      row.text = q.text;
      pack.pack_id = packIdOf(pack.questions);
      atomicWriteJson(file, pack);
    }
    return added;
  }
  for (const q of questions) {
    if (!q || typeof q.text !== 'string' || !q.text.trim()) continue;
    const stored = redactJsonValues(q.text);
    const same = (x) => x.text === q.text || x.text === stored;
    if (stop ? open.some(same) : pack.questions.some((x) => same(x) && x.status !== 'withdrawn')) continue;
    const n = pack.questions.reduce((m, x) => Math.max(m, x.n), 0) + 1;
    const row = {
      n,
      kind: q.kind || 'default',
      text: q.text,
      options: Array.isArray(q.options) ? q.options : [],
      recommendation: q.recommendation === undefined ? null : q.recommendation,
      default: q.default === undefined ? null : q.default,
      reversible: q.reversible === undefined ? true : !!q.reversible,
    };
    if (typeof q.source === 'string' && q.source) row.source = q.source;
    pack.questions.push(row);
    added.push(row);
  }
  if (added.length || !fs.existsSync(file)) {
    pack.pack_id = packIdOf(pack.questions);
    atomicWriteJson(file, pack);
  }
  return added;
}

// Questions still waiting on the owner: not withdrawn and not answered in answers.json.
// onAnswersError (the stop gate only, CP-03 R10 L-g): an answers.json that cannot be read counts as no
// answers and the error is handed to it, so a garbled file never blocks a park. Without it the read throws.
function openPackQuestions(ctx, runId, onAnswersError) {
  return openOf(ctx, runId, readJsonIfExists(packPath(ctx, runId)), onAnswersError);
}

function openOf(ctx, runId, pack, onAnswersError) {
  if (!pack || !Array.isArray(pack.questions)) return [];
  let doc = null;
  try { doc = readJsonIfExists(path.join(ctx.home, 'runs', runId, 'answers.json')); } catch (e) {
    if (typeof onAnswersError !== 'function') throw e;
    onAnswersError(e);
  }
  const answered = new Set((doc && Array.isArray(doc.answers) ? doc.answers : []).map((a) => a.n));
  return pack.questions.filter((q) => q.status !== 'withdrawn' && !answered.has(q.n));
}

// The sentence the stop gate writes when it parks a run at patience. `record` refuses a result question that
// starts with it (STOP_GATE_TEXT_RESERVED), so only the gate writes it.
const STOP_GATE_TEXT = /^The run stopped with \d+ open row\(s\) after \d+ refusals: /;
const STOP_GATE_IDS = /^The run stopped with \d+ open row\(s\) after \d+ refusals: (.*)\. Resume the run or close it with the open rows as residuals\?$/;

// CP-03 R5-S1-H10: which questions did the stop gate itself write? Only the gate writes `stop_parked` events:
// since 1.1 the event names the question's number; a 1.0.x (or pre-release 1.1) event names the open rows,
// which the question's text repeats. A `source` field proves nothing: a result file could set one.
function stopGateMarks(ctx, runId) {
  const numbers = new Set();
  const openLists = new Set();
  let lines = [];
  try { lines = readText(eventsPath(ctx, runId), BULK_READ_CAP).split('\n'); } catch { /* no events */ }
  for (const line of lines) {
    if (!line.includes('"stop_parked"')) continue;
    let ev;
    try { ev = JSON.parse(line); } catch { continue; }
    if (!ev || ev.event !== 'stop_parked' || !ev.detail || typeof ev.detail !== 'object') continue;
    if (Number.isInteger(ev.detail.question)) numbers.add(ev.detail.question);
    else if (Array.isArray(ev.detail.open)) openLists.add(ev.detail.open.join(', '));
  }
  return { numbers, openLists };
}

// The run's open (not withdrawn, not answered) question that the stop gate itself wrote, or null.
// `open` (optional): the run's open questions, already read; `onAnswersError` as in openPackQuestions.
function openStopGateQuestion(ctx, runId, pack, open, onAnswersError) {
  const marks = stopGateMarks(ctx, runId);
  if (!marks.numbers.size && !marks.openLists.size) return null;
  if (!open) open = pack ? openOf(ctx, runId, pack, onAnswersError) : openPackQuestions(ctx, runId, onAnswersError);
  return open.find((q) => isStopGateQuestion(q, marks)) || null;
}

function isStopGateQuestion(q, marks) {
  if (!q || !marks) return false;
  if (marks.numbers.has(q.n)) return true;
  if (q.kind !== 'default' || typeof q.text !== 'string') return false;
  const m = STOP_GATE_IDS.exec(q.text);
  return !!m && marks.openLists.has(m[1]);
}

const WITHDRAW_REASON = 'withdrawn: the stop gate raised this for a run it should not have gated';

// pack withdraw --by stop-gate [--run <id>] [--reason <text>] (D10): unanswered stop-gate questions
// become `withdrawn` and stay in the pack with the date and the reason. Answered questions and stage
// questions are untouched. Without --run every run's pack is considered. A second call changes nothing.
function cmdPack(ctx, args) {
  const f = args.flags;
  if (args.positionals[1] !== 'withdraw') throw fail('USAGE', 1, { message: 'pack needs a subcommand', subcommands: ['withdraw'] });
  if (f.by !== 'stop-gate') throw fail('USAGE', 1, { message: 'pack withdraw requires --by stop-gate' });
  let ids;
  if (f.run) {
    if (!fs.existsSync(packPath(ctx, f.run)) && !fs.existsSync(path.join(ctx.home, 'runs', f.run))) throw fail('RUN_NOT_FOUND', 1, { run_id: f.run });
    ids = [f.run];
  } else {
    ids = listRunIds(ctx);
  }
  const reason = typeof f.reason === 'string' && f.reason ? f.reason : WITHDRAW_REASON;
  const withdrawn = [];
  const kept = [];
  const refused = [];
  for (const id of ids) {
    const file = packPath(ctx, id);
    const pack = readJsonIfExists(file);
    if (!pack || !Array.isArray(pack.questions)) continue;
    const answersDoc = readJsonIfExists(path.join(ctx.home, 'runs', id, 'answers.json'));
    const answered = new Set((answersDoc && Array.isArray(answersDoc.answers) ? answersDoc.answers : []).map((a) => a.n));
    const marks = stopGateMarks(ctx, id);
    const now = ctx.now();
    const picks = [];
    for (const q of pack.questions) {
      if (q.status === 'withdrawn' || !isStopGateQuestion(q, marks)) continue;
      if (answered.has(q.n)) { kept.push({ run_id: id, n: q.n }); continue; }
      picks.push(q);
    }
    if (!picks.length) continue;
    let st = null;
    try { st = loadState(ctx, id); } catch { /* the event still records the withdrawal */ }
    // CP-03 R5-S1-H10: a NEEDS_HUMAN run waits on its open questions. Withdrawing the last one would leave it
    // waiting on nobody, outside the stop gate for good, so the withdrawal is refused for that run.
    const left = pack.questions.filter((q) => q.status !== 'withdrawn' && !answered.has(q.n) && !picks.includes(q));
    if (st && st.status === 'NEEDS_HUMAN' && !left.length) {
      refused.push({ run_id: id, questions: picks.map((q) => q.n), reason: 'run ' + id + ' is NEEDS_HUMAN and these are its last open owner-pack questions; answer them (do-it answer) instead' });
      continue;
    }
    for (const q of picks) {
      q.status = 'withdrawn';
      q.withdrawn_at = now;
      q.withdrawn_reason = reason;
      withdrawn.push({ run_id: id, n: q.n });
    }
    pack.pack_id = packIdOf(pack.questions);
    atomicWriteJson(file, pack);
    appendEvent(ctx, id, { event: 'pack_withdrawn', stage: (st && st.stage) || null, host: (st && st.host) || null, verdict: 'WITHDRAWN', detail: { by: 'stop-gate', count: picks.length } });
  }
  if (refused.length && (f.run || !withdrawn.length)) {
    throw fail('PACK_WITHDRAW_REFUSED', 1, { by: 'stop-gate', refused, withdrawn, message: refused.map((r) => r.reason).join('; ') });
  }
  return { outcome: withdrawn.length ? 'PACK_WITHDRAWN' : 'PACK_NOOP', exit: 0, by: 'stop-gate', withdrawn, kept_answered: kept, ...(refused.length ? { refused } : {}) };
}

// ---- park.mjs ----
const PARK_NO_FROM = ['DONE', 'ESCALATED'];

function parkPath(ctx, runId) {
  return path.join(runDir(ctx, runId), 'park.json');
}

// park --reason usage_limit --reset-at ISO: PARKED, park.json, then the wake hook.
function cmdPark(ctx, args) {
  const f = args.flags;
  const runId = selectRunId(ctx, f);
  const state = loadState(ctx, runId);
  if (PARK_NO_FROM.includes(state.status)) throw fail('TRANSITION_REFUSED', 1, { from: state.status, to: 'PARKED' });
  const reason = typeof f.reason === 'string' && f.reason ? f.reason : 'usage_limit';
  let resetAt = null;
  if (f['reset-at'] !== undefined) {
    if (typeof f['reset-at'] !== 'string' || Number.isNaN(Date.parse(f['reset-at']))) throw fail('USAGE', 1, { message: '--reset-at must be an ISO timestamp' });
    resetAt = f['reset-at'];
  }
  const { files } = collectStateFiles(ctx, runId, state);
  const from = state.status;
  const park = {
    run_id: runId,
    reason,
    reset_at: resetAt,
    parked_at: ctx.now(),
    from_status: from,
    resume: { state_files: files, next_action: nextActionOf(state) },
  };
  atomicWriteJson(parkPath(ctx, runId), park);
  state.status = 'PARKED';
  state.park = { reason, reset_at: resetAt };
  writeState(ctx, state);
  appendEvent(ctx, runId, { event: 'run_parked', stage: state.stage, host: state.host, verdict: 'PARKED', detail: { from, reason, reset_at: resetAt } });
  const wake = scheduleWake(ctx, runId, resetAt, resumeCommand(runId));
  appendEvent(ctx, runId, { event: 'wake_' + wake.status, stage: state.stage, host: state.host, verdict: wake.status, detail: { id: wake.id, at: resetAt } });
  const out = { outcome: 'PARKED', exit: 3, run_id: runId, status: 'PARKED', reason, reset_at: resetAt, wake: wake.status, wake_id: wake.id };
  if (wake.status !== 'scheduled') out.say = [NO_WAKE_TEXT];
  return out;
}

// ---- pipeline.mjs ----
function pipelineDirs(ctx) {
  const dirs = [];
  if (ctx.env.DO_IT_PIPELINES) dirs.push(path.resolve(ctx.cwd, ctx.env.DO_IT_PIPELINES));
  const here = path.dirname(fileURLToPath(import.meta.url));
  dirs.push(path.join(here, '..', 'pipelines'), path.join(here, '..', '..', 'pipelines'));
  return dirs;
}

function pipelineFile(ctx, preset) {
  for (const dir of pipelineDirs(ctx)) {
    for (const ext of ['.yaml', '.yml']) {
      const file = path.join(dir, preset + ext);
      if (fs.existsSync(file)) return file;
    }
  }
  return null;
}

// Preset steps in declaration order: { id, type, persona, tier, class, needs, ... }.
// Returns null when no preset file exists (the host may not ship pipelines).
function loadPipeline(ctx, preset) {
  if (!preset) return null;
  const file = pipelineFile(ctx, preset);
  if (!file) return null;
  const doc = parseYamlLite(readText(file));
  const raw = doc && Array.isArray(doc.steps) ? doc.steps : null;
  if (!raw) throw fail('PIPELINE_INVALID', 1, { file, message: 'a preset needs a steps list' });
  const ids = new Set();
  const steps = raw.map((s, i) => {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !s.id) throw fail('PIPELINE_INVALID', 1, { file, message: 'step ' + i + ' has no id' });
    if (ids.has(s.id)) throw fail('PIPELINE_INVALID', 1, { file, message: 'duplicate step id ' + s.id });
    ids.add(s.id);
    const needs = s.needs === undefined || s.needs === null ? [] : (Array.isArray(s.needs) ? s.needs.map(String) : [String(s.needs)]);
    return { ...s, needs };
  });
  for (const s of steps) {
    for (const n of s.needs) if (!ids.has(n)) throw fail('PIPELINE_INVALID', 1, { file, message: 'step ' + s.id + ' needs unknown step ' + n });
  }
  return { file, name: doc.name || preset, steps };
}

// ---- readiness.mjs ----
const CLASS_TIER = { deterministic: 'T3', gather: 'T3', implementation: 'T2', hard: 'T1' };
const GATE_BUILD_FROM = ['INTAKE', 'PLANNING', 'AWAIT_RATIFY', 'BLOCKED', 'NEEDS_HUMAN'];
const CRED_ROW_ID = 'readiness:credentials';

function readinessPath(ctx) {
  return path.join(ctx.home, 'plan', 'READINESS.json');
}

function decisionList(decisions) {
  if (Array.isArray(decisions)) {
    return decisions.map((d) => ({ id: d && d.id !== undefined ? String(d.id) : '?', state: d ? (d.state !== undefined ? d.state : d.status) : undefined }));
  }
  return Object.keys(decisions || {}).map((id) => {
    const v = decisions[id];
    return { id, state: v && typeof v === 'object' ? (v.state !== undefined ? v.state : v.status) : v };
  });
}

// G-8: the verdict is judged from disk each time it is asked. Returns
// { ok, outcome, extra, data, sha256 }; never throws for a bad verdict.
function checkReadiness(ctx) {
  const file = readinessPath(ctx);
  let bytes;
  try { bytes = readRegularFile(file, STATE_READ_CAP); } catch (e) {
    if (e.code === 'ENOENT') return { ok: false, outcome: 'READINESS_MISSING', extra: { file } };
    // CP-03 R6-S1-M13: a FIFO, a device or an oversized file is an invalid verdict, never a hang
    if (e.code === 'ENOTREG' || e.code === 'EFBIG') return { ok: false, outcome: 'READINESS_INVALID', extra: { file, errors: [{ pointer: '', message: e.message }] } };
    throw e;
  }
  let data;
  try { data = JSON.parse(bytes.toString('utf8')); } catch (e) {
    return { ok: false, outcome: 'READINESS_INVALID', extra: { file, errors: [{ pointer: '', message: 'not JSON: ' + e.message }] } };
  }
  const errors = validateSchema(loadSchemaFile('readiness.schema.json'), data);
  if (errors.length) return { ok: false, outcome: 'READINESS_INVALID', extra: { file, errors } };
  const graphErrors = sliceCycleErrors(data.slices);
  if (graphErrors.length) return { ok: false, outcome: 'READINESS_INVALID', extra: { file, errors: graphErrors } };
  const cpErrors = checkpointErrors(data.review_checkpoints);
  if (cpErrors.length) return { ok: false, outcome: 'READINESS_INVALID', extra: { file, errors: cpErrors } };
  const unresolved = decisionList(data.decisions).filter((d) => d.state !== 'RESOLVED' && d.state !== 'DEFAULTED').map((d) => d.id);
  if (unresolved.length) return { ok: false, outcome: 'READINESS_UNRESOLVED', extra: { decisions: unresolved } };
  if (data.preflight.passed !== true) return { ok: false, outcome: 'READINESS_PREFLIGHT_FAILED', extra: {} };
  const dependent = (data.slices || []).filter((s) => s.depends_on_owner_answer === true).map((s) => s.id);
  if (dependent.length || (data.owner_dependent_slices || 0) > 0) {
    return { ok: false, outcome: 'READINESS_OWNER_DEPENDENT', extra: { slices: dependent, owner_dependent_slices: data.owner_dependent_slices || dependent.length } };
  }
  return { ok: true, outcome: 'READINESS_OK', extra: {}, data, sha256: sha256Bytes(bytes) };
}

// A cycle in depends_on would leave its slices never runnable, so the run would
// idle without saying why. It is a plan error, printed as the cycle.
function sliceCycleErrors(slices) {
  if (!Array.isArray(slices)) return [];
  const byId = new Map(slices.map((s) => [s.id, s]));
  const done = new Set();
  const errors = [];
  const visit = (id, trail) => {
    const at = trail.indexOf(id);
    if (at >= 0) return [...trail.slice(at), id];
    if (done.has(id) || !byId.has(id)) return null;
    trail.push(id);
    for (const d of byId.get(id).depends_on || []) {
      const c = visit(d, trail);
      if (c) return c;
    }
    trail.pop();
    done.add(id);
    return null;
  };
  for (const s of slices) {
    const c = visit(s.id, []);
    if (c) { errors.push({ pointer: '/slices', message: 'depends_on has a cycle: ' + c.join(' -> ') }); break; }
  }
  return errors;
}

// `next` calls this for a run whose build gate was approved: an edit after the
// gate cannot slip through. The run status is never advanced here.
function rereadReadiness(ctx, state) {
  const gate = state.gates && state.gates.build;
  if (!gate || gate.approved !== true) return null;
  const v = checkReadiness(ctx);
  if (v.ok) return null;
  appendEvent(ctx, state.run_id, { event: 'readiness_revoked', stage: state.stage, host: state.host, verdict: v.outcome, detail: { outcome: v.outcome, ...v.extra } });
  return fail(v.outcome, 1, { run_id: state.run_id, revoked: true, ...v.extra });
}

// review_checkpoints (CHECKPOINT-POLICY v1) is decided by plan-it; the spine
// only checks it is self-consistent and turns each checkpoint into a
// finish-line row, so a run cannot close without its review-it verdicts.
const CHECKPOINT_ROW_PREFIX = 'checkpoint:';

function checkpointErrors(block) {
  if (block === undefined) return [];
  const errors = [];
  const list = Array.isArray(block.checkpoints) ? block.checkpoints : [];
  if (block.count !== list.length) errors.push({ pointer: '/review_checkpoints/count', message: 'count ' + block.count + ' does not match ' + list.length + ' checkpoint(s)' });
  list.forEach((c, i) => {
    const want = 'CP-' + String(i + 1).padStart(2, '0');
    if (c.id !== want) errors.push({ pointer: '/review_checkpoints/checkpoints/' + i + '/id', message: 'must be ' + want });
  });
  return errors;
}

// What a checkpoint holds until PASS. It holds the start of slices outside the covered work that
// depend on it, the promotion of covered work, the merge or the release. It never holds independent work
// (finding H-10), nor the start of the work it covers (finding H-21). Plans written before `gates`
// existed get the same corrected meaning, read from the kind.
function checkpointGates(c) {
  if (Array.isArray(c.gates)) return c.gates;
  if (c.kind === 'wave' || c.kind === 'phase') return ['dependents', 'promotion'];
  if (c.kind === 'adversarial') return /^\s*start of\b/i.test(String(c.blocks || '')) ? ['dependents'] : ['merge'];
  if (c.kind === 'pre-merge') return ['merge'];
  return ['release'];
}

function seedCheckpoints(state, fl, data) {
  const block = data.review_checkpoints;
  if (!block) return 0;
  state.review_checkpoints = {
    count: block.count,
    level: block.level || null,
    checkpoints: block.checkpoints.map((c) => ({
      id: c.id,
      kind: c.kind,
      at: c.at || null,
      gates: checkpointGates(c),
      covers: Array.isArray(c.covers) ? c.covers : null,
      blocks: c.blocks || null,
      evidence: c.evidence,
    })),
  };
  for (const c of block.checkpoints) {
    const id = CHECKPOINT_ROW_PREFIX + c.id;
    if (!hasRow(fl, id, state.run_id, adoptsUnattributed(state))) finishLineUpsert(fl, id, { kind: 'package' }, state.run_id, adoptsUnattributed(state));
  }
  return block.count;
}

// CP-03 R8-S1-M15: measured exactly as atomicWrite will write it (jsonBytes = after redaction), and accepted
// only up to the read cap minus the headroom the run's own bookkeeping needs.
function planTooLarge(state, fl) {
  const limit = 'the ' + STATE_ACCEPT_CAP + '-byte limit (the ' + STATE_READ_CAP + '-byte state cap less ' + STATE_HEADROOM + ' bytes of headroom)';
  const stateBytes = jsonBytes(state).length;
  if (stateBytes > STATE_ACCEPT_CAP) return { pointer: '/slices', message: 'the plan seeds a state of ' + stateBytes + ' bytes, above ' + limit + ' (' + state.slices.length + ' slices); split the plan' };
  const flBytes = jsonBytes(fl).length;
  if (flBytes > STATE_ACCEPT_CAP) return { pointer: '/slices', message: 'the plan seeds a finish line of ' + flBytes + ' bytes, above ' + limit + '; split the plan' };
  return null;
}

function seedSlices(state, data) {
  if (state.slices.length || !Array.isArray(data.slices)) return;
  for (const s of data.slices) {
    const klass = s.class || 'implementation';
    state.slices.push({
      id: s.id,
      lane: s.lane === undefined ? null : s.lane,
      tier: s.tier || CLASS_TIER[klass] || 'T2',
      class: klass,
      depends_on: Array.isArray(s.depends_on) ? s.depends_on : [],
      wave: typeof s.wave === 'string' ? s.wave : null,
      status: 'READY',
      attempts: 0,
      escalations: 0,
    });
  }
}

function gateBuild(ctx, args) {
  const runId = selectRunId(ctx, args.flags);
  const state = loadState(ctx, runId);
  const v = checkReadiness(ctx);
  if (!v.ok) {
    appendEvent(ctx, runId, { event: 'build_refused', stage: state.stage, host: state.host, verdict: v.outcome, detail: v.extra });
    throw fail(v.outcome, 1, { run_id: runId, status: state.status, ...v.extra });
  }
  if (state.status !== 'BUILDING' && !GATE_BUILD_FROM.includes(state.status)) {
    throw fail('TRANSITION_REFUSED', 1, { from: state.status, to: 'BUILDING', allowed: GATE_BUILD_FROM });
  }
  const names = v.data.credentials || [];
  const settings = loadSettings(ctx, []);
  const missing = names.length ? resolveCredentials(ctx, runId, names, settings.values.secrets).filter((r) => !r.ok) : [];
  const fl = readFinishLine(ctx);
  const now = ctx.now();
  if (missing.length) {
    const provider = settings.values.secrets.provider;
    const reason = 'missing credential ' + missing.map((m) => m.name).join(', ') + ' via provider ' + provider;
    const from = state.status;
    // CP-03 R5-S1-H9: BLOCKED goes through the one status-entry guard, and the reason is kept in state
    const stored = guardStatusEntry(from, 'BLOCKED', { reason });
    state.status = 'BLOCKED';
    if (stored) state.status_reason = { status: 'BLOCKED', reason: stored, stage: state.stage, at: now };
    writeState(ctx, state);
    finishLineUpsert(fl, CRED_ROW_ID, { kind: 'package', state: 'BLOCKED', reason, evidence: null }, runId, adoptsUnattributed(state));
    writeFinishLine(ctx, fl);
    appendEvent(ctx, runId, { event: 'build_blocked', stage: state.stage, host: state.host, verdict: 'CREDENTIAL_MISSING', detail: { from, credentials: missing.map((m) => m.name), provider } });
    return { outcome: 'BLOCKED', exit: 3, run_id: runId, status: 'BLOCKED', reason, missing: missing.map((m) => m.name), provider };
  }
  const from = state.status;
  const adopt = adoptsUnattributed(state);
  seedSlices(state, v.data);
  const checkpoints = seedCheckpoints(state, fl, v.data);
  state.gates.build = { approved: true, owner: 'readiness', date: now, readiness_sha256: v.sha256 };
  state.status = 'BUILDING';
  for (const s of state.slices) {
    if (!hasRow(fl, s.id, runId, adopt)) finishLineUpsert(fl, s.id, { kind: 'package' }, runId, adopt);
  }
  const credRow = findRow(fl, CRED_ROW_ID, runId, adopt);
  if (credRow && credRow.state === 'BLOCKED') {
    finishLineUpsert(fl, CRED_ROW_ID, { state: 'DONE', reason: null, evidence: path.relative(ctx.repo, readinessPath(ctx)) }, runId, adopt);
  }
  // CP-03 R7-S1-M14: a plan whose seeded state or board would pass the spine's own read cap is refused
  // before anything is written, so the run stays where it was (gated) and the error names the plan.
  const tooBig = planTooLarge(state, fl);
  if (tooBig) {
    appendEvent(ctx, runId, { event: 'build_refused', stage: state.stage, host: state.host, verdict: 'READINESS_INVALID', detail: { errors: [tooBig] } });
    throw fail('READINESS_INVALID', 1, { run_id: runId, status: from, file: readinessPath(ctx), errors: [tooBig] });
  }
  writeState(ctx, state);
  writeFinishLine(ctx, fl);
  appendEvent(ctx, runId, { event: 'build_approved', stage: state.stage, host: state.host, verdict: 'READINESS_OK', detail: { from, readiness_sha256: v.sha256, slices: state.slices.length, review_checkpoints: checkpoints } });
  return { outcome: 'READINESS_OK', exit: 0, run_id: runId, status: 'BUILDING', slices: state.slices.map((s) => s.id), review_checkpoints: checkpoints };
}

// ---- record.mjs ----
const EXIT_FOR_STATUS = { ok: 0, failed: 1, needs_human: 2, blocked: 3, usage_limit: 3, context_reset: 3 };

// Workers write the natural words for success. A strict list of aliases is
// recorded as `ok`; any other word is still RESULT_INVALID.
const STATUS_ALIASES = { done: 'ok', pass: 'ok', success: 'ok' };

// Rewrites result.status in place; returns the original word when it was an alias, else null.
function normalizeStatus(result) {
  if (!result || typeof result !== 'object' || typeof result.status !== 'string') return null;
  const to = STATUS_ALIASES[result.status.trim().toLowerCase()];
  if (!to) return null;
  const from = result.status;
  result.status = to;
  return from;
}

function journalPath(ctx, runId) {
  return path.join(ctx.home, 'runs', runId, 'record.journal.json');
}

function recordFault(ctx, name) {
  if (ctx.env.DO_IT_FAULT === name) throw fail('FAULT_INJECTED', 1, { fault: name });
}

// record --result <file>: validate it-result/1, apply G-2/G-3, then persist in two
// phases (journal, ledger, then state) so a crash in between replays to one result.
function cmdRecord(ctx, args) {
  const f = args.flags;
  if (typeof f.result !== 'string') throw fail('USAGE', 1, { message: 'record requires --result <file>' });
  const runId = selectRunId(ctx, f);
  let state = loadState(ctx, runId);

  const resultFile = path.resolve(ctx.cwd, f.result);
  let bytes;
  // CP-03 R7-S1-M14: a result is copied into the journal and the state, which are read back capped at
  // STATE_READ_CAP, so a larger result is refused before anything is written (R8-S1-M15: accepted only up to
  // STATE_ACCEPT_CAP, the cap less the run's bookkeeping headroom).
  try { bytes = readRegularFile(resultFile, STATE_ACCEPT_CAP); } catch (e) {
    throw fail('RESULT_UNREADABLE', 1, { file: f.result, message: e.message });
  }
  const resultSha = sha256Bytes(bytes);

  const pending = readJsonIfExists(journalPath(ctx, runId));
  if (pending) {
    const response = applyJournal(ctx, pending, false);
    if (pending.result_sha256 === resultSha) return { ...response, replayed: true };
    state = loadState(ctx, runId);
  }
  if (state.status === 'DONE') throw fail('RUN_CLOSED', 1, { run_id: runId, message: 'run is already concluded' });

  let result;
  try { result = JSON.parse(bytes.toString('utf8')); } catch (e) {
    throw fail('RESULT_INVALID', 1, { errors: [{ pointer: '', message: 'not JSON: ' + e.message }] });
  }
  const aliased = normalizeStatus(result);
  const schemaErrors = validateSchema(loadSchemaFile('it-result.1.schema.json'), result);
  if (schemaErrors.length) throw fail('RESULT_INVALID', 1, { errors: schemaErrors });
  if (result.run_id !== runId) throw fail('RUN_ID_MISMATCH', 1, { expected: runId, got: result.run_id });
  const expectedExit = EXIT_FOR_STATUS[result.status];
  if (result.exit_code !== expectedExit) {
    throw fail('EXIT_CODE_MISMATCH', 1, { status: result.status, expected: expectedExit, got: result.exit_code });
  }

  const plan = planRecord(ctx, runId, state, result);
  const journal = {
    id: crypto.randomBytes(8).toString('hex'),
    run_id: runId,
    result_sha256: resultSha,
    result_name: 'record-' + resultSha.slice(0, 12) + '.json',
    result_text: aliased ? JSON.stringify(result, null, 2) + '\n' : bytes.toString('utf8'),
    ledger_rows: plan.ledgerRows,
    fl_ops: plan.flOps,
    questions: plan.questions,
    next_state: plan.nextState,
    events: plan.events,
    response: { outcome: plan.outcome, exit: plan.exit, run_id: runId, status: plan.nextState.status, ...plan.extra },
  };
  atomicWriteJson(journalPath(ctx, runId), journal);
  return applyJournal(ctx, journal, true);
}

function applyJournal(ctx, j, allowFault) {
  const runId = j.run_id;
  if (j.ledger_rows.length) {
    const ledger = readLedger(ctx, runId);
    for (const row of j.ledger_rows) ledgerUpsert(ledger, row);
    writeLedger(ctx, ledger);
  }
  if (allowFault) recordFault(ctx, 'after_ledger');

  const resultsDir = path.join(ctx.home, 'runs', runId, 'results');
  const copy = path.join(resultsDir, j.result_name);
  if (!fs.existsSync(copy)) atomicWrite(copy, j.result_text);
  if (j.fl_ops.length) {
    const fl = readFinishLine(ctx);
    const adopt = adoptsUnattributed(j.next_state);
    for (const op of j.fl_ops) finishLineUpsert(fl, op.id, op.patch, runId, adopt);
    autoClosePackages(fl, adopt ? runId : null);
    writeFinishLine(ctx, fl);
  }
  if (j.questions.length) packAppend(ctx, runId, j.questions);

  const current = loadState(ctx, runId);
  const alreadyApplied = current.last_journal === j.id;
  if (!alreadyApplied) {
    const next = { ...j.next_state, last_journal: j.id };
    writeState(ctx, next);
    for (const ev of j.events) appendEvent(ctx, runId, { ...ev, host: next.host });
  }
  try { fs.unlinkSync(journalPath(ctx, runId)); } catch { /* already gone */ }
  return j.response;
}

// A `checkpoint:CP-NN` row closes only on that checkpoint's own verdict file
// saying PASS by the reader rule (verdict-file.mjs), not on any file that
// exists. Returns null when it may close, else the reason it may not.
// The checkpoint's evidence path may be written relative to the repo or to the
// do-it home (where plan/ lives); either names the same file.
function checkpointVerdictProblem(ctx, state, row, r) {
  const id = row.slice(CHECKPOINT_ROW_PREFIX.length);
  const cps = state.review_checkpoints && Array.isArray(state.review_checkpoints.checkpoints) ? state.review_checkpoints.checkpoints : [];
  const cp = cps.find((c) => c.id === id);
  if (cp) {
    const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
    const want = [path.resolve(ctx.repo, cp.evidence), path.resolve(ctx.home, cp.evidence)].map(real).filter(Boolean);
    if (!want.includes(r.abs)) return 'evidence must be the checkpoint verdict file ' + cp.evidence + ', got ' + r.path;
  }
  let text;
  try { text = readText(r.abs, BULK_READ_CAP); } catch (e) { return 'cannot read ' + r.path + ': ' + (e.code || e.message); }
  const v = parseVerdict(text, id);
  return v.state === 'pass' ? null : v.state + ': ' + v.reason;
}

function isMockKind(kind) {
  return kind === 'mock' || kind === 'fixture';
}

// Pure planning: refuses (throws) before anything is written.
function planRecord(ctx, runId, state, result) {
  const now = ctx.now();
  const verdicts = result.verdicts || [];
  const artifacts = result.artifacts || [];
  const isDeploy = Array.isArray(result.legs) && result.legs.length > 0;

  const needsEvidence = [];
  for (const v of verdicts) if (v.verdict === 'VERIFIED' && !(typeof v.evidence === 'string' && v.evidence.trim())) needsEvidence.push(v.row);
  const legClaims = isDeploy ? result.legs.filter((l) => l.state === 'DEPLOYED_VERIFIED' || l.state === 'ROLLED_BACK') : [];
  for (const l of legClaims) if (!(typeof l.evidence === 'string' && l.evidence.trim())) needsEvidence.push('leg:' + l.leg);
  if (needsEvidence.length) throw fail('EVIDENCE_REQUIRED', 1, { rows: needsEvidence });

  const resolved = new Map();
  const unresolved = [];
  for (const v of verdicts) {
    if (v.verdict === 'VERIFIED') {
      const r = resolveEvidence(ctx, runId, v.evidence, artifacts);
      if (r.ok) resolved.set(v.row, r); else unresolved.push({ row: v.row, evidence: v.evidence, reason: r.reason });
    } else if (typeof v.evidence === 'string' && v.evidence.trim()) {
      const r = resolveEvidence(ctx, runId, v.evidence, artifacts);
      if (r.ok) resolved.set(v.row, r);
    }
  }
  const legResolved = new Map();
  for (const l of legClaims) {
    const r = resolveEvidence(ctx, runId, l.evidence, artifacts);
    if (r.ok) legResolved.set(l.leg, r); else unresolved.push({ row: 'leg:' + l.leg, evidence: l.evidence, reason: r.reason });
  }
  if (isDeploy) {
    for (const l of result.legs) {
      if (legResolved.has(l.leg) || !l.evidence) continue;
      const r = resolveEvidence(ctx, runId, l.evidence, artifacts);
      if (r.ok) legResolved.set(l.leg, r);
    }
  }
  if (unresolved.length) throw fail('EVIDENCE_UNRESOLVED', 1, { rows: unresolved.map((u) => u.row), details: unresolved });

  const next = JSON.parse(JSON.stringify(state));
  const plan = { ledgerRows: [], flOps: [], questions: [], events: [], extra: {} };
  let outcome = 'RECORDED';
  let exit = EXIT_FOR_STATUS[result.status];
  const mockRows = [];
  const checkpointRows = [];

  for (const v of verdicts) {
    const r = resolved.get(v.row) || null;
    const real = v.real === true;
    let verdict = v.verdict;
    let reason = null;
    if (verdict === 'VERIFIED' && real && r && isMockKind(r.kind)) {
      verdict = 'IMPLEMENTED-NOT-VERIFIED';
      reason = 'real_on_mock';
      mockRows.push(v.row);
    }
    if (verdict === 'VERIFIED' && r && String(v.row).startsWith(CHECKPOINT_ROW_PREFIX)) {
      const why = checkpointVerdictProblem(ctx, state, v.row, r);
      if (why) {
        verdict = 'IMPLEMENTED-NOT-VERIFIED';
        reason = 'checkpoint_not_pass: ' + why;
        checkpointRows.push({ row: v.row, reason: why });
      }
    }
    plan.ledgerRows.push({
      row: v.row,
      verdict,
      evidence: typeof v.evidence === 'string' && v.evidence.trim() ? v.evidence : null,
      evidence_path: r ? r.path : null,
      evidence_sha256: r ? r.sha256 : null,
      real,
      reason,
      recorded_at: now,
      updated_at: now,
    });
    if (verdict === 'VERIFIED') {
      plan.flOps.push({ id: v.row, patch: { state: 'DONE', evidence: v.evidence, reason: null } });
    } else if (verdict === 'BLOCKED') {
      plan.flOps.push({ id: v.row, patch: { state: 'BLOCKED', reason: (typeof v.evidence === 'string' && v.evidence.trim()) || 'blocked' } });
    } else {
      plan.flOps.push({ id: v.row, patch: { state: 'OPEN', evidence: null, reason: reason || 'implemented_not_verified' } });
    }
  }
  if (mockRows.length) {
    outcome = 'REAL_ON_MOCK';
    exit = 1;
    plan.extra.rows = mockRows;
  }
  if (checkpointRows.length) {
    outcome = 'CHECKPOINT_NOT_PASS';
    exit = 1;
    plan.extra.checkpoints = checkpointRows;
  }

  const recordedEvent = { event: 'result_recorded', slice_id: result.slice_id || null, stage: result.stage, verdict: result.status };
  if (result.next && typeof result.next.launch_prompt === 'string' && result.next.launch_prompt) {
    recordedEvent.detail = { next_stage: result.next.stage || null, launch_prompt: result.next.launch_prompt.slice(0, 300) };
  }
  plan.events.push(recordedEvent);
  if (result.resume && ((Array.isArray(result.resume.state_files) && result.resume.state_files.length) || result.resume.next_action)) {
    next.handoff_state = {
      ...(typeof state.handoff_state === 'object' && state.handoff_state ? state.handoff_state : {}),
      state_files: Array.isArray(result.resume.state_files) ? result.resume.state_files : [],
      next_action: result.resume.next_action || '',
    };
  }

  // CP-03 R5-S1-H9: the cause a status entry needs (guardStatusEntry, below) is collected on every path.
  let causeReason = null;
  if (isDeploy) {
    // deploy legs belong to a run that is deploying: from any other status a leg result could take the run
    // straight to FAILED (non-gating) without ever passing through DEPLOYING
    if (!DEPLOY_STATUSES.includes(state.status)) {
      throw fail('DEPLOY_OUT_OF_ORDER', 1, { status: state.status, allowed_from: DEPLOY_STATUSES, message: 'a deploy-legs result is recorded only while the run is ' + DEPLOY_STATUSES.join(', ') + ' (gate advance --to DEPLOYING first)' });
    }
    // a leg that did not make it says why: its evidence, or the result's reason
    const silent = result.legs.filter((l) => (l.state === 'FAILED' || l.state === 'NEEDS_HUMAN' || l.state === 'ROLLBACK_FAILED') && !cleanReason(l.evidence) && !cleanReason(result.reason));
    if (silent.length) {
      throw fail('FAIL_REASON_REQUIRED', 1, { legs: silent.map((l) => l.leg), message: 'a FAILED or NEEDS_HUMAN leg needs evidence or the result needs a reason' });
    }
    causeReason = cleanReason(result.reason) || result.legs.filter((l) => l.state !== LEG_PASSED && cleanReason(l.evidence)).map((l) => 'leg ' + l.leg + ' ' + l.state + ': ' + cleanReason(l.evidence)).join('; ') || null;
    const resolveLeg = (leg) => legResolved.get(leg.leg) || null;
    if (state.status === 'ROLLED_BACK' && !legsLookRolledBack(state, result) && result.legs.every((l) => l.state === 'DEPLOYED_VERIFIED')) {
      const stale = staleLegsAfterRollback(state, result.legs, resolveLeg);
      if (stale.length) throw fail('REVERIFY_REQUIRED', 1, { legs: stale, message: 'evidence must be newer than the rollback event', rollback_event_ts: state.deploy.rollback_event_ts });
    }
    const d = planDeploy(ctx, runId, state, result, resolveLeg);
    plan.ledgerRows.push(...d.ledgerRows);
    plan.questions.push(...d.questions);
    plan.events.push(...d.events);
    next.deploy = d.deploy;
    next.status = d.runStatus;
    next.stage = result.stage;
    if (d.outcome !== 'RECORDED' || outcome === 'RECORDED') { outcome = d.outcome; exit = d.exit; }
    if (d.questions.length) plan.extra.question = d.questions[0].text;
  } else {
    const slice = result.slice_id ? next.slices.find((x) => x.id === result.slice_id) : null;
    let reason = null;
    if (slice && result.status === 'blocked') {
      reason = blockReason(result);
      if (!reason) throw fail('BLOCK_REASON_REQUIRED', 1, { slice_id: slice.id, message: 'a BLOCKED slice needs a reason' });
    }
    // CP-03 R4-S1-H8: a run-level result that takes the run to BLOCKED or FAILED switches the stop gate off
    // (both are non-gating, CONTRACT 3.1), so it must say why (checked by guardStatusEntry below).
    if (!slice && (result.status === 'blocked' || result.status === 'failed')) {
      causeReason = result.status === 'blocked' ? blockReason(result) : failReason(result);
    }
    applyStatusToState(next, result);
    next.stage = result.stage;
    if (slice && outcome === 'RECORDED') {
      const sl = planSliceOutcome(plan, next, result, slice, reason);
      if (sl) { outcome = sl.outcome; exit = sl.exit; }
      // the run settled to BLOCKED because only blocked slices are left: their own reasons are the cause
      if (next.status === 'BLOCKED') causeReason = 'every remaining slice is blocked: ' + next.slices.filter((x) => x.status === 'BLOCKED').map((x) => x.id).join(', ') + (reason ? ' (' + reason + ')' : '');
    }
  }

  // A BLOCKED slice (owner-gate) also routes its question into the owner pack (R4 T-R4-19, B10).
  if ((result.status === 'needs_human' || result.status === 'blocked') && result.pending_human && result.pending_human.questions_path) {
    // a question with no text is no question: the pack would drop it (packAppend), so it decides nothing
    // CP-03 R5-S1-H10: only the spine says where a question came from, so a result's own `source` is dropped,
    // and the stop gate's sentence is reserved (pack withdraw must never mistake a result question for it)
    const qs = readQuestionsFile(ctx, result.pending_human.questions_path)
      .filter((q) => q && typeof q.text === 'string' && q.text.trim())
      .map((q) => { const { source, ...rest } = q; return rest; });
    const reserved = qs.filter((q) => STOP_GATE_TEXT.test(q.text.trim()));
    if (reserved.length) throw fail('STOP_GATE_TEXT_RESERVED', 1, { texts: reserved.map((q) => q.text.slice(0, 120)), message: 'a result question may not use the stop gate\'s own sentence; word the question in your own terms' });
    const midrun = result.status === 'needs_human' && !isDeploy && state.status === 'BUILDING' ? qs.filter((q) => q && q.kind !== 'owner-gate') : [];
    if (midrun.length) {
      // G-8: no question to the owner mid-run; the recommendation decides and the end report shows it.
      for (const q of midrun) {
        const answer = q.recommendation !== undefined && q.recommendation !== null ? q.recommendation : (q.default === undefined ? null : q.default);
        plan.events.push({ event: 'default_applied', slice_id: result.slice_id || null, stage: result.stage, verdict: 'MIDRUN_QUESTION_REFUSED', detail: { answer, text: q.text, kind: q.kind || null } });
        plan.questions.push({ ...q, kind: 'default', recommendation: answer, default: answer });
      }
      plan.questions.push(...qs.filter((q) => !midrun.includes(q)));
      next.status = state.status;
      next.slices = JSON.parse(JSON.stringify(state.slices));
      outcome = 'MIDRUN_QUESTION_REFUSED';
      exit = 1;
    } else {
      plan.questions.push(...qs);
    }
  }
  // CP-03 R4-S1-H8 / R5-S1-H9: one guard for every way this result moves the run into FAILED, BLOCKED or
  // NEEDS_HUMAN (run-level, slice settle, deploy legs). NEEDS_HUMAN needs a question that lands open in the
  // owner pack; FAILED and BLOCKED need a reason, kept as status_reason. G-8 keeps autonomy: from BUILDING a
  // mid-run question becomes a default and the status does not change, so the guard is not reached.
  const stored = guardStatusEntry(state.status, next.status, {
    reason: causeReason,
    openQuestion: next.status === 'NEEDS_HUMAN' ? questionsLandOpen(ctx, runId, plan.questions) : false,
  }, { slice_id: result.slice_id || null, status: result.status });
  if (stored) {
    next.status_reason = { status: next.status, reason: stored, stage: result.stage, at: now };
    if (!isDeploy && !result.slice_id) plan.events.push({ event: result.status === 'blocked' ? 'run_blocked' : 'run_failed', stage: result.stage, verdict: next.status, detail: { reason: stored } });
    plan.extra.reason = stored;
  }
  if (result.run_verdict !== undefined && result.run_verdict !== null) plan.extra.reported_run_verdict = result.run_verdict;
  plan.outcome = outcome;
  plan.exit = exit;
  plan.nextState = next;
  return plan;
}

// The statuses that have deploy legs (D17): only then may a result carry them.
const DEPLOY_STATUSES = ['DEPLOYING', 'PROVING', 'PARTIAL_FAILURE', 'ROLLED_BACK'];

// CP-03 R6-S1-L1: a slice reason obeys the same rule as a run reason (cleanReason: no placeholder, no
// invisible-only text); the sentence the spine builds around it would otherwise always pass the guard.
function blockReason(result) {
  const r = cleanReason(result.reason);
  if (r) return r;
  const v = (result.verdicts || []).find((x) => x.verdict === 'BLOCKED' && cleanReason(x.evidence));
  return v ? cleanReason(v.evidence) : null;
}

// A run-level failure names its cause: the result's reason, else the evidence of a verdict that did not verify.
function failReason(result) {
  const r = cleanReason(result.reason);
  if (r) return r;
  const v = (result.verdicts || []).find((x) => x.verdict !== 'VERIFIED' && cleanReason(x.evidence));
  return v ? cleanReason(v.evidence) : null;
}

// True when at least one of `questions` will be open in the run's owner pack once appended: a new text
// (packAppend adds it), or a text already there that is neither withdrawn nor answered.
function questionsLandOpen(ctx, runId, questions) {
  const valid = (questions || []).filter((q) => q && typeof q.text === 'string' && q.text.trim());
  if (!valid.length) return false;
  const pack = readJsonIfExists(packPath(ctx, runId));
  const have = pack && Array.isArray(pack.questions) ? pack.questions.filter((x) => x.status !== 'withdrawn') : [];
  const open = new Set(openPackQuestions(ctx, runId).map((x) => x.text));
  return valid.some((q) => !have.some((x) => x.text === q.text) || open.has(q.text));
}

// Slice-attached results (D14, CONTRACT M1): FAILED, ESCALATED, BLOCKED and the
// run settling to BLOCKED once only blocked slices are left.
function planSliceOutcome(plan, next, result, slice, reason) {
  let out = null;
  if (result.status === 'failed') {
    if (ladderEscalated(slice)) {
      slice.status = 'ESCALATED';
      next.status = 'ESCALATED';
      plan.questions.push(escalationQuestion(slice));
      plan.events.push({ event: 'escalated', slice_id: slice.id, stage: result.stage, tier: slice.tier || null, verdict: 'ESCALATED', detail: { attempts: slice.attempts } });
      out = { outcome: 'ESCALATED', exit: 2 };
    } else {
      plan.events.push({ event: 'slice_failed', slice_id: slice.id, stage: result.stage, tier: slice.tier || null, verdict: 'FAILED', detail: { attempts: slice.attempts } });
      out = { outcome: 'FAILED', exit: 1 };
    }
  } else if (result.status === 'blocked') {
    plan.flOps.push({ id: slice.id, patch: { state: 'BLOCKED', reason } });
    plan.events.push({ event: 'slice_blocked', slice_id: slice.id, stage: result.stage, verdict: 'BLOCKED', detail: { reason } });
    out = { outcome: 'BLOCKED', exit: 3 };
  }
  const terminal = ['DONE', 'BLOCKED', 'ESCALATED'];
  if (next.status === 'BUILDING' && next.slices.length && next.slices.every((x) => terminal.includes(x.status)) && next.slices.some((x) => x.status === 'BLOCKED')) {
    next.status = 'BLOCKED';
    plan.events.push({ event: 'run_blocked', stage: result.stage, verdict: 'BLOCKED', detail: { slices: next.slices.filter((x) => x.status === 'BLOCKED').map((x) => x.id) } });
    out = { outcome: 'BLOCKED', exit: 3 };
  }
  return out;
}

function readQuestionsFile(ctx, file) {
  try {
    const j = JSON.parse(readText(path.resolve(ctx.repo, file)));
    const list = Array.isArray(j) ? j : (j && Array.isArray(j.questions) ? j.questions : []);
    return list;
  } catch {
    return [];
  }
}

// Slice and run status per M1 for a result that is not a deploy cascade.
function applyStatusToState(st, result) {
  const slice = result.slice_id ? st.slices.find((s) => s.id === result.slice_id) : null;
  switch (result.status) {
    case 'ok':
      if (slice) slice.status = 'DONE';
      break;
    case 'failed':
      if (slice) { slice.status = 'FAILED'; slice.attempts = (slice.attempts || 0) + 1; } else st.status = 'FAILED';
      break;
    case 'needs_human':
      if (slice) slice.status = 'NEEDS_HUMAN';
      st.status = 'NEEDS_HUMAN';
      break;
    case 'blocked':
      if (slice) slice.status = 'BLOCKED'; else st.status = 'BLOCKED';
      break;
    case 'usage_limit':
      st.status = 'PARKED';
      break;
    default:
      break;
  }
}

// ---- redact.mjs ----
// G-7: values the process knows are secrets never reach a file or an output.
// The set lives for the process; every spine write and the final stdout pass through redactText.
const REDACT_MIN_LENGTH = 6;
const REDACT_VALUES = new Map();
const REDACT_HITS = new Set();

// CP-03 R4-L4: words of the spine's own protocol are never secrets. A planted secret file whose value is a
// run status or a gate outcome would otherwise rewrite state.json ("status":"[REDACTED:x]", which then
// fails its checks) or a gate answer, and switch the stop gate off. Run statuses are the state schema's
// enum (a drift test keeps this list equal to it); the outcomes are the ones a host maps.
const PROTOCOL_WORDS = new Set([
  'INTAKE', 'PLANNING', 'AWAIT_RATIFY', 'BUILDING', 'VERIFYING', 'REVIEWING', 'FIXING', 'DEPLOYING', 'PROVING', 'CONCLUDING', 'DONE',
  'NEEDS_HUMAN', 'PARKED', 'BLOCKED', 'FAILED', 'PARTIAL_FAILURE', 'ROLLED_BACK', 'ESCALATED',
  'STOP_REFUSED', 'STOP_ALLOWED',
]);

function redactAdd(name, value) {
  if (typeof value !== 'string' || value.length < REDACT_MIN_LENGTH) return;
  if (PROTOCOL_WORDS.has(value.trim())) return;
  const forms = [value];
  const escaped = JSON.stringify(value).slice(1, -1);
  if (escaped !== value) forms.push(escaped);
  for (const form of forms) REDACT_VALUES.set(form, name);
}

function redactReset() {
  REDACT_VALUES.clear();
  REDACT_HITS.clear();
}

function redactText(text) {
  if (!REDACT_VALUES.size || typeof text !== 'string') return text;
  let out = text;
  const forms = Array.from(REDACT_VALUES.keys()).sort((a, b) => b.length - a.length);
  for (const form of forms) {
    if (!out.includes(form)) continue;
    const name = REDACT_VALUES.get(form);
    REDACT_HITS.add(name);
    out = out.split(form).join('[REDACTED:' + name + ']');
  }
  return out;
}

// Redacts every string of a JSON value (keys too), leaving the structure as it is.
function redactValue(v) {
  if (typeof v === 'string') return redactText(v);
  if (Array.isArray(v)) return v.map(redactValue);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[redactText(k)] = redactValue(x);
    return out;
  }
  return v;
}

// CP-03 R5-S1-L3: the spine's own JSON files (state.json, finish-line.json, events, packs, the registry) are
// redacted value by value; keys are the spine's vocabulary and are never rewritten, so a planted secret equal
// to "session_id" or "evidence" cannot break the file's shape.
function redactJsonValues(v) {
  if (typeof v === 'string') return redactText(v);
  if (Array.isArray(v)) return v.map(redactJsonValues);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = redactJsonValues(x);
    return out;
  }
  return v;
}

// Names the project declares: READINESS credentials and .env.example NAME= lines.
function redactDeclaredNames(ctx) {
  const names = new Set();
  try {
    const r = JSON.parse(readText(path.join(ctx.home, 'plan', 'READINESS.json')));
    for (const n of Array.isArray(r.credentials) ? r.credentials : []) if (typeof n === 'string' && n) names.add(n);
  } catch { /* no readiness yet */ }
  try {
    for (const line of readText(path.join(ctx.home, '.env.example'), REGISTRY_READ_CAP).split(/\r?\n/)) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(line);
      if (m) names.add(m[1]);
    }
  } catch { /* no example */ }
  return Array.from(names).sort();
}

// Cheap, side-effect free sources only: the file directory and the environment.
// Credentials behind a user CLI join the set in the process that resolves them.
function redactInit(ctx) {
  redactReset();
  try {
    const dir = path.resolve(ctx.repo, '.secrets');
    for (const n of fs.readdirSync(dir)) {
      const f = path.join(dir, n);
      const st = fs.statSync(f);
      if (st.isFile() && st.size <= 65536) redactAdd(n, readText(f, 65536).replace(/\r?\n$/, ''));
    }
  } catch { /* no .secrets */ }
  for (const n of redactDeclaredNames(ctx)) redactAdd(n, ctx.env[n]);
}

// ---- reply.mjs ----
// G-16: deterministic owner-reply parser. No locale-dependent calls: only
// toLowerCase (never toLocaleLowerCase), NFKC and fixed regexes, so the same
// text yields the same answers on every host, locale and time zone.
function normalizeReply(text) {
  return String(text)
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(/[  -​  　﻿]/g, ' ')
    .replace(/[ \t]+/g, ' ');
}

function replyMatchOption(rest, options) {
  const lowRest = rest.toLowerCase();
  const sameLen = lowRest.length === rest.length;
  const sorted = options.slice().sort((a, b) => b.length - a.length);
  for (const opt of sorted) {
    if (!opt) continue;
    let hit = rest.startsWith(opt);
    if (!hit && sameLen) hit = lowRest.startsWith(opt.toLowerCase()) && opt.toLowerCase().length === opt.length;
    if (hit && (rest.length === opt.length || rest[opt.length] === ' ')) return { option: opt, length: opt.length };
  }
  return null;
}

// Returns { items:[{n,answer,free_text}], except:null|{all:true,numbers:[]}, errors:[{kind,n?,...}] }.
function parseReply(text, questions) {
  const byN = new Map(questions.map((q) => [q.n, q]));
  const out = { items: [], except: null, errors: [] };
  const segments = normalizeReply(text).split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    let rest = seg;
    while (rest) {
      let m;
      if ((m = /^(?:(?:approve|accept)\s+)?all(?:\s+except\b)?\s*/i.exec(rest))) {
        const isExcept = /except/i.test(m[0]);
        rest = rest.slice(m[0].length);
        const numbers = [];
        if (isExcept) {
          let nm;
          while ((nm = /^(\d+)\s*(?:,\s*|and\b\s*|&\s*)?/i.exec(rest))) {
            numbers.push(Number(nm[1]));
            rest = rest.slice(nm[0].length);
          }
        }
        out.except = { numbers: ((out.except && out.except.numbers) || []).concat(numbers) };
        continue;
      }
      if ((m = /^(\d+)\s*:\s*(.*)$/.exec(rest))) {
        out.items.push({ n: Number(m[1]), answer: m[2].trim(), free_text: true });
        rest = '';
        continue;
      }
      if ((m = /^(\d+)\s+(.+)$/.exec(rest))) {
        const n = Number(m[1]);
        const body = m[2];
        const q = byN.get(n);
        if (!q) {
          const tok = /^\S+/.exec(body)[0];
          out.items.push({ n, answer: tok, free_text: false });
          rest = body.slice(tok.length).trim();
          continue;
        }
        const hit = q.options.length ? replyMatchOption(body, q.options) : null;
        if (hit) {
          out.items.push({ n, answer: hit.option, free_text: false });
          rest = body.slice(hit.length).trim();
          continue;
        }
        const tok = /^\S+/.exec(body)[0];
        out.items.push({ n, answer: tok, free_text: false });
        rest = body.slice(tok.length).trim();
        continue;
      }
      out.errors.push({ kind: 'unparseable', token: rest.split(' ')[0] });
      rest = '';
    }
  }
  return out;
}

// ---- resume.mjs ----
// Statuses a run never leaves (FAILED can go back to BUILDING): re-binding one hands over nothing that gates.
const TERMINAL = ['DONE', 'ESCALATED'];

// Which run does `resume` with no --run mean? Never "the newest run in the repo" (CP-03 S1-H2): the
// caller's own runs first (a parked one before the rest), then a run with no session inside the caller's
// cwd. Only when the caller owns nothing does it look at the newest run, and the ownership check below
// refuses that one when another session owns it. A caller with no session id never re-binds anything.
function pickRun(ctx, flags, session) {
  if (flags.run || !session) return selectRunId(ctx, flags);
  const mine = selectScopedRunId(ctx, { session, cwd: ctx.cwd }).ranked;
  if (mine.length) return (mine.find((r) => r.status === 'PARKED') || mine[0]).id;
  const unowned = selectScopedRunId(ctx, { session: null, cwd: ctx.cwd }).ranked;
  if (unowned.length) return (unowned.find((r) => r.status === 'PARKED') || unowned[0]).id;
  return selectRunId(ctx, flags);
}

// resume works from a fresh process using state alone. It clears a ceiling block
// (after a handoff exists) or un-parks a parked run, re-queues RUNNING slices
// without counting an attempt, and re-reads every VERIFIED row by hash.
//
// Ownership (CP-03 S1-H2, CONTRACT 3.1 / S1-00): the session that resumes owns the run from then on.
// A run whose recorded session is another, non-null id is re-bound only with an explicit
// `--run <id> --take-over` (the takeover is kept in owner.history and logged as `owner_taken_over`);
// without it resume refuses with OWNED_BY_OTHER_SESSION and names the owner. Nothing on disk tells a
// session that ended (/clear) from one that is still running, so the caller must say so. A run with no
// session, a legacy run, or a terminal one re-binds without --take-over: no live session loses a gate.
function cmdResume(ctx, args) {
  const f = args.flags;
  const session = resolveSessionId(ctx, f);
  const takeOver = !!f['take-over'];
  if (takeOver && typeof f.run !== 'string') throw fail('USAGE', 1, { message: 'resume --take-over needs --run <id>: a takeover names the run it takes' });
  const runId = pickRun(ctx, f, session);
  const state = loadState(ctx, runId);
  const force = !!f.force;
  const ceilingHeld = state.ceiling === 'BLOCKED';
  const was = state.owner && typeof state.owner === 'object' ? state.owner : null;
  const foreign = !!(session && was && was.session_id && was.session_id !== session);
  if (foreign && !takeOver && !TERMINAL.includes(state.status)) {
    throw fail('OWNED_BY_OTHER_SESSION', 1, {
      run_id: runId, status: state.status, owner_session: was.session_id, session,
      message: 'run ' + runId + ' is owned by session ' + was.session_id + '. If that session has ended (after /clear), take the run over with: resume --run ' + runId + ' --take-over',
    });
  }
  const rebind = () => {
    // a legacy run (no owner object) keeps adopting its 1.0.x rows after it is bound to a session, or it would
    // re-seed its pipeline and start again at intake (CP-03 R3-L7)
    const prev = was || { session_id: null, cwd: ctx.cwd, adopted_legacy: true };
    if (!session || prev.session_id === session) return null;
    const reason = foreign ? 'take_over' : 'resume';
    state.owner = { ...prev, session_id: session, history: [...(Array.isArray(prev.history) ? prev.history : []), { session_id: prev.session_id || null, until: ctx.now(), reason }] };
    return { from: prev.session_id || null, to: session, taken_over: foreign };
  };
  const logRebind = (moved) => appendEvent(ctx, runId, {
    event: moved.taken_over ? 'owner_taken_over' : 'owner_rebound', stage: state.stage, host: state.host,
    verdict: moved.taken_over ? 'TAKEN_OVER' : 'REBOUND', detail: moved,
  });
  if (state.status !== 'PARKED' && !ceilingHeld) {
    const moved = rebind();
    if (!moved) throw fail('NOT_PARKED', 1, { run_id: runId, status: state.status });
    writeState(ctx, state);
    logRebind(moved);
    const regErr = registerSessionRun(ctx, session, runId);
    return { outcome: moved.taken_over ? 'TAKEN_OVER' : 'REBOUND', exit: 0, run_id: runId, status: state.status, owner: state.owner, previous_owner: moved.from, ...(regErr ? { session_registry_error: regErr } : {}) };
  }

  if (state.status === 'PARKED') {
    const park = readJsonIfExists(parkPath(ctx, runId));
    if (park && park.reset_at && !force && Date.parse(park.reset_at) > Date.parse(ctx.now())) {
      throw fail('STILL_PARKED', 3, { run_id: runId, reset_at: park.reset_at, message: 'before reset_at ' + park.reset_at + '; use --force to resume anyway' });
    }
  } else if (!handoffWritten(state) && !force) {
    throw fail('CEILING_BLOCKED', 3, { run_id: runId, reason: 'no_handoff', message: 'the ceiling block clears only after a handoff exists' });
  }

  const requeued = [];
  for (const s of state.slices) {
    if (s.status === 'RUNNING') { s.status = 'READY'; requeued.push(s.id); }
  }
  const changed = verifyEvidence(ctx, runId, state);
  const reopened = [];
  for (const c of changed) {
    const s = state.slices.find((x) => x.id === c.row);
    if (s && s.status === 'DONE') { s.status = 'READY'; reopened.push(s.id); }
  }
  const from = state.status;
  if (state.status === 'PARKED') state.status = 'BUILDING';
  if (ceilingHeld) state.ceiling = 'OK';
  state.park = null;
  const rebound = rebind();
  writeState(ctx, state);
  if (rebound) logRebind(rebound);
  // the resuming session owns the run now (or still does): record its home for the stop gate (R3-S1-H7)
  const owner = state.owner && typeof state.owner === 'object' ? state.owner.session_id : null;
  const regErr = owner ? registerSessionRun(ctx, owner, runId) : null;
  const wake = consumeWake(ctx, runId);
  appendEvent(ctx, runId, { event: 'run_resumed', stage: state.stage, host: state.host, verdict: 'RESUMED', detail: { from, requeued, reopened, warnings: changed.length, forced: force, ceiling_cleared: ceilingHeld } });
  return {
    outcome: 'RESUMED', exit: 0, run_id: runId, status: state.status, requeued, reopened, warnings: changed.length,
    changed: changed.map((c) => c.row), wake: wake ? wake.status : null, ceiling: state.ceiling || null, owner: state.owner || null,
    previous_owner: rebound ? rebound.from : undefined, taken_over: rebound ? rebound.taken_over : undefined,
    ...(regErr ? { session_registry_error: regErr } : {}),
  };
}

// ---- router.mjs ----
// Deterministic-first routing (D9): an ordered rule table. A request that
// matches no rule, or ties between presets at the best priority, goes to the
// single logged model fallback (ROUTE_MODEL) which `next` requests once.
const PRESET_NAMES = ['feature', 'investigate-fix', 'drain', 'review-loop', 'reconcile'];

function routeWords(list) {
  return new RegExp('(?<![\\p{L}\\p{N}_])(?:' + list.join('|') + ')(?![\\p{L}\\p{N}_])', 'iu');
}

const ROUTE_RULES = [
  { id: 'R-DRAIN', preset: 'drain', priority: 1, re: routeWords(['drain', 'backlog', 'burn ?down', 'work through the (?:cards|tickets|issues)']) },
  { id: 'R-RECONCILE', preset: 'reconcile', priority: 1, re: routeWords(['reconcile', 'stray branches', 'worktrees?', 'clean ?up (?:the )?branches', 'branch(?:es)? inventory']) },
  { id: 'R-REVIEW', preset: 'review-loop', priority: 2, re: routeWords(['review', 'roteiro', 'audit', 'walk ?through', 'attended gate']) },
  {
    id: 'R-BUG',
    preset: 'investigate-fix',
    priority: 3,
    re: routeWords([
      'bugs?', 'fix(?:es|ed)?', 'broken', 'crash(?:es|ed|ing)?', 'fail(?:s|ed|ing|ure)?', 'regress(?:ion)?', 'exception', 'stack ?trace',
      'not working', "doesn'?t work", 'does not work', "can'?t", 'cannot', 'incomplete', 'wrong',
      'n[aã]o (?:recebe|funciona|abre|carrega|envia|salva|chega|aparece|responde)', 'erro', 'falha', 'quebrad[oa]', 'travou', 'incompleta?s?',
    ]),
  },
  { id: 'R-FEATURE', preset: 'feature', priority: 3, re: routeWords(['ship', 'build', 'add', 'implement', 'create', 'features?', 'w\\d+(?:\\s*(?:-|to|a)\\s*w?\\d+)?', 'waves?', 'epics?', 'prds?', 'release', 'launch', 'integrate', 'support']) },
];

// First integer in the request: the size hint for drain-shaped work.
function routeSizeHint(text) {
  const m = /(?<![\p{L}\p{N}_.])(\d{1,6})(?![\p{L}\p{N}_.])/u.exec(text);
  return m ? Number(m[1]) : null;
}

function route(text) {
  const request = String(text || '');
  const hits = ROUTE_RULES.filter((r) => r.re.test(request));
  if (!hits.length) return { preset: null, rule: null, model_call: false, ambiguous: true, reason: 'no_rule_matched' };
  const best = Math.min(...hits.map((h) => h.priority));
  const top = hits.filter((h) => h.priority === best);
  const presets = Array.from(new Set(top.map((h) => h.preset)));
  if (presets.length > 1) return { preset: null, rule: null, model_call: false, ambiguous: true, reason: 'tie:' + presets.join(',') };
  const out = { preset: top[0].preset, rule: top[0].id, model_call: false, ambiguous: false, size: null };
  if (out.preset === 'drain') out.size = routeSizeHint(request);
  return out;
}

// ---- run-card.mjs ----
// one-home CONTRACT 8: when a run starts, the spine writes a stub Session Card into the session-history ledger
// (<ledgerDir>/<alias>/<YYYY-MM-DD>--<name>.md, an OKF concept with status: draft). conclude-it closes it (status
// stable + x-conclude-it-outcome). The alias is DO_IT_ALIAS, else "do-it". An existing card is never overwritten,
// and DO_IT_LEDGER_CARD=0 turns the stub off. Writing it never fails `start`.

const RUN_CARD_DEFAULT_ALIAS = 'do-it';

function runCardSlug(text, max) {
  const s = String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  let cut = s.slice(0, max);
  if (s.length > max && cut.includes('-')) cut = cut.slice(0, cut.lastIndexOf('-'));
  return cut.replace(/-+$/, '') || 'run';
}

function runCardLocalDate(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function runCardQ(v) {
  return JSON.stringify(String(v));
}

function runCardText(f) {
  const lines = [
    '---',
    'type: Session Card',
    'title: ' + runCardQ(f.title),
    'description: ' + runCardQ(f.description),
    'tags: [' + f.tags.map(runCardQ).join(', ') + ']',
    'generated: { by: ' + runCardQ('do-it/' + DO_IT_VERSION) + ', at: ' + runCardQ(f.at) + ' }',
    'status: draft',
    'session: ' + runCardQ(f.name),
    'alias: ' + runCardQ(f.alias),
  ];
  if (f.sessionId) lines.push('session_id: ' + runCardQ(f.sessionId));
  lines.push(
    'project: ' + runCardQ(f.project),
    'cwd: ' + runCardQ(f.cwd),
    'date: ' + runCardQ(f.date),
    'x-conclude-it-outcome: open',
    'x-do-it-run: ' + runCardQ(f.runId),
    '---',
    '# ' + f.title,
    '',
    'Stub card: do-it wrote it when run `' + f.runId + '` started. conclude-it closes it when the session ends.',
    '',
    '- Request: ' + f.request.replace(/\s+/g, ' '),
    '- Preset: ' + (f.preset || 'not routed yet'),
    '',
  );
  return lines.join('\n');
}

// Returns { card } when written, { card, existed: true } when a card was already there, { skipped } when off,
// or { error } (never throws).
function runCardWrite(ctx, state, sessionId) {
  try {
    if (ctx.env.DO_IT_LEDGER_CARD === '0') return { skipped: 'DO_IT_LEDGER_CARD=0' };
    const alias = runCardSlug(ctx.env.DO_IT_ALIAS || RUN_CARD_DEFAULT_ALIAS, 60);
    const date = runCardLocalDate(state.created_at || ctx.now());
    const suffix = state.run_id.split('-').pop();
    const request = redactText(String(state.request || ''));
    const name = runCardSlug(request, 48) + '-' + suffix;
    const oneLine = request.replace(/\s+/g, ' ').trim();
    const ledger = ledgerDir({ cwd: ctx.cwd, env: ctx.env });
    const card = path.join(ledger, alias, date + '--' + name + '.md');
    const text = runCardText({
      title: 'do-it run: ' + (oneLine.length > 80 ? oneLine.slice(0, 77) + '...' : oneLine),
      description: 'Open do-it run ' + state.run_id + (state.preset ? ' (' + state.preset + ')' : '') + '; conclude-it closes this card.',
      tags: ['do-it', ...(state.preset ? [state.preset] : [])],
      at: ctx.now(),
      name,
      alias,
      sessionId,
      project: path.basename(path.resolve(ledger, '..', '..')),
      cwd: ctx.cwd,
      date,
      runId: state.run_id,
      request,
      preset: state.preset,
    });
    // the card is tracked in git: secret values (from .secrets/ and declared names) never reach it
    const created = writeFileOnce(card, Buffer.from(redactText(text), 'utf8'));
    return created ? { card } : { card, existed: true };
  } catch (e) {
    return { error: String(e && e.message ? e.message : e) };
  }
}

// ---- schema.mjs ----
// JSON Schema subset: type, enum, const, required, properties, items,
// additionalProperties, pattern, minLength, minimum, maximum, minItems, oneOf.
function schemaTypeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (Number.isInteger(v)) return 'integer';
  return typeof v;
}

function schemaTypeMatches(want, v) {
  const t = schemaTypeOf(v);
  if (want === t) return true;
  if (want === 'number' && t === 'integer') return true;
  return false;
}

function schemaDeepEqual(a, b) {
  return canonicalJson(a) === canonicalJson(b);
}

function validateSchema(schema, data, pointer) {
  const errors = [];
  schemaWalk(schema, data, pointer || '', errors);
  return errors;
}

function schemaWalk(schema, data, ptr, errors) {
  if (!schema || schema === true) return;
  if (schema.oneOf) {
    let passing = 0;
    for (const sub of schema.oneOf) {
      const e = [];
      schemaWalk(sub, data, ptr, e);
      if (e.length === 0) passing++;
    }
    if (passing !== 1) errors.push({ pointer: ptr, message: 'must match exactly one of oneOf (matched ' + passing + ')' });
    return;
  }
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => schemaTypeMatches(t, data))) {
      errors.push({ pointer: ptr, message: 'expected type ' + types.join('|') + ' but got ' + schemaTypeOf(data) });
      return;
    }
  }
  if (schema.const !== undefined && !schemaDeepEqual(schema.const, data)) {
    errors.push({ pointer: ptr, message: 'must equal ' + JSON.stringify(schema.const) });
  }
  if (schema.enum !== undefined && !schema.enum.some((v) => schemaDeepEqual(v, data))) {
    errors.push({ pointer: ptr, message: 'must be one of ' + schema.enum.map((v) => JSON.stringify(v)).join(', ') });
  }
  if (typeof data === 'string') {
    if (schema.minLength !== undefined && data.length < schema.minLength) {
      errors.push({ pointer: ptr, message: 'must be at least ' + schema.minLength + ' characters' });
    }
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(data)) {
      errors.push({ pointer: ptr, message: 'must match pattern ' + schema.pattern });
    }
  }
  if (typeof data === 'number') {
    if (schema.minimum !== undefined && data < schema.minimum) errors.push({ pointer: ptr, message: 'must be at least ' + schema.minimum });
    if (schema.maximum !== undefined && data > schema.maximum) errors.push({ pointer: ptr, message: 'must be at most ' + schema.maximum });
  }
  if (Array.isArray(data)) {
    if (schema.minItems !== undefined && data.length < schema.minItems) {
      errors.push({ pointer: ptr, message: 'must have at least ' + schema.minItems + ' items' });
    }
    if (schema.items) data.forEach((item, i) => schemaWalk(schema.items, item, ptr + '/' + i, errors));
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const props = schema.properties || {};
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(data, key)) {
        errors.push({ pointer: ptr + '/' + schemaEscape(key), message: 'is required' });
      }
    }
    for (const key of Object.keys(data)) {
      const child = ptr + '/' + schemaEscape(key);
      if (props[key] !== undefined) schemaWalk(props[key], data[key], child, errors);
      else if (schema.additionalProperties === false) errors.push({ pointer: child, message: 'is not an allowed property' });
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        schemaWalk(schema.additionalProperties, data[key], child, errors);
      }
    }
  }
}

function schemaEscape(key) {
  return String(key).replace(/~/g, '~0').replace(/\//g, '~1');
}

// The built file embeds every schema (EMBEDDED_SCHEMAS); in source mode they are
// read from core/schemas.
function loadSchemaFile(name) {
  if (typeof EMBEDDED_SCHEMAS !== 'undefined' && EMBEDDED_SCHEMAS[name]) return EMBEDDED_SCHEMAS[name];
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file = path.join(here, '..', '..', 'schemas', name);
  if (!fs.existsSync(file)) throw fail('SCHEMA_NOT_FOUND', 1, { schema: name });
  return JSON.parse(readText(file));
}

// ---- secrets.mjs ----
const SECRET_DRIVERS = {
  file: secretsFileResolve,
  env: secretsEnvResolve,
  'aws-secrets-manager': secretsAwsResolve,
  '1password': secretsOnepasswordResolve,
};

// Resolve every named credential through the provider driver. The value goes
// into the redaction set and no further: results carry name, ok and length only.
function resolveCredentials(ctx, _runId, names, secrets) {
  const provider = secrets && secrets.provider ? secrets.provider : 'file';
  const driver = SECRET_DRIVERS[provider];
  return names.map((name) => {
    if (!driver) return { name, ok: false, length: 0, detail: 'unknown_provider' };
    const r = driver(name, secrets.ref, ctx);
    if (r.ok) redactAdd(name, r.value);
    return { name, ok: r.ok, length: r.ok ? r.length : 0, detail: r.ok ? null : r.detail };
  });
}

// doctor --secrets [--name A,B]: names from the flag, READINESS and .env.example.
// Prints names, status and lengths only.
function doctorSecrets(ctx, args) {
  const settings = loadSettings(ctx, args.sets);
  const flagNames = typeof args.flags.name === 'string' ? args.flags.name.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const names = Array.from(new Set([...flagNames, ...redactDeclaredNames(ctx)])).sort();
  const provider = settings.values.secrets.provider;
  if (!SECRET_DRIVERS[provider]) throw fail('CREDENTIAL_PROVIDER_UNKNOWN', 1, { provider, providers: Object.keys(SECRET_DRIVERS) });
  const results = resolveCredentials(ctx, null, names, settings.values.secrets);
  const secrets = results.map((r) => ({ name: r.name, status: r.ok ? 'ok' : 'missing', length: r.length, ...(r.ok ? {} : { detail: r.detail }) }));
  const missing = secrets.filter((s) => s.status !== 'ok');
  let runId = null;
  try { runId = selectRunId(ctx, {}); } catch { /* no run yet */ }
  if (runId) {
    try {
      appendEvent(ctx, runId, { event: 'secrets_checked', verdict: missing.length ? 'CREDENTIAL_MISSING' : 'SECRETS_OK', detail: { provider, names, missing: missing.map((m) => m.name) } });
    } catch { /* the check result matters more than the trace */ }
  }
  const out = { provider, ref: settings.values.secrets.ref, secrets };
  if (missing.length) return { outcome: 'CREDENTIAL_MISSING', exit: 3, ...out, missing: missing.map((m) => m.name) };
  return { outcome: 'SECRETS_OK', exit: 0, ...out };
}

// Names redacted during this command go to the run's events, names only.
function redactFlushEvents(ctx, result) {
  if (!REDACT_HITS.size) return;
  const names = Array.from(REDACT_HITS).sort();
  REDACT_HITS.clear();
  try {
    const runId = result && typeof result.run_id === 'string' ? result.run_id : null;
    if (!runId) return;
    for (const name of names) appendEvent(ctx, runId, { event: 'secret_redacted', verdict: 'REDACTED', detail: { name } });
  } catch { /* redaction must never fail a command */ }
}

// ---- session.mjs ----
// Which session is calling? Core names no host (R3): the host layer says which environment
// variables carry its session id by exporting DO_IT_SESSION_ENV (comma-separated names).
// Precedence (CONTRACT 2.1, unchanged): --session, then DO_IT_SESSION_ID, then the first named host
// variable that is set. An explicit id therefore outranks the host's live id, so a stale
// DO_IT_SESSION_ID export would bind the run to a session no hook ever reports; `start` says so in
// `session_conflict` (CP-03 S1-L1). A blank or whitespace-only value counts as absent and is never
// recorded (CP-03 S1-L2).
function cleanSessionId(v) {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function resolveSession(ctx, flags) {
  const env = ctx.env || {};
  let host = null;
  for (const name of String(env.DO_IT_SESSION_ENV || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    host = cleanSessionId(env[name]);
    if (host) break;
  }
  const id = cleanSessionId(flags && flags.session) || cleanSessionId(env.DO_IT_SESSION_ID) || host;
  return { id, host, conflict: id && host && id !== host ? { recorded: id, host } : null };
}

function resolveSessionId(ctx, flags) {
  return resolveSession(ctx, flags).id;
}

// ---- sessions.mjs ----
// Session registry (CP-03 R3-S1-H7). A session can start a run in one repo and stop while its cwd is in
// another repo, or in a folder that is no repo at all. The stop gate keys on the session owning the run
// (CONTRACT 3.1 row 1), not on the cwd, so `start`, `resume` and a take-over record where each run lives:
//   <user do-it home>/sessions/h-<sha256(session id), 32 hex>/<run id>.json  ->  { session_id, run_id, home, root }
// One file per run (CP-03 R4-S1-M8): a write never rewrites another run's entry, so starts that run at the
// same time cannot lose each other, and pruning deletes only the stale run's own file. Each file is written
// atomically (temp file, then rename). The 1.1 pre-release layout, one `<session id>.json` holding
// { session_id, runs: [...] }, is still read, and is migrated to per-run files on the next write or read.
// The user do-it home is DO_IT_USER_HOME when set (tests), else <HOME>/.do-it. `gate stop --session` looks in
// every home on that list as well as the cwd's. An entry whose home or run is gone, whose run is over
// (DONE, ESCALATED) or now belongs to another session is pruned when the list is read; an entry whose own
// session_id is not the reader's exact id is never read or pruned (R5-S1-M12).
const OVER = ['DONE', 'ESCALATED'];

function userDoItHome(ctx) {
  const env = ctx.env || {};
  return env.DO_IT_USER_HOME ? path.resolve(ctx.cwd, env.DO_IT_USER_HOME) : path.join(ctx.userHome, '.do-it');
}

// An id becomes a file name as is when it is a plain name, else by digest (never a path). Used for run ids,
// and for the session folders of the round-4 layout (read and migrated only).
function safeName(id) {
  return /^[A-Za-z0-9._-]{1,128}$/.test(id) && !/^\.+$/.test(id) ? id : 'h-' + sha256Bytes(id).slice(0, 32);
}

// CP-03 R5-S1-M12: a session folder is always named by the digest of the exact session id (lowercase hex), so
// two ids that differ only in letter case never share a folder on a case-insensitive disk. Each entry keeps a
// readable copy of the id (session_id), and only entries whose copy equals the reader's id exactly are used.
function sessionFolderName(sessionId) {
  return 'h-' + sha256Bytes(sessionId).slice(0, 32);
}

// The folder holding one file per run of `sessionId`.
function sessionDir(ctx, sessionId) {
  return path.join(userDoItHome(ctx), 'sessions', sessionFolderName(sessionId));
}

// The round-4 folder (plain ids kept their own name): read and migrated, never written.
function oldSessionDir(ctx, sessionId) {
  return path.join(userDoItHome(ctx), 'sessions', safeName(sessionId));
}

// The pre-release single-file layout (read and migrated, never written).
function legacySessionFile(ctx, sessionId) {
  return oldSessionDir(ctx, sessionId) + '.json';
}

function runFile(ctx, sessionId, runId) {
  return path.join(sessionDir(ctx, sessionId), safeName(runId) + '.json');
}

const isEntry = (e) => e && typeof e.run_id === 'string' && typeof e.home === 'string';

// CP-03 R5-S1-M10: registry files are read with lstat first: only a regular file (never a symlink, FIFO or
// device), at most 64 KiB. Anything else is reported, never followed or read.
const readRegistryJson = (file) => readJsonRegular(file, REGISTRY_READ_CAP, { noFollow: true });

function readLegacy(file, sessionId) {
  const doc = readRegistryJson(file);
  // the file of a case twin (same folder name on a case-insensitive disk) is not this session's
  if (!doc || doc.session_id !== sessionId) return [];
  return Array.isArray(doc.runs) ? doc.runs.filter(isEntry) : [];
}

// Moves a legacy single file into per-run files: every entry is written first (an existing per-run file
// wins), then the old file is removed, so a crash in between loses nothing.
function migrateLegacy(ctx, sessionId, skip) {
  const file = legacySessionFile(ctx, sessionId);
  if (!fs.existsSync(file)) return;
  for (const e of readLegacy(file, sessionId)) {
    if (skip && skip.has(e.run_id + '\0' + e.home)) continue;
    const f = runFile(ctx, sessionId, e.run_id);
    if (!fs.existsSync(f)) atomicWriteJson(f, { session_id: sessionId, run_id: e.run_id, home: e.home, root: typeof e.root === 'string' ? e.root : path.dirname(e.home) }, { cap: REGISTRY_READ_CAP });
  }
  const doc = readRegistryJson(file);
  if (doc && doc.session_id === sessionId) fs.rmSync(file, { force: true });
}

// Moves this session's entries out of the round-4 folder (named by the plain id) into the digest folder. Only
// entries whose session_id equals this id exactly move; a case twin's entries stay where they are.
function migrateOldDir(ctx, sessionId, skip) {
  const old = oldSessionDir(ctx, sessionId);
  if (old === sessionDir(ctx, sessionId)) return;
  let names;
  try {
    if (!fs.lstatSync(old).isDirectory()) return;
    names = fs.readdirSync(old);
  } catch { return; }
  for (const n of names) {
    if (n.startsWith('.') || !n.endsWith('.json')) continue;
    const from = path.join(old, n);
    let doc;
    try { doc = readRegistryJson(from); } catch { continue; }
    if (!isEntry(doc) || doc.session_id !== sessionId) continue;
    if (!(skip && skip.has(doc.run_id + '\0' + doc.home))) {
      const to = runFile(ctx, sessionId, doc.run_id);
      if (!fs.existsSync(to)) atomicWriteJson(to, { session_id: sessionId, run_id: doc.run_id, home: doc.home, root: typeof doc.root === 'string' ? doc.root : path.dirname(doc.home) }, { cap: REGISTRY_READ_CAP });
    }
    fs.rmSync(from, { force: true });
  }
  try { fs.rmdirSync(old); } catch { /* not empty: a case twin's entries are still there */ }
}

// Every entry of the session: { entries: [{ run_id, home, root, file }], errors: [{ file, error }] }.
// CP-03 R4-S1-M7: a registry file that cannot be read or parsed is reported, never thrown, so one bad file
// cannot take the gate down for the session's other runs (or for the cwd's own run).
function readEntries(ctx, sessionId) {
  const out = [];
  const errors = [];
  // the error names the file and the cause, never the file's content (R5-L5)
  const note = (file, e) => errors.push({ file, error: String(e && e.code ? e.code + ': ' + e.message : (e && e.message) || e) });
  const legacy = legacySessionFile(ctx, sessionId);
  try { for (const e of readLegacy(legacy, sessionId)) out.push({ ...e, file: null, legacy: 'file' }); } catch (e) { note(legacy, e); }
  const readDir = (dir, kind) => {
    let names = [];
    try {
      const st = fs.lstatSync(dir);
      if (!st.isDirectory()) note(dir, Object.assign(new Error('not a directory' + (st.isSymbolicLink() ? ' (symlink, not followed)' : '')), { code: 'ENOTDIR' }));
      else names = fs.readdirSync(dir);
    } catch (e) { if (e.code !== 'ENOENT') note(dir, e); }
    for (const n of names.sort()) {
      if (n.startsWith('.') || !n.endsWith('.json')) continue; // temp files of a write in flight
      const file = path.join(dir, n);
      try {
        const doc = readRegistryJson(file);
        if (!isEntry(doc)) { if (doc !== null) note(file, new Error('not a registry entry')); continue; }
        // R5-S1-M12: an entry is this session's only when its own copy of the id is this exact id
        if (doc.session_id !== sessionId) continue;
        out.push({ run_id: doc.run_id, home: doc.home, root: doc.root, file, ...(kind ? { legacy: kind } : {}) });
      } catch (e) { note(file, e); }
    }
  };
  readDir(sessionDir(ctx, sessionId), null);
  if (oldSessionDir(ctx, sessionId) !== sessionDir(ctx, sessionId)) readDir(oldSessionDir(ctx, sessionId), 'dir');
  return { entries: out, errors };
}

// Records that `runId`, in ctx's home, is owned by `sessionId`. Returns null, or the error text when the
// registry could not be written (the caller reports it: the run then gates only from its own repo).
function registerSessionRun(ctx, sessionId, runId) {
  if (!sessionId) return null;
  try {
    atomicWriteJson(runFile(ctx, sessionId, runId), { session_id: sessionId, run_id: runId, home: realpathSafe(ctx.home), root: realpathSafe(ctx.root) }, { cap: REGISTRY_READ_CAP });
    try { migrateLegacy(ctx, sessionId); } catch { /* the legacy file is still read */ }
    try { migrateOldDir(ctx, sessionId); } catch { /* the old folder is still read */ }
    return null;
  } catch (e) {
    return String(e && e.message ? e.message : e);
  }
}

function liveEntry(e, sessionId) {
  // a forged run id never walks out of the home's runs folder
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(e.run_id) || /^\.+$/.test(e.run_id)) return false;
  const file = path.join(e.home, 'runs', e.run_id, 'state.json');
  try {
    const st = readJsonRegular(file, STATE_READ_CAP);
    if (!st || OVER.includes(st.status)) return false;
    const o = st.owner;
    return !!(o && typeof o === 'object' && o.session_id === sessionId);
  } catch (err) {
    // a FIFO, device or oversized file is no run state (R5-S1-M10): never read it, drop the entry
    if (err && (err.code === 'ENOTREG' || err.code === 'EFBIG')) return false;
    // a run that is there but unreadable stays listed: the gate reports it, it does not forget it
    return fs.existsSync(file);
  }
}

// Every home that holds a live run of `sessionId`, pruning stale entries.
// Returns { homes: [{ home, root }], errors: [{ file, error }] }; it never throws (R4-S1-M7).
function sessionHomes(ctx, sessionId) {
  if (!sessionId) return { homes: [], errors: [] };
  let all;
  let errors;
  try {
    ({ entries: all, errors } = readEntries(ctx, sessionId));
  } catch (e) {
    return { homes: [], errors: [{ file: sessionDir(ctx, sessionId), error: String(e && e.message ? e.message : e) }] };
  }
  if (!all.length) return { homes: [], errors };
  const keep = all.filter((e) => liveEntry(e, sessionId));
  const stale = all.filter((e) => !keep.includes(e));
  // pruning is best effort and touches only the stale run's own file; the live entries are still used
  for (const e of stale) if (e.file && !e.legacy) { try { fs.rmSync(e.file, { force: true }); } catch { /* best effort */ } }
  // older layouts move to the digest folder; a stale entry is simply not carried over
  const skip = new Set(stale.filter((e) => e.legacy).map((e) => e.run_id + '\0' + e.home));
  if (all.some((e) => e.legacy === 'file')) { try { migrateLegacy(ctx, sessionId, skip); } catch { /* still read next time */ } }
  if (all.some((e) => e.legacy === 'dir')) { try { migrateOldDir(ctx, sessionId, skip); } catch { /* still read next time */ } }
  // each home also names the session's run ids in it (CP-03 R9-L-b: the gate's fallback when the home's runs
  // folder exists but cannot be listed)
  const byHome = new Map();
  const homes = [];
  for (const e of keep) {
    const home = realpathSafe(e.home);
    if (byHome.has(home)) { if (!byHome.get(home).runs.includes(e.run_id)) byHome.get(home).runs.push(e.run_id); continue; }
    const h = { home, root: typeof e.root === 'string' ? e.root : path.dirname(home), runs: [e.run_id] };
    byHome.set(home, h);
    homes.push(h);
  }
  return { homes, errors };
}

// ---- settings.mjs ----
const SETTINGS_DEFAULTS = {
  version: 1,
  interaction: { owner_pack: 'auto', fallback: ['native', 'html', 'markdown'] },
  host: { driver: 'auto', alias: null },
  isolation: { driver: 'worktree' },
  state: { backend: 'local' },
  secrets: { provider: 'file', ref: '.secrets/' },
  handoff: { mode: 'auto', max_per_run: 5 },
  review: { max_rounds: 3, cost_cap_tokens: 600000 },
  tiers: { T1: '', T2: '', T3: '' },
  ceilings: { warn_tokens: 150000, warn_pct: 40, block_tokens: 250000, block_pct: 60 },
  stop_gate: { patience: 3 },
  observability: { provider: 'none' },
  gates: {
    on_push: null,
    on_train_complete: null,
    nightly: null,
    peak_mb: null,
    reuse: { core: [], always_run: [], never_reuse: [], env: [], env_files: [] },
    inert: [],
    queue: { budget_pct: null, timeout_s: null, swap_used_max_mb: null },
  },
};

const GATES_STAGES = ['on_push', 'on_train_complete', 'nightly'];
const GATES_QUEUE_DEFAULTS = { budget_pct: 60, timeout_s: 14400 };

// One stage of the gates block: { stage, declared, command, line }. A null leaf is never a silent pass:
// `line` is the visible skip line (G-13). A declared stage has line null.
function gatesStage(values, stage) {
  const g = values && values.gates;
  const cmd = g && typeof g[stage] === 'string' && g[stage].length ? g[stage] : null;
  return { stage, declared: cmd !== null, command: cmd, line: cmd === null ? '[skip] ' + stage + ': no gate declared' : null };
}

// Host-owned settings: `state.<backend>` is one object keyed by the backend name. Core does not know its
// shape; the host that provides the backend declares it in the `state_store.settings_schema` entry of
// hosts/<name>/adapter.manifest.json. Returns { schema } | { absent: true } (no hosts folder reachable at all:
// a lone copy of the bundle, accepted unchecked) | { error } (host or schema missing).
function settingsHostsDirs(ctx) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // Source tree (../../hosts), a bundle one level deeper, and the installed plugin, which ships the host
  // manifests and settings schemas next to its scripts folder (../hosts). An explicit override is tried first.
  const cands = [ctx.env.DO_IT_HOSTS_DIR, path.join(here, '..', '..', 'hosts'), path.join(here, '..', '..', '..', 'hosts'), path.join(here, '..', 'hosts')];
  return cands
    .filter(Boolean).map((d) => path.resolve(d)).filter((d) => fs.existsSync(d) && fs.statSync(d).isDirectory());
}

function settingsHostSchema(ctx, name) {
  const dirs = settingsHostsDirs(ctx);
  if (!dirs.length) return { absent: true };
  const dir = dirs.find((d) => fs.existsSync(path.join(d, name, 'adapter.manifest.json')));
  if (!dir) return { error: 'no host "' + name + '" is installed to validate state.' + name };
  let entry;
  try {
    entry = JSON.parse(readText(path.join(dir, name, 'adapter.manifest.json'))).state_store;
  } catch (e) {
    return { error: 'host "' + name + '" manifest is unreadable: ' + e.message };
  }
  if (!entry || !entry.settings_schema) return { error: 'host "' + name + '" declares no state_store.settings_schema for state.' + name };
  const file = path.join(dir, name, entry.settings_schema);
  try {
    return { schema: JSON.parse(readText(file)) };
  } catch (e) {
    return { error: 'host "' + name + '" settings schema is unreadable: ' + e.message };
  }
}

// Errors for the host-owned part of `state`, with pointers under /state/<name>.
function settingsHostErrors(ctx, data) {
  const state = data && data.state;
  if (!isPlainObject(state)) return [];
  const errors = [];
  const names = Object.keys(state).filter((k) => k !== 'backend' && isPlainObject(state[k]));
  // Any installed host may hold its object here, active backend or not (a dormant block is valid, as in 1.0.5).
  for (const name of names) {
    const h = settingsHostSchema(ctx, name);
    if (h.absent) continue;
    if (h.error) { errors.push({ pointer: '/state/' + schemaEscape(name), message: h.error }); continue; }
    for (const e of validateSchema(h.schema, state[name], '/state/' + schemaEscape(name))) errors.push(e);
  }
  return errors;
}

const SECRET_KEY_NAMES = /^(value|token|password|passwd|secret|api_?key|apikey|private_?key|access_?key)$/i;
const SECRET_SHAPES = [
  /^AKIA[0-9A-Z]{16}$/,
  /^ASIA[0-9A-Z]{16}$/,
  /^(sk|pk|rk)[-_][A-Za-z0-9_-]{16,}$/,
  /^gh[pousr]_[A-Za-z0-9]{20,}$/,
  /^xox[abprs]-[A-Za-z0-9-]{10,}$/,
  /^eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*$/,
  /^[A-Fa-f0-9]{40,}$/,
];

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function settingsLooksSecret(keyName, value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (SECRET_KEY_NAMES.test(keyName)) return true;
  if (SECRET_SHAPES.some((re) => re.test(value))) return true;
  // long unbroken mixed token (no path separators, dots or spaces)
  if (value.length >= 32 && /^[A-Za-z0-9+_=-]+$/.test(value) && /[0-9]/.test(value) && /[A-Za-z]/.test(value)) return true;
  return false;
}

// Returns key paths only; the value never leaves this function.
function settingsScanSecrets(obj, prefix, out) {
  if (!isPlainObject(obj)) return out;
  for (const key of Object.keys(obj)) {
    const keyPath = prefix ? prefix + '.' + key : key;
    const v = obj[key];
    if (isPlainObject(v)) settingsScanSecrets(v, keyPath, out);
    else if (Array.isArray(v)) v.forEach((item, i) => { if (settingsLooksSecret(key, item)) out.push(keyPath + '.' + i); });
    else if (settingsLooksSecret(key, v)) out.push(keyPath);
  }
  return out;
}

function flattenSettings(obj, prefix, out) {
  for (const key of Object.keys(obj)) {
    const keyPath = prefix ? prefix + '.' + key : key;
    const v = obj[key];
    if (isPlainObject(v)) flattenSettings(v, keyPath, out);
    else out[keyPath] = v;
  }
  return out;
}

function settingsClone(v) {
  return JSON.parse(JSON.stringify(v));
}

function settingsMerge(base, over) {
  for (const key of Object.keys(over)) {
    if (isPlainObject(over[key]) && isPlainObject(base[key])) settingsMerge(base[key], over[key]);
    else base[key] = settingsClone(over[key]);
  }
  return base;
}

function settingsSetPath(obj, keyPath, value) {
  const parts = keyPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlainObject(cur[parts[i]])) cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function settingsPaths(ctx) {
  return {
    global: path.join(ctx.userHome, '.do-it', 'settings.json'),
    workspace: path.join(ctx.home, 'settings.json'),
  };
}

function parseSetValue(raw, defaultValue) {
  try {
    return JSON.parse(raw);
  } catch {
    if (Array.isArray(defaultValue)) return raw === '' ? [] : raw.split(',').map((s) => s.trim());
    return raw;
  }
}

// Layers: defaults, global, workspace, run flag. Every leaf keeps its source.
function loadSettings(ctx, setFlags) {
  const schema = loadSchemaFile('settings.schema.json');
  const paths = settingsPaths(ctx);
  const layers = [];
  const parseErrors = [];
  const files = [];
  const seen = new Set();
  for (const name of ['global', 'workspace']) {
    const file = paths[name];
    const real = fs.existsSync(file) ? fs.realpathSync(file) : file;
    if (seen.has(real)) {
      files.push({ layer: name, path: file, exists: fs.existsSync(file), shadowed: true });
      continue;
    }
    seen.add(real);
    const exists = fs.existsSync(file);
    files.push({ layer: name, path: file, exists });
    if (!exists) continue;
    let parsed;
    try {
      parsed = JSON.parse(readRegularFile(file, REGISTRY_READ_CAP).toString('utf8'));
    } catch (e) {
      parseErrors.push({ file, pointer: '', message: 'JSON parse error: ' + e.message });
      continue;
    }
    layers.push({ name, file, data: parsed });
  }
  const secretHits = [];
  for (const layer of layers) {
    for (const keyPath of settingsScanSecrets(layer.data, '', [])) secretHits.push({ file: layer.file, key: keyPath });
  }
  if (secretHits.length) {
    throw fail('SETTINGS_SECRET_VALUE', 1, {
      errors: secretHits.map((h) => ({ file: h.file, key: h.key, pointer: '/' + h.key.split('.').join('/'), message: 'looks like a credential value; settings hold references only' })),
    });
  }
  const errors = parseErrors.slice();
  for (const layer of layers) {
    for (const e of validateSchema(schema, layer.data)) errors.push({ file: layer.file, pointer: e.pointer, message: e.message });
    for (const e of settingsHostErrors(ctx, layer.data)) errors.push({ file: layer.file, pointer: e.pointer, message: e.message });
  }
  if (errors.length) throw fail('SETTINGS_INVALID', 1, { errors });

  const defaultLeaves = flattenSettings(SETTINGS_DEFAULTS, '', {});
  const merged = settingsClone(SETTINGS_DEFAULTS);
  const sources = {};
  for (const k of Object.keys(defaultLeaves)) sources[k] = 'default';
  for (const layer of layers) {
    settingsMerge(merged, layer.data);
    for (const k of Object.keys(flattenSettings(layer.data, '', {}))) sources[k] = layer.name;
  }
  for (const pair of setFlags || []) {
    const eq = pair.indexOf('=');
    const key = eq === -1 ? pair : pair.slice(0, eq);
    const hostKey = /^state\.[^.]+\.[^.]+/.test(key) && key.split('.')[1] !== 'backend' && !settingsHostSchema(ctx, key.split('.')[1]).error;
    if (eq === -1 || !(Object.prototype.hasOwnProperty.call(defaultLeaves, key) || hostKey)) {
      throw fail('SETTINGS_UNKNOWN_KEY', 1, { key });
    }
    settingsSetPath(merged, key, parseSetValue(pair.slice(eq + 1), defaultLeaves[key]));
    sources[key] = 'run-flag';
  }
  if (setFlags && setFlags.length) {
    const flagErrors = validateSchema(schema, merged).concat(settingsHostErrors(ctx, merged)).map((e) => ({ file: 'run-flag', pointer: e.pointer, message: e.message }));
    if (flagErrors.length) throw fail('SETTINGS_INVALID', 1, { errors: flagErrors });
  }
  const leaves = flattenSettings(merged, '', {});
  const entries = Object.keys(leaves).sort().map((key) => ({ key, value: leaves[key], source: sources[key] || 'default' }));
  return { values: merged, entries, files };
}

// The one place the effective gate-queue values are computed (A8). `queue.*` is honoured from the global
// settings file only; a leaf whose merged source is the workspace or a run flag is listed in `ignored[]`.
function gatesQueueSettings(ctx, loaded) {
  let fromGlobal = {};
  try {
    const file = settingsPaths(ctx).global;
    if (fs.existsSync(file)) {
      const data = JSON.parse(readRegularFile(file, REGISTRY_READ_CAP).toString('utf8'));
      if (isPlainObject(data) && isPlainObject(data.gates) && isPlainObject(data.gates.queue)) fromGlobal = data.gates.queue;
    }
  } catch { /* an unreadable global file is reported by loadSettings; here it means defaults */ }
  const ignored = [];
  for (const e of (loaded && loaded.entries) || []) {
    if (e.key.startsWith('gates.queue.') && (e.source === 'workspace' || e.source === 'run-flag')) {
      ignored.push({ key: e.key.slice('gates.'.length), source: e.source });
    }
  }
  const pick = (k) => (Number.isInteger(fromGlobal[k]) ? fromGlobal[k] : null);
  return {
    budget_pct: pick('budget_pct') === null ? GATES_QUEUE_DEFAULTS.budget_pct : pick('budget_pct'),
    timeout_s: pick('timeout_s') === null ? GATES_QUEUE_DEFAULTS.timeout_s : pick('timeout_s'),
    swap_used_max_mb: pick('swap_used_max_mb'),
    ignored,
  };
}

// ---- state.mjs ----
// The only module that writes run state (G-1): state.json and its sidecar digest.
function runDir(ctx, runId) {
  return path.join(ctx.home, 'runs', runId);
}

function newRunId(ctx) {
  const stamp = ctx.now().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '-');
  return 'r-' + stamp + '-' + crypto.randomBytes(2).toString('hex');
}

function newState(ctx, runId, fields) {
  const now = ctx.now();
  return {
    schema: 'do-it-state/1',
    run_id: runId,
    preset: fields.preset === undefined ? null : fields.preset,
    request: fields.request,
    status: 'INTAKE',
    size: fields.size === undefined ? null : fields.size,
    host: fields.host === undefined ? null : fields.host,
    owner: fields.owner === undefined ? null : fields.owner,
    stage: 'intake',
    slices: [],
    gates: {},
    handoffs: 0,
    stop_refusals: 0,
    review: { round: 0, exit: null },
    created_at: now,
    updated_at: now,
  };
}

// The bytes writeState would write, after the same checks (schema, then the read cap measured as written,
// after redaction). Nothing touches disk. CP-03 R9-S1-M16: the stop gate test-serialises a park with it
// before it adds the park question to the owner pack.
function stateBytes(ctx, state) {
  const errors = validateSchema(loadSchemaFile('do-it-state.1.schema.json'), state);
  if (errors.length) throw fail('STATE_INVALID', 1, { errors });
  const bytes = jsonBytes(state);
  assertWithinCap(path.join(runDir(ctx, state.run_id), 'state.json'), bytes.length, STATE_READ_CAP);
  return bytes;
}

// Validate, then temp-fsync-rename state.json and its .state.sha256 sidecar.
function writeState(ctx, state) {
  state.updated_at = ctx.now();
  const bytes = stateBytes(ctx, state);
  const dir = runDir(ctx, state.run_id);
  const fault = ctx.env.DO_IT_FAULT === 'after_tmp';
  atomicWrite(path.join(dir, 'state.json'), bytes, { faultAfterTmp: fault, cap: STATE_READ_CAP });
  atomicWrite(path.join(dir, '.state.sha256'), sha256Bytes(bytes) + '\n');
  return state;
}

function tamperFail(ctx, runId, reason) {
  try {
    appendEvent(ctx, runId, { event: 'state_tamper_detected', stage: null, detail: { reason } });
  } catch {
    // the refusal must still be reported when the event log is unwritable
  }
  return fail('STATE_TAMPERED', 1, { run_id: runId, reason });
}

// Every command re-reads state and compares it with the sidecar. A mismatch is
// reported and never repaired.
function loadState(ctx, runId) {
  const dir = runDir(ctx, runId);
  let bytes;
  try {
    bytes = readRegularFile(path.join(dir, 'state.json'), STATE_READ_CAP);
  } catch (e) {
    if (e.code === 'ENOENT') throw fail('RUN_NOT_FOUND', 1, { run_id: runId });
    throw e;
  }
  let sidecar = null;
  try { sidecar = readRegularFile(path.join(dir, '.state.sha256'), REGISTRY_READ_CAP).toString('utf8').trim(); } catch { /* missing, or not a regular file */ }
  if (sidecar === null) throw tamperFail(ctx, runId, 'sidecar_missing');
  if (sidecar !== sha256Bytes(bytes)) throw tamperFail(ctx, runId, 'digest_mismatch');
  let state;
  try { state = JSON.parse(bytes.toString('utf8')); } catch { throw tamperFail(ctx, runId, 'unparseable'); }
  const errors = validateSchema(loadSchemaFile('do-it-state.1.schema.json'), state);
  if (errors.length) throw tamperFail(ctx, runId, 'schema_invalid');
  // a run folder holds only its own run: a copied runs/<id>z with the same run_id is not that run (CP-03 R2-L10)
  if (state.run_id !== runId) throw tamperFail(ctx, runId, 'run_id_mismatch');
  return state;
}

function listRunIds(ctx) {
  return listRunIdsChecked(ctx).ids;
}

// { ids, error }: error is set when the runs folder exists but cannot be listed (EACCES on a 0311 folder, ...).
function listRunIdsChecked(ctx) {
  const base = path.join(ctx.home, 'runs');
  let names = [];
  try { names = fs.readdirSync(base); } catch (e) {
    return { ids: [], error: e && e.code === 'ENOENT' ? null : String(e && e.code ? e.code : (e && e.message) || e) };
  }
  return { ids: names.filter((n) => fs.existsSync(path.join(base, n, 'state.json'))).sort(), error: null };
}

// Newest run by created_at (ties by id); --run picks one explicitly.
function selectRunId(ctx, flags) {
  if (flags && flags.run) {
    if (!fs.existsSync(path.join(runDir(ctx, flags.run), 'state.json'))) throw fail('RUN_NOT_FOUND', 1, { run_id: flags.run });
    return flags.run;
  }
  const ids = listRunIds(ctx);
  if (!ids.length) throw fail('NO_RUN', 1, { home: ctx.home });
  let best = null;
  for (const id of ids) {
    let created = '';
    try { created = JSON.parse(readText(path.join(runDir(ctx, id), 'state.json'))).created_at || ''; } catch { /* tampered: still selectable */ }
    if (!best || created > best.created || (created === best.created && id > best.id)) best = { id, created };
  }
  return best.id;
}

// Statuses that never gate a stop (CONTRACT 3.1): the run is waiting on a human, parked, or over.
// Every other status gates.
const NON_GATING_STATUSES = ['PARKED', 'NEEDS_HUMAN', 'BLOCKED', 'AWAIT_RATIFY', 'DONE', 'ESCALATED', 'FAILED'];

function cwdInside(ownerCwd, cwd) {
  const rel = path.relative(realpathSafe(ownerCwd), realpathSafe(cwd));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Which run does the hook's session own? Ownership is recorded once, at `start`, in
// owner.session_id. A hook that names a session matches on that id only. The cwd is a fallback
// only for a host that gave no session and a run that has none (a run whose session is null).
// A run with no owner object (state written before ownership existed) is never owned.
// Returns { run, owned, status, legacy, unreadable, ranked }: the newest owned run that still gates (else the
// newest owned run), the count of legacy runs, the ids whose state.json cannot be parsed, and every owned
// run ranked the same way ({ id, created, status }).
// CP-03 R9-L-b: when the runs folder exists but cannot be listed, the run ids the session registry names for
// this home (scope.knownIds) are looked up by path instead, and `unlistable` carries the error.
function selectScopedRunId(ctx, scope) {
  const owned = [];
  const unreadable = [];
  let legacy = 0;
  const listing = listRunIdsChecked(ctx);
  let ids = listing.ids;
  if (listing.error && Array.isArray(scope.knownIds)) {
    ids = scope.knownIds.filter((id) => /^[A-Za-z0-9._-]{1,128}$/.test(id) && !/^\.+$/.test(id) && fs.existsSync(path.join(runDir(ctx, id), 'state.json'))).sort();
  }
  for (const id of ids) {
    let st;
    try { st = JSON.parse(readRegularFile(path.join(runDir(ctx, id), 'state.json'), STATE_READ_CAP).toString('utf8')); } catch { unreadable.push(id); continue; }
    const o = st && st.owner;
    if (!o || typeof o !== 'object') { legacy += 1; continue; }
    let mine = false;
    if (scope.session) mine = !!o.session_id && o.session_id === scope.session;
    else if (!o.session_id && o.cwd && scope.cwd) mine = cwdInside(o.cwd, scope.cwd);
    if (mine) owned.push({ id, created: st.created_at || '', status: st.status });
  }
  owned.sort((a, b) => (a.created === b.created ? (a.id < b.id ? 1 : -1) : (a.created < b.created ? 1 : -1)));
  const gating = owned.filter((r) => !NON_GATING_STATUSES.includes(r.status));
  // ranked: every owned run, the gating ones first, each group newest first
  const ranked = [...gating, ...owned.filter((r) => NON_GATING_STATUSES.includes(r.status))];
  const pick = ranked[0] || null;
  return { run: pick ? pick.id : null, owned: !!pick, status: pick ? pick.status : null, legacy, unreadable, ranked, unlistable: listing.error };
}

// Runs whose state.json fails the same checks loadState makes, reported without side effects.
function unreadableRuns(ctx) {
  const bad = [];
  for (const id of listRunIds(ctx)) {
    const dir = runDir(ctx, id);
    try {
      const bytes = readRegularFile(path.join(dir, 'state.json'), STATE_READ_CAP);
      const sidecar = readText(path.join(dir, '.state.sha256'), REGISTRY_READ_CAP).trim();
      if (sidecar !== sha256Bytes(bytes)) throw new Error('digest');
      const st = JSON.parse(bytes.toString('utf8'));
      if (validateSchema(loadSchemaFile('do-it-state.1.schema.json'), st).length) throw new Error('schema');
      if (st.run_id !== id) throw new Error('run_id');
    } catch { bad.push(id); }
  }
  return bad;
}

// Every explicit take-over of the run (resume --run <id> --take-over), oldest first: { from, to, at }.
// owner.history records the session that was replaced and when; the next entry (or the current owner)
// is the session that took over. `status` shows the last one and `conclude` lists them (CP-03 R2-L1).
function takeOvers(state) {
  const o = state && state.owner && typeof state.owner === 'object' ? state.owner : null;
  const h = o && Array.isArray(o.history) ? o.history : [];
  const out = [];
  h.forEach((e, i) => {
    if (!e || e.reason !== 'take_over') return;
    const next = h[i + 1];
    out.push({ from: e.session_id || null, to: next ? (next.session_id || null) : (o.session_id || null), at: e.until || null });
  });
  return out;
}

// Raw read for callers that only need to know whether a run is in flight.
function peekRunStatus(ctx, runId) {
  try {
    return JSON.parse(readText(path.join(runDir(ctx, runId), 'state.json'))).status;
  } catch {
    return 'UNREADABLE';
  }
}

const RUN_TRANSITIONS = {
  INTAKE: ['PLANNING', 'BUILDING'],
  PLANNING: ['AWAIT_RATIFY', 'BUILDING'],
  AWAIT_RATIFY: ['BUILDING', 'NEEDS_HUMAN'],
  BUILDING: ['VERIFYING', 'FAILED', 'PARKED', 'BLOCKED', 'NEEDS_HUMAN', 'ESCALATED'],
  VERIFYING: ['REVIEWING', 'DEPLOYING', 'CONCLUDING', 'BUILDING'],
  REVIEWING: ['FIXING', 'DEPLOYING', 'CONCLUDING'],
  FIXING: ['VERIFYING'],
  DEPLOYING: ['PROVING', 'PARTIAL_FAILURE', 'FAILED'],
  PROVING: ['CONCLUDING', 'DONE'],
  CONCLUDING: ['DONE'],
  FAILED: ['BUILDING', 'ESCALATED'],
  PARTIAL_FAILURE: ['ROLLED_BACK', 'ESCALATED'],
  ROLLED_BACK: ['DEPLOYING', 'ESCALATED'],
  PARKED: ['BUILDING'],
  NEEDS_HUMAN: ['BUILDING', 'ESCALATED'],
  BLOCKED: ['BUILDING'],
  ESCALATED: [],
  DONE: [],
};

// The command that owns each non-gating status (CP-03 R3-S1-H6). A run enters a status that does not gate a
// stop only through the command that checks what that status claims: DONE through `gate conclude` (G-13:
// every row accounted, no live worker, no pending wake, deploy legs re-verified), PARKED through `park` or
// the stop gate at patience, NEEDS_HUMAN / AWAIT_RATIFY through an owner-pack question, BLOCKED / FAILED /
// ESCALATED through `record` with a reason. `gate advance` never reaches one, or the agent the gate holds
// could switch the gate off with two commands.
const NON_GATING_OWNERS = {
  DONE: 'gate conclude',
  PARKED: 'park (or the stop gate at patience)',
  NEEDS_HUMAN: 'record (a needs_human result with at least one owner-pack question)',
  AWAIT_RATIFY: 'the owner pack / readiness (gate build)',
  BLOCKED: 'record (a blocked result with a reason) or gate build on a blocked readiness',
  FAILED: 'record (a failed result with a reason, or a deploy-legs result while deploying whose failed legs carry evidence)',
  ESCALATED: 'record (ladder or rollback), handoff at its cap, or gate escalate --reason from NEEDS_HUMAN or FAILED',
};

// CP-03 R5-S1-H9: the one guard on every path into FAILED, BLOCKED or NEEDS_HUMAN. All three switch the stop
// gate off (CONTRACT 3.1), so the run must say why: FAILED and BLOCKED need a reason (kept as
// state.status_reason), NEEDS_HUMAN needs a question that lands open in the owner pack. `record` (run-level,
// slice settle and deploy legs alike) and `gate build` (missing credential) call it before they write.
const CAUSE_REQUIRED = { FAILED: 'FAIL_REASON_REQUIRED', BLOCKED: 'BLOCK_REASON_REQUIRED', NEEDS_HUMAN: 'NEEDS_HUMAN_WITHOUT_QUESTION' };

// A reason is text with something in it: invisible and space characters are stripped first, and a
// placeholder (".", "x", "n/a", "TODO", "-", ...) or text with fewer than 3 letters or digits is no reason
// (CP-03 R5-S1-L1). A code such as STALE_HEAD or NO_CHANNEL_REACHED is a reason.
const PLACEHOLDER_REASONS = new Set(['n/a', 'na', 'none', 'null', 'nil', 'todo', 'tbd', 'tba', 'fixme', 'wip', 'unknown', 'reason', 'no reason', 'xxx', 'xx', 'x', '?', '...', '-', '--', '.']);
function cleanReason(text) {
  if (typeof text !== 'string') return null;
  const t = text.replace(/[\p{White_Space}\u200B-\u200D\u2060\uFEFF\u00AD]+/gu, ' ').trim();
  if (!t) return null;
  if (PLACEHOLDER_REASONS.has(t.toLowerCase())) return null;
  if ((t.match(/[\p{L}\p{N}]/gu) || []).length < 3) return null;
  return t;
}

// Returns the reason to store (FAILED, BLOCKED) or null; throws the status's refusal code when the cause is missing.
// cause: { reason?: string, openQuestion?: boolean }; extra goes into the refusal.
function guardStatusEntry(from, to, cause, extra) {
  if (!Object.prototype.hasOwnProperty.call(CAUSE_REQUIRED, to) || from === to) return null;
  const c = cause || {};
  if (to === 'NEEDS_HUMAN') {
    if (c.openQuestion) return null;
    throw fail(CAUSE_REQUIRED.NEEDS_HUMAN, 1, {
      from, to, ...(extra || {}),
      message: 'a needs_human result must bring at least one owner-pack question (pending_human.questions_path); with none, nothing waits on the owner and the run would leave the stop gate',
    });
  }
  const reason = cleanReason(c.reason);
  if (reason) return reason;
  throw fail(CAUSE_REQUIRED[to], 1, {
    from, to, ...(extra || {}),
    message: 'entering ' + to + ' needs a non-empty reason: it ends the stop gate for this run',
  });
}

// gate advance --to STATUS: a move along the M1 lifecycle between statuses that gate, nothing else.
function advanceRunStatus(ctx, state, to) {
  if (NON_GATING_STATUSES.includes(to)) {
    throw fail('TRANSITION_REFUSED', 1, {
      from: state.status, to, owner: NON_GATING_OWNERS[to],
      message: to + ' does not gate a stop, so gate advance never enters it; only ' + NON_GATING_OWNERS[to] + ' does',
    });
  }
  const allowed = (RUN_TRANSITIONS[state.status] || []).filter((s) => !NON_GATING_STATUSES.includes(s));
  if (!allowed.includes(to)) throw fail('TRANSITION_REFUSED', 1, { from: state.status, to, allowed });
  const from = state.status;
  state.status = to;
  writeState(ctx, state);
  appendEvent(ctx, state.run_id, { event: 'status_changed', stage: state.stage, host: state.host, verdict: to, detail: { from, to } });
  return { from, to };
}

// ---- stopgate.mjs ----
function allowed(extra) {
  return { outcome: 'STOP_ALLOWED', exit: 0, ...extra };
}

function logQuiet(ctx, runId, row) {
  try { appendEvent(ctx, runId, row); } catch { /* the hook still fails open */ }
}

// An unreadable run is logged once, not on every stop of every session: skip when the run's last event is
// already this one (a run we do not own must not grow an events file just because we looked at it).
function lastEventIs(ctx, runId, name) {
  try {
    const lines = readRegularFile(eventsPath(ctx, runId), STATE_READ_CAP).toString('utf8').split('\n').filter(Boolean);
    return JSON.parse(lines[lines.length - 1]).event === name;
  } catch { return false; }
}

function logUnreadableOnce(ctx, runId, detail) {
  if (lastEventIs(ctx, runId, 'stop_gate_state_unreadable')) return;
  logQuiet(ctx, runId, { event: 'stop_gate_state_unreadable', stage: null, verdict: 'STATE_ERROR', detail });
}

const DEFAULT_PATIENCE = 3;

// a Node error's message already starts with its code ("EACCES: permission denied, ..."): do not repeat it
const errText = (e) => String(e && e.code && !String(e.message || '').startsWith(e.code) ? e.code + ': ' + e.message : (e && e.message) || e);

// CP-03 R8-S1-M15 (supersedes the R5-S1-M9 fail-open): CONTRACT 3.1 fails open ONLY when state.json cannot
// be read. Once a run's state was read and it gates with open rows, a refusal whose bookkeeping (count,
// signature, park, events) cannot be written is STILL a refusal: it is reported in `unwritable` and marked
// `refusal_uncounted`. Patience cannot advance without a write, so such a run is never parked by the gate;
// it is refused on every stop until the write error is fixed or its rows close.
function eachRefusal(ctx, runs, fn, unwritable) {
  const refused = [];
  const parked = [];
  for (const w of runs) {
    let r;
    try { r = fn(w); } catch (e) {
      // anything refuseOrPark did not catch itself: still a refusal, uncounted
      r = { parked: false, ids: (w.open || [{ id: 'finish-line.json unreadable' }]).map((x) => x.id), refusals: w.state.stop_refusals, uncounted: errText(e) };
    }
    if (r.uncounted) unwritable.push({ run_id: w.id, error: r.uncounted, refused: true, refusal_uncounted: true });
    if (r.logError) unwritable.push({ run_id: w.id, error: r.logError, refused: true });
    (r.parked ? parked : refused).push({ id: w.id, refusals: r.refusals, ids: r.ids, uncounted: r.uncounted || null });
  }
  // a counted refusal is the one shown first; an uncounted one never hides it
  refused.sort((a, b) => (a.uncounted ? 1 : 0) - (b.uncounted ? 1 : 0));
  return { refused, parked };
}

// The fields every STOP_REFUSED answer carries when a refusal could not be counted.
function uncountedNote(refused) {
  const lost = refused.filter((r) => r.uncounted);
  if (!lost.length) return { note: '', extra: {} };
  const note = '; the refusal of ' + lost.map((r) => r.id + ' (' + r.uncounted + ')').join(', ') + ' could not be written, so it is not counted: patience cannot advance and the run will not park on its own until the write error is fixed';
  return { note, extra: { refusal_uncounted: true, uncounted_runs: lost.map((r) => r.id) } };
}

function refuseUnreadableBoard(ctx, gating, patience, error, extra, unwritable) {
  const id = 'finish-line.json unreadable';
  const { refused, parked } = eachRefusal(ctx, gating, (g) => refuseOrPark(ctx, g.id, g.state, { rows: [] }, [{ id }], patience), unwritable);
  const more = unwritable.length ? { unwritable } : {};
  const lost = uncountedNote(refused);
  extra = { ...extra, ...more, ...lost.extra };
  const board = 'FINISH LINE: unreadable (' + error + ')';
  if (!refused.length) return { outcome: 'PARKED', exit: 2, owned: true, run_id: parked[0].id, status: 'PARKED', open: [id], board, board_error: error, ...extra };
  throw fail('STOP_REFUSED', 1, { owned: true, run_id: refused[0].id, reason: 'finish-line.json cannot be read, so the open rows are unknown: ' + error + lost.note, stop_refusals: refused[0].refusals, patience, open: [id], board, board_error: error, ...(gating.length > 1 ? { runs: gating.map((g) => g.id) } : {}), ...extra });
}

// One run's refusal bookkeeping: the patience counter resets when its rows changed since the last stop;
// at patience the run is parked with one owner-pack question. Returns { parked, ids, refusals }.
function refuseOrPark(ctx, runId, state, fl, open, patience) {
  const ids = open.map((r) => r.id);
  const sig = rowsSignature(fl);
  const stored = state.stop_refusals;
  const prev = state.gates.stop_gate;
  if (prev && prev.sig !== sig) state.stop_refusals = 0;
  // CP-03 R7-S1-L5: once the state write holds the refusal, a log line or a park that cannot be written
  // never turns it into an allow. A park that fails is a plain refusal; a lost event is reported in log_error.
  let logError = null;
  const logEvent = (row) => { try { appendEvent(ctx, runId, row); } catch (e) { logError = errText(e); } };
  let parkError = null;
  // CP-03 R10 L-g: an unreadable answers.json counts as no answers for the park and is reported on its event
  let answersError = null;
  const onAnswersError = (e) => { answersError = errText(e); };
  // CP-03 R8-S1-M15: the state write itself failed (STATE_TOO_LARGE, EACCES, ...): refuse anyway, uncounted
  const uncounted = (e) => {
    const err = errText(e);
    logEvent({ event: 'stop_refused', stage: state.stage, host: state.host, verdict: 'STOP_REFUSED', detail: { refusals: stored, open: ids, refusal_uncounted: true, write_error: err, ...(parkError ? { park_error: parkError } : {}) } });
    return { parked: false, ids, refusals: stored, uncounted: err, logError: logError || parkError };
  };
  const text = 'The run stopped with ' + ids.length + ' open row(s) after ' + patience + ' refusals: ' + ids.join(', ') + '. Resume the run or close it with the open rows as residuals?';
  if (state.stop_refusals >= patience) {
    // CP-03 R9-S1-M16: the park is test-serialised (schema, cap as written) before its question reaches the
    // pack. A park that could not be written adds nothing and stays a plain refusal, uncounted.
    const would = { ...state, stop_refusals: 0, gates: { ...state.gates, stop_gate: { sig } }, status: 'PARKED', updated_at: ctx.now() };
    try { stateBytes(ctx, would); } catch (e) { return uncounted(e); }
    try {
      packAppend(ctx, runId, [{
        kind: 'default',
        source: 'stop-gate',
        text,
        options: ['resume run', 'close with residuals'],
        recommendation: 'resume run',
        default: 'resume run',
        reversible: true,
      }], { stopGate: true, onAnswersError });
    } catch (e) { parkError = errText(e); }
  }
  if (state.stop_refusals >= patience && !parkError) {
    state.stop_refusals = 0;
    state.gates.stop_gate = { sig };
    const from = state.status;
    state.status = 'PARKED';
    try { writeState(ctx, state); } catch (e) { return uncounted(e); }
    // CP-03 R5-S1-H10: the event is the gate's own mark on the question (pack withdraw trusts nothing else)
    let q = null;
    try {
      const stored = redactJsonValues(text);
      q = openPackQuestions(ctx, runId, onAnswersError).find((x) => x.text === text || x.text === stored) || openStopGateQuestion(ctx, runId, null, null, onAnswersError);
    } catch { /* the park stands */ }
    logEvent({ event: 'stop_parked', stage: state.stage, host: state.host, verdict: 'PARKED', detail: { from, open: ids, ...(q ? { question: q.n } : {}), ...(answersError ? { answers_error: answersError } : {}) } });
    return { parked: true, ids, refusals: 0, logError };
  }
  state.stop_refusals += 1;
  state.gates.stop_gate = { sig };
  try { writeState(ctx, state); } catch (e) { return uncounted(e); }
  logEvent({ event: 'stop_refused', stage: state.stage, host: state.host, verdict: 'STOP_REFUSED', detail: { refusals: state.stop_refusals, open: ids, ...(parkError ? { park_error: parkError } : {}) } });
  return { parked: false, ids, refusals: state.stop_refusals, logError: logError || parkError };
}

// An explicit `gate stop --run <id>` (or no session and no cwd): gates the run it names, as before.
function explicitStop(ctx, f) {
  const runId = selectRunId(ctx, f);
  const state = loadState(ctx, runId);
  if (NON_GATING_STATUSES.includes(state.status)) {
    return allowed({ owned: true, run_id: runId, status: state.status, reason: 'run is ' + state.status + ', it does not gate', stop_refusals: state.stop_refusals });
  }
  const fl = rowsForRun(readFinishLine(ctx, { strict: true }), runId, adoptsUnattributed(state));
  const open = openRows(fl);
  const board = renderBoard(fl);
  if (!open.length) return allowed({ owned: true, run_id: runId, reason: 'no open rows for this run', stop_refusals: state.stop_refusals, board });
  const patience = loadSettings(ctx, []).values.stop_gate.patience;
  const r = refuseOrPark(ctx, runId, state, fl, open, patience);
  if (r.parked) return { outcome: 'PARKED', exit: 2, owned: true, run_id: runId, status: 'PARKED', open: r.ids, board };
  const lost = uncountedNote([{ id: runId, uncounted: r.uncounted }]);
  const unwritable = [
    ...(r.uncounted ? [{ run_id: runId, error: r.uncounted, refused: true, refusal_uncounted: true }] : []),
    ...(r.logError ? [{ run_id: runId, error: r.logError, refused: true }] : []),
  ];
  throw fail('STOP_REFUSED', 1, { owned: true, run_id: runId, reason: 'finish-line rows are still open' + lost.note, stop_refusals: r.refusals, patience, open: r.ids, board, ...(unwritable.length ? { unwritable } : {}), ...lost.extra });
}

// G-1 (1.1): a hook stop is gated by EVERY active run owned by the hook's session (CONTRACT 3.1 row 1
// applies to each owned active run; CP-03 R2-S1-H4: a second, newer run with no open rows must not hide
// an older one that has some). Everyone else is allowed, and the answer says whether a run was theirs
// (`owned`) and why they may stop (`reason`). An unreadable run is logged and skipped; the hook fails open
// only when no owned run is readable (S1-M1). Each gated run counts its own patience and is parked alone.
function gateStop(ctx, args) {
  const f = args.flags;
  const scope = { session: cleanSessionId(f.session), cwd: typeof f.cwd === 'string' ? f.cwd : null };
  const hook = !f.run && !!(scope.session || scope.cwd);
  if (!hook) return explicitStop(ctx, f);

  // CP-03 R3-S1-H7: the session's runs may live in other repos than the cwd's. Every home the session
  // registered a run in is gated as well as the cwd's, with the same rule; any refusal refuses the stop.
  // CP-03 R4-S1-M7: a registry that cannot be read is reported (registry_unreadable) and leaves the cwd-only
  // rule; another home that cannot be evaluated is reported (unreadable_homes) and fails open for that home
  // alone. The cwd's own home is always evaluated, and its answer (a refusal above all) stands.
  const here = realpathSafe(ctx.home);
  const reg = sessionHomes(ctx, scope.session);
  const notes = reg.errors.length ? { registry_unreadable: reg.errors } : {};
  const known = (home) => { const h = reg.homes.find((x) => x.home === home); return h && Array.isArray(h.runs) ? h.runs : []; };
  const homes = [{ ctx, home: here, own: true, scope: { ...scope, knownIds: known(here) } }];
  for (const h of reg.homes) {
    if (h.home !== here) homes.push({ ctx: { ...ctx, home: h.home, root: h.root }, home: h.home, own: false, scope: { ...scope, knownIds: known(h.home) } });
  }
  if (homes.length === 1) return withNotes(() => hookStopIn(ctx, homes[0].scope), notes);
  const answers = [];
  const unreadableHomes = [];
  let firstError = null;
  for (const h of homes) {
    try {
      answers.push({ home: h.home, out: hookStopIn(h.ctx, h.scope) });
    } catch (e) {
      if (e instanceof CliError && e.outcome === 'STOP_REFUSED') { answers.push({ home: h.home, refused: e }); continue; }
      // CP-03 R5-S1-M9: the cwd's home is reported like any other; it never hides the other homes' answers
      if (!firstError) firstError = e;
      unreadableHomes.push({ home: h.home, error: String(e && e.message ? e.message : e), ...(h.own ? { cwd_home: true } : {}) });
    }
  }
  if (unreadableHomes.length) notes.unreadable_homes = unreadableHomes;
  if (!answers.length) throw addNotes(firstError, notes);
  // every home's write errors are reported, whichever home's answer is shown
  const unwritable = answers.flatMap((a) => ((a.out || (a.refused && a.refused.extra) || {}).unwritable || []).map((u) => ({ ...u, home: a.home })));
  if (unwritable.length) notes.unwritable = unwritable;
  if (unwritable.some((u) => u.refusal_uncounted)) notes.refusal_uncounted = true;
  const unlistable = answers.flatMap((a) => ((a.out || (a.refused && a.refused.extra) || {}).runs_unlistable || []).map((u) => ({ ...u, home: a.home })));
  if (unlistable.length) notes.runs_unlistable = unlistable;
  const searched = homes.map((h) => h.home);
  const refused = answers.filter((a) => a.refused);
  if (refused.length) {
    const first = refused[0];
    const boards = refused.map((a) => (refused.length > 1 ? 'home ' + a.home + '\n' : '') + (a.refused.extra.board || ''));
    throw fail('STOP_REFUSED', 1, { ...first.refused.extra, run_home: first.home, board: boards.join('\n\n'), refused_homes: refused.map((a) => a.home), homes: searched, ...notes });
  }
  const parked = answers.find((a) => a.out.outcome === 'PARKED');
  if (parked) return { ...parked.out, run_home: parked.home, homes: searched, ...notes };
  const pick = answers.find((a) => a.out.owned) || answers[0];
  return { ...pick.out, run_home: pick.home, homes: searched, ...notes };
}

function addNotes(e, notes) {
  if (e instanceof CliError && Object.keys(notes).length) e.extra = { ...e.extra, ...notes };
  return e;
}

function withNotes(fn, notes) {
  try { return { ...fn(), ...notes }; } catch (e) { throw addNotes(e, notes); }
}

// The hook-path rule inside one home (CONTRACT 3.1). CP-03 R9-L-b: a runs folder that exists but cannot be
// listed is reported (runs_unlistable) on every answer; the registry's runs for this home are still gated.
function hookStopIn(ctx, scope) {
  const scoped = selectScopedRunId(ctx, scope);
  if (!scoped.unlistable) return hookStopScoped(ctx, scope, scoped);
  const note = { runs_unlistable: [{ home: ctx.home, error: scoped.unlistable, registry_runs: scope.knownIds || [] }] };
  return withNotes(() => hookStopScoped(ctx, scope, scoped), note);
}

function hookStopScoped(ctx, scope, scoped) {
  if (!scoped.run) {
    if (scoped.unreadable.length) {
      for (const id of scoped.unreadable) logUnreadableOnce(ctx, id, { fail_open: true });
      return allowed({ owned: false, reason: 'state unreadable', unreadable: scoped.unreadable });
    }
    return allowed({ owned: false, reason: scoped.legacy ? 'legacy run has no owner' : 'no run is owned by this session or cwd' });
  }
  const readable = [];
  const skipped = [];
  const unwritable = [];
  for (const c of scoped.ranked) {
    try {
      readable.push({ id: c.id, state: loadState(ctx, c.id) });
    } catch (e) {
      // CP-03 R5-S1-M9: any read error (EACCES, EISDIR, ...) skips this run alone, like a tampered state
      const cause = e instanceof CliError ? e.outcome : (e && e.code) || 'STATE_ERROR';
      logUnreadableOnce(ctx, c.id, { fail_open: true, cause });
      skipped.push({ run_id: c.id, state_error: cause });
    }
  }
  if (!readable.length) {
    return allowed({ owned: true, run_id: skipped[0].run_id, reason: 'state unreadable', state_error: skipped[0].state_error, unreadable: skipped.map((x) => x.run_id) });
  }
  const extra = skipped.length ? { unreadable: skipped.map((x) => x.run_id) } : {};
  const gating = readable.filter((r) => !NON_GATING_STATUSES.includes(r.state.status));
  if (!gating.length) {
    const top = readable[0];
    return allowed({ owned: true, run_id: top.id, status: top.state.status, reason: 'run is ' + top.state.status + ', it does not gate', stop_refusals: top.state.stop_refusals, ...extra });
  }
  // CP-03 R4-S1-M7 (and R4-L9): a board that cannot be read is no proof the rows are closed, so every
  // gating run here is refused with that reason (fail closed), counting patience like any refusal.
  let patience;
  try { patience = loadSettings(ctx, []).values.stop_gate.patience; } catch { patience = DEFAULT_PATIENCE; }
  let board;
  try { board = readFinishLine(ctx, { strict: true }); } catch (e) {
    const why = e instanceof CliError && e.extra && e.extra.error ? e.extra.error : String(e && e.message ? e.message : e);
    return refuseUnreadableBoard(ctx, gating, patience, why, extra, unwritable);
  }
  // the same row rule as every view: an owned (1.1) run answers only for rows tagged with its id
  const withOpen = [];
  for (const g of gating) {
    const fl = rowsForRun(board, g.id, adoptsUnattributed(g.state));
    const open = openRows(fl);
    if (open.length) withOpen.push({ ...g, fl, open });
  }
  if (!withOpen.length) {
    const top = gating[0];
    const ids = gating.map((g) => g.id);
    return allowed({ owned: true, run_id: top.id, runs: ids, reason: 'no open rows for ' + (ids.length > 1 ? 'any owned run' : 'this run'), stop_refusals: top.state.stop_refusals, board: renderBoard(rowsForRun(board, top.id, adoptsUnattributed(top.state))), ...extra });
  }
  const openByRun = {};
  const boards = [];
  const { refused, parked } = eachRefusal(ctx, withOpen, (w) => refuseOrPark(ctx, w.id, w.state, w.fl, w.open, patience), unwritable);
  for (const w of withOpen) {
    const r = refused.find((x) => x.id === w.id) || parked.find((x) => x.id === w.id);
    if (!r) continue;
    openByRun[w.id] = r.ids;
    boards.push((withOpen.length > 1 ? 'run ' + w.id + '\n' : '') + renderBoard(w.fl));
  }
  if (unwritable.length) extra.unwritable = unwritable;
  const many = withOpen.length > 1 ? { runs: withOpen.map((w) => w.id), open_by_run: openByRun } : {};
  const text = boards.join('\n\n');
  if (!refused.length) {
    const first = parked[0].id;
    return { outcome: 'PARKED', exit: 2, owned: true, run_id: first, status: 'PARKED', open: openByRun[first], board: text, ...many, ...(withOpen.length > 1 ? { parked: parked.map((p) => p.id) } : {}), ...extra };
  }
  const first = refused[0];
  const lost = uncountedNote(refused);
  throw fail('STOP_REFUSED', 1, {
    ...lost.extra,
    owned: true, run_id: first.id, reason: 'finish-line rows are still open' + lost.note, stop_refusals: first.refusals, patience,
    open: openByRun[first.id], board: text, ...many, ...(parked.length ? { parked: parked.map((p) => p.id) } : {}), ...extra,
  });
}

// ---- verdict-file.mjs ----
// A review-it checkpoint verdict file, judged the way build-it's checkpoints
// reader and review-it's status-sync judge it: only report prose counts
// (fenced ``` and ~~~ code, indented code and HTML comments are ignored), one
// checkpoint id, and every overall `verdict:` line says the same value,
// exactly PASS or FAIL. Anything ambiguous is not a pass.

function proseLines(text) {
  const out = [];
  let fence = null;
  let comment = false;
  for (const raw of text.split(/\r?\n/)) {
    if (fence) {
      const close = raw.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      out.push('');
      continue;
    }
    if (comment) { if (raw.includes('-->')) comment = false; out.push(''); continue; }
    const open = raw.match(/^ {0,3}(`{3,}|~{3,})/);
    if (open) { fence = open[1]; out.push(''); continue; }
    if (/^\s*<!--/.test(raw)) { if (!raw.includes('-->')) comment = true; out.push(''); continue; }
    if (/^( {4,}|\t)/.test(raw)) { out.push(''); continue; }
    out.push(raw.trim());
  }
  return out;
}

// Review rounds: a heading that opens a re-review or a numbered round starts a new
// round, and the last round that says anything about the verdict supersedes the rest.
const ROUND_HEADING = /^#{1,6}\s+.*(re-?review|round\s*\d+|\br\d+\b)/i;
const clean = (v) => v.trim().split(/\s+/)[0].replace(/^[`*]+|[`*.,;]+$/g, '');

// Returns { state: pass|fail|invalid|contradictory, reason }.
function parseVerdict(text, id) {
  if (!text.trim()) return { state: 'invalid', reason: 'the file is empty' };
  const cps = new Set();
  const rounds = [{ overall: [], tasks: [], finals: [] }];
  let inTask = false;
  for (const line of proseLines(text)) {
    if (line === '') { inTask = false; continue; }
    if (ROUND_HEADING.test(line)) { rounds.push({ overall: [], tasks: [], finals: [] }); inTask = false; continue; }
    const cur = rounds[rounds.length - 1];
    let m = /^checkpoint\s*:\s*(.*)$/i.exec(line);
    if (m) { cps.add(m[1].trim()); continue; }
    if (/^task\s*:/i.test(line)) { inTask = true; continue; }
    m = /^[*_]*final\s+verdict\s*[:*]+\s*(.*)$/i.exec(line);
    if (m) { cur.finals.push(clean(m[1])); continue; }
    m = /^verdict\s*:\s*(.*)$/i.exec(line);
    if (m) (inTask ? cur.tasks : cur.overall).push(clean(m[1]));
  }
  if (cps.size === 0) return { state: 'invalid', reason: 'no "checkpoint: ' + id + '" line outside code and comments' };
  if (cps.size > 1) return { state: 'invalid', reason: 'names more than one checkpoint (' + [...cps].join(', ') + ')' };
  if (!cps.has(id)) return { state: 'invalid', reason: 'does not name checkpoint ' + id + ' (names ' + [...cps][0] + ')' };
  // An explicit "Final verdict:" line decides across the whole file; else the last round with a verdict.
  const finals = rounds.flatMap((r) => r.finals);
  const deciding = finals.length ? { overall: finals, tasks: [] } : [...rounds].reverse().find((r) => r.overall.length) || rounds[0];
  const { overall, tasks } = deciding;
  if (!overall.length) return { state: 'invalid', reason: 'no "verdict: PASS|FAIL" line outside code and comments' };
  const odd = [...new Set([...overall, ...tasks])].filter((v) => v !== 'PASS' && v !== 'FAIL');
  if (odd.length) return { state: 'invalid', reason: 'verdict value ' + odd.map((v) => JSON.stringify(v)).join(', ') + ' is not PASS or FAIL' };
  if (new Set(overall).size > 1) return { state: 'contradictory', reason: 'the overall verdict lines say both PASS and FAIL' };
  const v = overall[0];
  if (v === 'PASS' && tasks.some((t) => t !== 'PASS')) return { state: 'contradictory', reason: 'overall PASS but a task block is not PASS' };
  return { state: v === 'PASS' ? 'pass' : 'fail', reason: v === 'PASS' ? null : 'review-it verdict is FAIL' };
}

// ---- verify.mjs ----
// Re-read the world: recompute every VERIFIED row's evidence hash (never mtime).
// A changed or missing file downgrades the row and reopens its finish-line row.
function verifyEvidence(ctx, runId, state) {
  const ledger = readLedger(ctx, runId);
  const changed = [];
  const now = ctx.now();
  for (const row of ledger.rows) {
    if (row.verdict !== 'VERIFIED' || !row.evidence_sha256) continue;
    const target = row.evidence_path || row.evidence;
    const r = resolveEvidence(ctx, runId, target, []);
    if (r.ok && r.sha256 === row.evidence_sha256) continue;
    changed.push({ row: row.row, reason: r.ok ? 'hash_changed' : 'evidence_' + r.reason, was: row.evidence_sha256, now: r.ok ? r.sha256 : null });
    row.verdict = 'IMPLEMENTED-NOT-VERIFIED';
    row.reason = 'evidence_changed';
    row.updated_at = now;
  }
  if (changed.length) {
    writeLedger(ctx, ledger);
    const fl = readFinishLine(ctx);
    const adopt = adoptsUnattributed(state || loadState(ctx, runId));
    for (const c of changed) {
      if (hasRow(fl, c.row, runId, adopt)) finishLineUpsert(fl, c.row, { state: 'OPEN', evidence: null, reason: 'evidence_changed' }, runId, adopt);
      appendEvent(ctx, runId, { event: 'evidence_changed', verdict: 'IMPLEMENTED-NOT-VERIFIED', detail: { row: c.row, reason: c.reason } });
    }
    writeFinishLine(ctx, fl);
  }
  return changed;
}

function gateVerify(ctx, args) {
  const runId = selectRunId(ctx, args.flags);
  const state = loadState(ctx, runId);
  const changed = verifyEvidence(ctx, runId, state);
  if (changed.length) throw fail('EVIDENCE_CHANGED', 1, { run_id: runId, rows: changed.map((c) => c.row), changed });
  const ledger = readLedger(ctx, runId);
  return { outcome: 'VERIFY_OK', exit: 0, run_id: runId, checked: ledger.rows.filter((r) => r.verdict === 'VERIFIED').length };
}

// ---- version.mjs ----
const DO_IT_VERSION = '1.3.0';

// ---- wake.mjs ----
const NO_WAKE_TEXT = 'no wake: parked; run do-it resume after the reset';

function wakePath(ctx, runId) {
  return path.join(runDir(ctx, runId), 'wake.json');
}

function readWake(ctx, runId) {
  return readJsonIfExists(wakePath(ctx, runId));
}

// Hook contract: executable in env DO_IT_HOST_WAKE, args `at` and a prompt file
// path; exit 0 with the wake id on stdout means a wake is scheduled.
function scheduleWake(ctx, runId, at, resumeLine) {
  const promptFile = path.join(runDir(ctx, runId), 'wake-prompt.md');
  atomicWrite(promptFile, 'Resume do-it run ' + runId + ' from state: run `' + resumeLine + '`, then `do-it next`.\n');
  const hook = ctx.env.DO_IT_HOST_WAKE;
  let wake;
  if (!hook) {
    wake = { status: 'unavailable', run_id: runId, at, prompt_file: promptFile, id: null, reason: 'no_hook' };
  } else {
    const r = cp.spawnSync(hook, [at || '', promptFile], { env: ctx.env, cwd: ctx.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
    const id = r.error ? '' : String(r.stdout || '').trim().split('\n')[0].trim();
    if (!r.error && r.status === 0 && id) {
      wake = { status: 'scheduled', run_id: runId, at, prompt_file: promptFile, id, scheduled_at: ctx.now() };
    } else {
      wake = { status: 'failed', run_id: runId, at, prompt_file: promptFile, id: null, reason: r.error ? r.error.code || 'spawn_error' : 'hook_exit_' + r.status };
    }
  }
  atomicWriteJson(wakePath(ctx, runId), wake);
  return wake;
}

function consumeWake(ctx, runId) {
  const wake = readWake(ctx, runId);
  if (!wake || wake.status === 'consumed') return wake;
  const next = { ...wake, status: 'consumed', consumed_at: ctx.now() };
  atomicWriteJson(wakePath(ctx, runId), next);
  return next;
}

// ---- yaml-lite.mjs ----
// YAML subset for pipeline presets (D10): block maps, block lists, scalars,
// flow lists of scalars, comments. Anything else is PIPELINE_UNSUPPORTED_YAML.
function yamlUnsupported(line, reason) {
  return fail('PIPELINE_UNSUPPORTED_YAML', 1, { line, reason });
}

function yamlStripComment(raw) {
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quote) {
      if (c === '\\' && quote === '"') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      if (i === 0 || /[\s:\[,-]/.test(raw[i - 1])) quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i);
    }
  }
  return raw;
}

function yamlLines(text) {
  const out = [];
  const raw = String(text).split(/\r?\n/);
  let docs = 0;
  for (let i = 0; i < raw.length; i++) {
    const line = yamlStripComment(raw[i]).replace(/\s+$/, '');
    if (!line.trim()) continue;
    if (/^ *\t/.test(line)) throw yamlUnsupported(i + 1, 'tab indentation');
    if (line.trim() === '---') {
      docs++;
      if (docs > 1 || out.length) throw yamlUnsupported(i + 1, 'multiple documents');
      continue;
    }
    if (line.trim() === '...') throw yamlUnsupported(i + 1, 'document end marker');
    out.push({ indent: line.match(/^ */)[0].length, text: line.trim(), n: i + 1 });
  }
  return out;
}

function yamlSplitFlow(inner, n) {
  const parts = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (quote) {
      cur += c;
      if (c === '\\' && quote === '"') { cur += inner[++i] || ''; } else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") { quote = c; cur += c; }
    else if (c === ',') { parts.push(cur); cur = ''; }
    else if (c === '[' || c === '{') throw yamlUnsupported(n, 'nested flow collection');
    else cur += c;
  }
  if (quote) throw yamlUnsupported(n, 'unterminated quote');
  if (cur.trim() || parts.length) parts.push(cur);
  return parts.map((p) => yamlScalar(p.trim(), n));
}

function yamlScalar(s, n) {
  if (s === '') return null;
  const first = s[0];
  if (first === '&' || first === '*') throw yamlUnsupported(n, 'anchors and aliases');
  if (first === '!') throw yamlUnsupported(n, 'tags');
  if (first === '|' || first === '>') throw yamlUnsupported(n, 'block scalars');
  if (first === '{') {
    if (s === '{}') return {};
    throw yamlUnsupported(n, 'flow map');
  }
  if (first === '[') {
    if (s[s.length - 1] !== ']') throw yamlUnsupported(n, 'multi-line flow list');
    return yamlSplitFlow(s.slice(1, -1), n);
  }
  if (first === '"') {
    if (s.length < 2 || s[s.length - 1] !== '"') throw yamlUnsupported(n, 'unterminated quote');
    return s.slice(1, -1).replace(/\\(["\\nt])/g, (_m, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));
  }
  if (first === "'") {
    if (s.length < 2 || s[s.length - 1] !== "'") throw yamlUnsupported(n, 'unterminated quote');
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null' || s === '~') return null;
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^-?\d+\.\d+$/.test(s)) return Number(s);
  return s;
}

function yamlKeyOf(text) {
  const m = /^("[^"]*"|'[^']*'|[^\s:"'\[\]{},#&*!|>-][^:]*?|-[^\s:][^:]*?)\s*:(?:\s+(.*))?$/.exec(text);
  if (!m) return null;
  let key = m[1];
  if (key[0] === '"' || key[0] === "'") key = key.slice(1, -1);
  return { key, rest: m[2] === undefined ? '' : m[2].trim() };
}

function yamlIsItem(text) {
  return text === '-' || text.startsWith('- ');
}

function yamlParseNode(lines, pos, indent) {
  return yamlIsItem(lines[pos.i].text) ? yamlParseList(lines, pos, indent) : yamlParseMap(lines, pos, indent);
}

function yamlChild(lines, pos, indent, allowSameIndentList) {
  const nxt = lines[pos.i];
  if (!nxt) return null;
  if (nxt.indent > indent) return yamlParseNode(lines, pos, nxt.indent);
  if (allowSameIndentList && nxt.indent === indent && yamlIsItem(nxt.text)) return yamlParseList(lines, pos, indent);
  return null;
}

function yamlParseMap(lines, pos, indent) {
  const out = {};
  while (pos.i < lines.length) {
    const line = lines[pos.i];
    if (line.indent < indent) break;
    if (line.indent > indent) throw yamlUnsupported(line.n, 'unexpected indentation');
    if (yamlIsItem(line.text)) break;
    const kv = yamlKeyOf(line.text);
    if (!kv) throw yamlUnsupported(line.n, 'not a key: value line');
    if (Object.prototype.hasOwnProperty.call(out, kv.key)) throw yamlUnsupported(line.n, 'duplicate key ' + kv.key);
    pos.i++;
    out[kv.key] = kv.rest === '' ? yamlChild(lines, pos, indent, true) : yamlScalar(kv.rest, line.n);
  }
  return out;
}

function yamlParseList(lines, pos, indent) {
  const out = [];
  while (pos.i < lines.length) {
    const line = lines[pos.i];
    if (line.indent < indent) break;
    if (line.indent > indent) throw yamlUnsupported(line.n, 'unexpected indentation');
    if (!yamlIsItem(line.text)) break;
    const body = line.text === '-' ? '' : line.text.slice(2).trim();
    if (body === '') {
      pos.i++;
      out.push(yamlChild(lines, pos, indent, false));
    } else if (yamlIsItem(body)) {
      throw yamlUnsupported(line.n, 'nested inline list');
    } else if (yamlKeyOf(body) && body[0] !== '[' && body[0] !== '"' && body[0] !== "'") {
      const offset = line.text.length - body.length;
      lines[pos.i] = { indent: indent + offset, text: body, n: line.n };
      out.push(yamlParseMap(lines, pos, indent + offset));
    } else {
      pos.i++;
      out.push(yamlScalar(body, line.n));
    }
  }
  return out;
}

function parseYamlLite(text) {
  const lines = yamlLines(text);
  if (!lines.length) return {};
  const pos = { i: 0 };
  const value = yamlParseNode(lines, pos, lines[0].indent);
  if (pos.i < lines.length) throw yamlUnsupported(lines[pos.i].n, 'unexpected content');
  return value;
}

// ---- renderers/html.mjs ----
// Pure renderer: owner pack -> one self-contained HTML string. No script, no
// external resource; every dynamic value is escaped.
function escapeHtml(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function replyExample(questions) {
  const parts = [];
  for (const q of questions) {
    if (q.recommendation === null || q.recommendation === undefined || q.recommendation === '') continue;
    parts.push(q.options.includes(q.recommendation) ? q.n + ' ' + q.recommendation : q.n + ': ' + q.recommendation);
  }
  return parts.join(' ');
}

function renderHtml(pack) {
  const out = [];
  out.push('<!doctype html>');
  out.push('<html lang="en">');
  out.push('<head>');
  out.push('<meta charset="utf-8" />');
  out.push('<meta name="pack-id" content="' + escapeHtml(pack.pack_id) + '" />');
  out.push('<title>do-it owner pack</title>');
  out.push('<style>body{font-family:system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;line-height:1.5}li{margin:1rem 0}code{background:#eee;padding:0 .25rem}.meta{color:#555}</style>');
  out.push('</head>');
  out.push('<body>');
  out.push('<h1>Owner pack</h1>');
  out.push('<p class="meta">Run ' + escapeHtml(pack.run_id) + ' / pack ' + escapeHtml(String(pack.pack_id).slice(0, 12)) + '</p>');
  out.push('<ol>');
  for (const q of pack.questions) {
    const rec = q.recommendation === null || q.recommendation === undefined ? 'none' : q.recommendation;
    const def = q.default === null || q.default === undefined ? 'none' : q.default;
    out.push('<li id="q' + q.n + '" value="' + q.n + '">');
    out.push('<p><strong>' + escapeHtml(q.text) + '</strong> <span class="meta">(' + escapeHtml(q.kind) + (q.reversible ? '' : ', irreversible') + ')</span></p>');
    out.push('<p>Options: ' + (q.options.length ? q.options.map((o) => '<code>' + escapeHtml(o) + '</code>').join(' ') : 'free text') + '</p>');
    out.push('<p>Recommendation: ' + escapeHtml(rec) + '</p>');
    out.push('<p>Default: ' + escapeHtml(def) + '</p>');
    out.push('</li>');
  }
  out.push('</ol>');
  const ex = replyExample(pack.questions);
  out.push('<p>Reply tersely, for example <code>' + escapeHtml(ex || '1 yes') + '</code>. Use <code>all except N N</code> to accept every recommendation but the named ones, or <code>N: free text</code>.</p>');
  out.push('</body>');
  out.push('</html>');
  return out.join('\n') + '\n';
}

// ---- renderers/markdown.mjs ----
// Pure renderer: owner pack -> markdown. Last line is an example reply.


function renderMarkdown(pack) {
  const out = [];
  out.push('<!-- pack-id: ' + pack.pack_id + ' -->');
  out.push('# Owner pack');
  out.push('');
  for (const q of pack.questions) {
    const rec = q.recommendation === null || q.recommendation === undefined ? 'none' : q.recommendation;
    const def = q.default === null || q.default === undefined ? 'none' : q.default;
    out.push(q.n + '. ' + q.text);
    out.push('   Options: ' + (q.options.length ? q.options.join(' | ') : 'free text'));
    out.push('   Recommendation: ' + rec);
    out.push('   Default: ' + def);
    out.push('');
  }
  out.push('Example reply: `' + (replyExample(pack.questions) || '1 yes') + '`');
  return out.join('\n') + '\n';
}

// ---- renderers/native.mjs ----
// Pure renderer: owner pack -> payload for a host's native question tool.
function nativeEligible(pack, max) {
  const qs = pack.questions;
  if (!(max > 0) || !qs.length || qs.length > max) return false;
  return qs.every((q) => q.options.length >= 2 && q.options.length <= 4);
}

function renderNative(pack) {
  return {
    pack_id: pack.pack_id,
    questions: pack.questions.map((q) => ({
      n: q.n,
      header: 'Q' + q.n,
      question: q.text,
      multiSelect: false,
      options: q.options.map((o) => ({ label: o, description: o === q.recommendation ? 'Recommended' : '' })),
    })),
  };
}

// ---- drivers/secrets/aws-secrets-manager.mjs ----
// Secrets driver `aws-secrets-manager` (D16): runs the user's own `aws` CLI.
// Its stderr is never surfaced. No SDK is bundled.
function secretsAwsResolve(name, ref, ctx) {
  const base = String(ref || '').replace(/\/+$/, '');
  const id = base ? base + '/' + name : name;
  const argv = ['secretsmanager', 'get-secret-value', '--secret-id', id, '--query', 'SecretString', '--output', 'text'];
  const r = cp.spawnSync('aws', argv, { env: ctx.env, cwd: ctx.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 });
  if (r.error) return { ok: false, detail: r.error.code === 'ENOENT' ? 'cli_not_found' : 'cli_error' };
  if (r.status !== 0) return { ok: false, detail: 'cli_failed' };
  const value = String(r.stdout || '').replace(/\r?\n$/, '');
  if (!value || value === 'None') return { ok: false, detail: 'secret_empty' };
  return { ok: true, value, length: value.length };
}

// ---- drivers/secrets/env.mjs ----
// Secrets driver `env` (D16): the credential is an environment variable. A ref
// made of capitals, digits and underscores is a name prefix; any other ref is ignored.
function secretsEnvResolve(name, ref, ctx) {
  const prefix = typeof ref === 'string' && /^[A-Z0-9_]+$/.test(ref) ? ref : '';
  const value = ctx.env[prefix + name];
  if (typeof value !== 'string' || value === '') return { ok: false, detail: 'env_missing' };
  return { ok: true, value, length: value.length };
}

// ---- drivers/secrets/file.mjs ----
// Secrets driver `file` (D16): one file per credential under the ref directory
// (default `.secrets/`). Returns { ok, value, length } or { ok: false, detail }.
// The value is for the in-memory redaction set only and is never written.
function secretsFileResolve(name, ref, ctx) {
  const dir = path.resolve(ctx.repo, typeof ref === 'string' && ref ? ref : '.secrets/');
  const file = path.resolve(dir, name);
  const rel = path.relative(dir, file);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return { ok: false, detail: 'name_outside_ref' };
  let text;
  // CP-03 R7-S1-L6: a FIFO or a device at .secrets/<name> is refused at once, never read (a raw read hung)
  try { text = readRegularFile(file, REGISTRY_READ_CAP).toString('utf8'); } catch (e) {
    return { ok: false, detail: e && e.code && e.code !== 'ENOENT' ? 'file_unreadable' : 'file_missing' };
  }
  const value = text.replace(/\r?\n$/, '');
  if (!value) return { ok: false, detail: 'file_empty' };
  return { ok: true, value, length: value.length };
}

// ---- drivers/secrets/onepassword.mjs ----
// Secrets driver `1password` (D16): runs the user's own `op read <ref>/<name>`.
// Its stderr is never surfaced. No SDK is bundled.
function secretsOnepasswordResolve(name, ref, ctx) {
  const base = String(ref || '').replace(/\/+$/, '');
  if (!base.startsWith('op://')) return { ok: false, detail: 'bad_reference' };
  const r = cp.spawnSync('op', ['read', base + '/' + name], { env: ctx.env, cwd: ctx.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 });
  if (r.error) return { ok: false, detail: r.error.code === 'ENOENT' ? 'cli_not_found' : 'cli_error' };
  if (r.status !== 0) return { ok: false, detail: 'cli_failed' };
  const value = String(r.stdout || '').replace(/\r?\n$/, '');
  if (!value) return { ok: false, detail: 'secret_empty' };
  return { ok: true, value, length: value.length };
}

const doItResult = await cliMain(process.argv.slice(2), { cwd: process.cwd(), env: process.env });
process.stdout.write(doItResult.stdout);
process.exitCode = doItResult.exit;
