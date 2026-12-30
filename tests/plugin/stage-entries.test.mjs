// Stage entry skills: every stage the spine knows has a short /do-it:<name> skill that hands off to its companion
// by the fully qualified name <stage>:<stage> only (a bare name can match user or claude.ai skills and be refused
// as ambiguous). doc-it has the same kind of entry but is not a stage (1.3.1). Run: node --test tests/plugin/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SKILLS = join(ROOT, 'plugins/do-it/skills');
const STAGES = JSON.parse(readFileSync(join(ROOT, 'core/schemas/it-result.1.schema.json'), 'utf8')).properties.stage.enum;
// Short entry name -> companion stage. 1.1.2 renamed /do-it:plan-it to /do-it:plan; no alias for the old names.
const ENTRIES = {
  prompt: 'prompt-it',
  plan: 'plan-it',
  build: 'build-it',
  review: 'review-it',
  deploy: 'deploy-it',
  conclude: 'conclude-it',
  reconcile: 'reconcile-it',
};
// Companions with a short entry that are not lifecycle stages: same hand-off rules, never in the it-result enum.
const COMPANION_ENTRIES = { doc: 'doc-it' };
const ALL = { ...ENTRIES, ...COMPANION_ENTRIES };
const marketplace = JSON.parse(readFileSync(join(ROOT, '.claude-plugin/marketplace.json'), 'utf8'));
const companions = JSON.parse(readFileSync(join(ROOT, 'core/companions.json'), 'utf8')).companions;

test('T-SE-01 the stage map covers exactly the it-result stages and the folders are do-it plus every short name', () => {
  assert.deepEqual(Object.values(ENTRIES).sort(), [...STAGES].sort());
  for (const c of Object.values(COMPANION_ENTRIES)) assert.ok(!STAGES.includes(c), `${c} is not a stage`);
  const dirs = readdirSync(SKILLS).filter((d) => !d.startsWith('.')).sort();
  assert.deepEqual(dirs, ['do-it', ...Object.keys(ALL)].sort());
  for (const s of Object.values(ALL)) assert.ok(!existsSync(join(SKILLS, s)), `no ${s} folder (old name, no alias)`);
});

for (const [short, stage] of Object.entries(ALL)) {
  test(`T-SE-02 /do-it:${short} names itself, credits DevOtts and hands off to ${stage}:${stage} only`, () => {
    const p = join(SKILLS, short, 'SKILL.md');
    assert.ok(existsSync(p));
    const t = readFileSync(p, 'utf8');
    assert.match(t, new RegExp(`^---\\nname: ${short}\\n`));
    assert.match(t, /\nauthor: DevOtts\nauthor_url: https:\/\/github\.com\/DevOtts\n/);
    assert.match(t, /_Authored by \[DevOtts\]\(https:\/\/github\.com\/DevOtts\)\._\n$/);
    assert.ok(t.includes(`"/do-it:${short}"`), 'description names the short command');
    assert.doesNotMatch(t, /\/do-it:(?!do-it\b)[a-z]+-it\b/, 'no old /do-it:<stage>-it name');
    assert.ok(t.includes(`Invoke the companion skill \`${stage}:${stage}\``), 'hands off by the qualified name');
    assert.ok(t.includes(`Never invoke the bare name \`${stage}\``), 'forbids the bare name');
    // Every backticked skill reference is the qualified form, except inside the "never" sentence.
    const refs = [...t.matchAll(/`([a-z-]+(?::[a-z-]+)?)`/g)].map((m) => m[1]).filter((r) => r.replace(/:.*/, '') === stage);
    assert.deepEqual([...new Set(refs)].sort(), [stage, `${stage}:${stage}`].sort());
    assert.equal(t.split(`\`${stage}\``).length - 1, 1, 'the bare name appears once, in the never sentence');
  });

  test(`T-SE-03 /do-it:${short} fallback gives an install command that reaches ${stage}`, () => {
    const t = readFileSync(join(SKILLS, short, 'SKILL.md'), 'utf8');
    assert.doesNotMatch(t, /`do-it doctor --install`/, 'bare doctor --install installs the do-it command, not companions');
    const c = companions.find((x) => x.name === stage);
    assert.ok(c, `${stage} is in companions.json`);
    if (marketplace.plugins.some((p) => p.name === stage)) {
      assert.ok(c.required, `${stage} in the devotts marketplace is a required companion`);
      assert.ok(t.includes(`/plugin install ${stage}@devotts\``), 'install from the devotts marketplace');
    } else {
      // Not in the devotts marketplace: the entry names the companion's own marketplace.
      assert.ok(t.includes(`/plugin marketplace add ${c.repo}\``), 'adds the companion repo marketplace');
      assert.match(t, new RegExp(`/plugin install ${stage}@[a-z-]+\``));
    }
  });
}
