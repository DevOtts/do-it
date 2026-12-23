# CP-04 adversarial review: closure scanners (do-it 1.3.0, RTG)

Reviewer: cp04 adversarial (built none of this). Tree `rtg/1.3-int` @ fd9a281, read-only. Date 2026-12-18.

## Verdict: FAIL

The A22 comment exemption (`dropLineComments` / `LINE_COMMENT_RE`, the same regex in jest and vitest) fails open.
Six forms hide a real load from the scan. Each was proven with the real runner through `gate run` (queued under
label `cp04`): run 1 FRESH PASS; the hidden dependency is edited so the spec fails; run 2 prints
`[COMPOSED push: 2/2 files PASS · 2 reused … · 0 ran now]` and exits 0; plain jest or vitest on the same tree reports
`1 failed`. Removing only the comment drop makes every one of them `dynamic = 1` (WIDE), so the exemption is the
cause.

**Decision rule (coordinator's):** there is a fail-open through the comment exemptions. Revert `dropLineComments`
(jest) and the `LINE_COMMENT_RE` pre-pass (vitest) entirely, together with the bare-`require` prose exemption, and
accept 1419 WIDE instead of 1177 on the pilot jest leg. Do not patch the exception list. The root cause is that the
regex's idea of a "line" (`\n`) is not JavaScript's: LS, PS and lone CR are line terminators in JS, and JSX text and
JSX attribute strings can begin a physical line with `//` and then close. Another exception would chase a tokenizer
one edge case at a time. (No fail-open was found through the prose exemption itself, but the rule covers it.)

Separately, four HIGH fail-opens exist that A22 did not cause and that reverting it will not fix (section 2). They are
listed so that the release does not claim "fail closed" without qualification.

## 1. Fail-open through the A22 comment exemption (HIGH)

Fixture: `src/dep.js` = `module.exports = 1;` (edited to `2` between runs), a static control spec, and the spec below.
Real jest = `$DO_IT_REAL_JEST` (jest 29.7.0, ts-jest for `.tsx`). Real vitest = `$DO_IT_REAL_VITEST` on a copy of
`fixtures/vitest-8`. `\u2028` stands for the raw character in the file.

| # | Form (minimal repro) | Runner | Run 2 | Direct runner |
|---|---|---|---|---|
| F1 | `// note\u2028const m = require(name);` (LS ends the comment in JS; the regex line runs to `\n`) | jest | COMPOSED 2/2 PASS, exit 0 | 1 failed |
| F2 | `// note\u2029const m = require(name);` (PS) | jest | COMPOSED 2/2 PASS, exit 0 | 1 failed |
| F3 | `// note\rconst m = require(name);` (lone CR line ending) | jest | COMPOSED 2/2 PASS, exit 0 | 1 failed |
| F4 | `const s = 'a\u2028// b'; const m = require(name);` (LS is legal inside a string since ES2019, so the regex sees a fake line that starts with `//`) | jest | COMPOSED 2/2 PASS, exit 0 | 1 failed |
| F5 | `.tsx`: `const el = <p>` then next line `  // TODO copy </p>; const m = require(name);` (JSX text closes with a tag, not a `{`) | jest + ts-jest | COMPOSED 2/2 PASS, exit 0 | 1 failed |
| F6 | `.tsx`: `const el = <a title="x` then next line `// y" />; const m = require(name);` (JSX attribute strings may span lines) | jest + ts-jest | COMPOSED 2/2 PASS, exit 0 | 1 failed |
| F7 | `// note\u2028const p = import(name);` in `test/hidden.test.ts` | vitest | COMPOSED 2/2 PASS, exit 0 | 1 failed |

Control for F7: the same spec with `const p = import(/* @vite-ignore */ name);` on its own line ran now and FAILed in
run 2. vite's module graph does not record a variable `import()`, so `dynamicHit` carries the whole load and the
comment drop hides it.

Ablation, run on scratch copies of each scanner:

- jest: `closure.cjs` with `dropLineComments` set to the identity gives `dynamicLoads = 1` for F1 to F6; the shipped
  scanner gives 0.
- vitest: `closure.mjs` without the `LINE_COMMENT_RE` replace gives `dynamicHit = true` for F1 to F7; the shipped
  scanner gives `false`.

The "direct runner" column was run outside `gate queue`: 7 short single-file runs, for confirmation only. Every
`gate run` went through `gate queue --label cp04`.

Rows in the table cover the forms the brief asked for, by family: Unicode separators (F1, F2, F4), CR (F3) and JSX
(F5, F6). The other forms tried held (section 3).

## 2. Fail-open not caused by A22 (HIGH; pre-existing; reverting A22 does not fix them)

Under the brief's rule (PASS only if no HIGH fail-open remains), these keep the verdict FAIL even after the A22
revert, until they are fixed or the coordinator rules them out of scope for 1.3.0. That ruling is the lead's to make,
not mine.

| # | Form | Runner | Run 2 | Why the scan misses it |
|---|---|---|---|---|
| G1 | `const m = \u0072equire(name);` (an identifier escape, literally backslash-u in the source) | jest | COMPOSED 2/2 PASS, exit 0 | `\brequire\b` never sees the token |
| G2 | `const m = arguments[2](name);` (jest's module wrapper passes `require` as argument 2) | jest | COMPOSED 2/2 PASS, exit 0 | no `require` token |
| G3 | `const m = module['req' + 'uire'](name);` | jest | COMPOSED 2/2 PASS, exit 0 | A17 covers `module['require']`, not a computed key |
| G4 | pytest: `sqlite3.connect(DB).execute(...)` on a tracked fixture `tests/fx.db` | pytest (pilot venv) | COMPOSED 2/2 PASS, exit 0 | `sqlite3.connect` is not in §4.6-py or `_READ_PREFIXES`; the same holds for `zipfile.ZipFile(p)`, `ConfigParser().read(p)` and `dotenv.load_dotenv()` (read statically, not run) |

G1 to G3 are adversarial, not idiomatic. G4 is idiomatic: an enumerated read-API list cannot be complete. Suggested
handling, which is not part of this checkpoint's decision:

- G1 to G3: count as dynamic any `\u` escape inside an identifier, `arguments[`, and `module[` with a non-literal key.
- G4: either amend the contract to say "fail closed on the listed APIs" or add a catch-all, such as WIDE on any
  string literal that names a tracked repo file.
- Long term, a runtime record of what jest actually loaded (from the module registry, read in the reporter) would close
  the whole loading class for jest, the way vitest's graph does for static imports.

## 3. Forms tried that held (no fail-open)

These were checked statically (`dynamicLoads` and `dynamicHit` on the exact text), not through `gate run`.

Comment exemption, all correctly counted as dynamic:

- a template continuation line `// ${require(name)}`
- `'http://x'` in a string on a line that loads
- a block comment opened mid-line with `// */ require(name)` on the next line
- a `//` line after a backslash-continued string (LF and CRLF)
- a `//` line that itself ends in a backslash, with code on the next line (LF and CRLF)
- a CRLF `// c` line followed by a load on the next line

Prose exemption, all dynamic:

- `require /* c */ (name)`
- `require\n(name)` (ASI)
- `typeof require === 'function'`
- `require:` as a label (`require: for (;;) { break require; }`)
- `require` followed by NBSP and `(` (`\s` matches NBSP)

I found no valid JS/TS where `require` + space + a non-keyword identifier on one line is code. `as`, `satisfies`,
`in` and `instanceof` are excluded.

§4.6 precision:

- I found no read API spelled `glob` + `al…` (by reasoning; not measured).
- That `\bgit ` drops only `digit ` is the contract's claim. I did not re-measure it.
- A spawned git through `execa('git', …)` or `spawn('git', …)` without a `child_process` import misses `\bgit ` both
  before and after A22. This is a pre-existing gap, noted but not run.

pytest memo, within one run:

- NOT ATTEMPTED. A25 says the finish-time re-hash never reads the memo (KEY_DRIFT). I read that and built no mid-run
  mutation.

A17-py loading forms: I read `dynamic_wide` but did not probe it. Only the G4 read-API gap was run.

vitest runtime-only dependencies other than F7 (such as `require` through a CJS dependency that vite externalises):
NOT ATTEMPTED.

Exit status: in every fail-open above, `gate run` exited 0 with a PASS verdict while the file fails. That is the same
finding; there is no separate path.

## 4. Recommendation

1. Revert `dropLineComments` and its call in `dynamicLoads` (jest) and the `LINE_COMMENT_RE` pre-pass in `dynamicHit`
   (vitest). Revert the bare-`require` prose exemption in both (decision rule). Restore A17's sentence "Comments are not
   stripped", and re-measure the pilot jest leg (expected about 1419 WIDE).
2. Add F1 to F7 as REAL regression cases (red on fd9a281), next to T-A1-18.
3. G1 to G4 still hold the verdict at FAIL after the revert. Either fix them, or have the coordinator rule them out of
   scope and qualify the contract. The release notes must not say the closure is fail-closed without that caveat.

Temp repos used: `/private/tmp/claude-501/s/180769505003/scratchpad/cp04/` (deleted). Nothing was written into the
pilot `node_modules` or `.venv` (checked with `find -newer`). The tree's `git status` shows only this file.
