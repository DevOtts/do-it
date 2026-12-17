// Stage entry skills: every stage the spine knows has a /do-it:<stage> skill that hands off to its companion.
// Run: node --test tests/plugin
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SKILLS = join(ROOT, 'plugins/do-it/skills');
const STAGES = JSON.parse(readFileSync(join(ROOT, 'core/schemas/it-result.1.schema.json'), 'utf8')).properties.stage.enum;

test('T-SE-01 every it-result stage has an entry skill and no extra skill exists', () => {
  const dirs = readdirSync(SKILLS).filter((d) => !d.startsWith('.')).sort();
  assert.deepEqual(dirs, ['do-it', ...STAGES].sort());
});

for (const s of STAGES) {
  test(`T-SE-02 ${s} entry names itself, credits DevOtts and hands off to the companion`, () => {
    const p = join(SKILLS, s, 'SKILL.md');
    assert.ok(existsSync(p));
    const t = readFileSync(p, 'utf8');
    assert.match(t, new RegExp(`^---\\nname: ${s}\\n`));
    assert.match(t, /\nauthor: DevOtts\nauthor_url: https:\/\/github\.com\/DevOtts\n/);
    assert.match(t, new RegExp(`companion skill \`${s}\``));
    assert.match(t, /_Authored by \[DevOtts\]\(https:\/\/github\.com\/DevOtts\)\._\n$/);
  });
}
