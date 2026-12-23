import path from 'node:path';
import { fail } from './errors.mjs';
import { gateQueueCmd, gateQueueShellArgv } from './gate-queue.mjs';
import { gateRunBundlePath } from './gate-run.mjs';
import { gatesStage, loadSettings } from './settings.mjs';

// The push and nightly stages and the schedule printer (resumable test gates, epic S2; PRD-5 PD15, PD17;
// CONTRACT §3, §11 A7, A9). Both stages are run-free and run their command only through the gate queue (G-10).

export const GATE_NIGHTLY_LABEL = 'com.devotts.do-it.nightly';
export const GATE_NIGHTLY_CRON = '0 3 * * *';
export const GATE_NIGHTLY_CLEAN_WARNING = '[warn] nightly: gate command has no --clean; a nightly is meant to run clean';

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
export async function gatePushCmd(ctx, args) {
  const values = loadSettings(ctx, args.sets).values;
  const stage = gatesStage(values, 'on_push');
  if (!stage.declared) return { outcome: 'GATE_SKIP_NO_GATE', exit: 0, stage: 'on_push', line: stage.line, say: [stage.line] };
  const label = typeof args.flags.label === 'string' ? args.flags.label : 'push:' + gateSchedRepoName(ctx);
  return gateSchedRun(ctx, args, 'on_push', gateSchedFlags(args, label, values.gates.peak_mb), stage.command);
}

// `do-it gate nightly` (A9, PD15): gates.nightly under the queue in the checkout. DO_IT_GATE_SCOPE=nightly is set on
// the child (a caller's own value is overwritten), so a `gate run` inside it runs clean.
export async function gateNightlyCmd(ctx, args) {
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
export function gateScheduleCmd(ctx, args) {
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
