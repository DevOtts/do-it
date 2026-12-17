import { cmdInstall, cmdInstallCompanions } from './install.mjs';
import { doctorSecrets } from './secrets.mjs';
import { GATES_STAGES, gatesStage, loadSettings } from './settings.mjs';
import { DO_IT_VERSION } from './version.mjs';
export function cmdDoctor(ctx, args) {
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
