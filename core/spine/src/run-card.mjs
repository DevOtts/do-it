import path from 'node:path';
import { ledgerDir } from '../../paths/do-it-paths.mjs';
import { writeFileOnce } from './fs-atomic.mjs';
import { redactText } from './redact.mjs';
import { DO_IT_VERSION } from './version.mjs';

// one-home CONTRACT 8: when a run starts, the spine writes a stub Session Card into the session-history ledger
// (<ledgerDir>/<alias>/<YYYY-MM-DD>--<name>.md, an OKF concept with status: draft). conclude-it closes it (status
// stable + x-conclude-it-outcome). The alias is DO_IT_ALIAS, else "do-it". An existing card is never overwritten,
// and DO_IT_LEDGER_CARD=0 turns the stub off. Writing it never fails `start`.

export const RUN_CARD_DEFAULT_ALIAS = 'do-it';

export function runCardSlug(text, max) {
  const s = String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  let cut = s.slice(0, max);
  if (s.length > max && cut.includes('-')) cut = cut.slice(0, cut.lastIndexOf('-'));
  return cut.replace(/-+$/, '') || 'run';
}

export function runCardLocalDate(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function runCardQ(v) {
  return JSON.stringify(String(v));
}

export function runCardText(f) {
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
export function runCardWrite(ctx, state, sessionId) {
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
