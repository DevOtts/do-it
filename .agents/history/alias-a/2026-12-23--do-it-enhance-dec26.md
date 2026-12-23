---
type: Session Card
title: "do-it-enhance-dec26"
description: "do-it 1.3.0 released (resumable test gates, safe resume); private details removed from the public repos' history"
session: do-it-enhance-dec26
alias: alias-a
session_id: 0e216211-0dc3-46df-b903-bc268db5cb82
project: do-it
cwd: <workspace>/do-it
date: 2026-12-23
x-conclude-it-outcome: shipped
tags: [release, do-it-1.3.0, resumable-test-gates, privacy-scrub]
generated: { by: "conclude-it/2.4.1", at: "2026-12-23T03:46:21Z" }
---
**Objective:** ship resumable test gates as do-it 1.3.0 and remove private details from the public repositories and their history.

**Key results**
- do-it 1.3.0 released (PR #36, tag v1.3.0) and checked from the installed plugin: same tree reuses 4 of 4 files, an edit reruns all 4 and the gate fails.
- Six adversarial rounds. Rounds 4 and 5 blocked on stale PASSes; the answer was one whole-tree digest on every key (safe resume). Round 6: release.
- Suites: gates 121/121 on real jest, vitest and pytest; every other suite 0 failures. Memory signals were simulated for the gate suites.
- Reuse between commits is zero by design. Per-test reuse moved to 1.4.
- History of this repo rewritten on every branch and tag; fresh clone scanned clean. Other public repos were done on 2026-12-22.
- Earlier in the session: one-home 1.2.0 and 1.2.1, and the companion migrations.

**Not verified:** a full jest suite run twice; the paid live host tests.

**Files touched**
- core/spine/src/gate-*.mjs, core/gates/: the gates and runner adapters
- docs/implementation/resumable-test-gates/: contract v2.3, reviews, outcome
- tests/catalog/private-names.test.mjs: guard against private names

**Pointers:** docs/implementation/resumable-test-gates/README.md (outcome and next steps), delivery/CONTRACT.md A34

**Next:** 1.3.1 (gate queue waits on memory "warn"), 1.4 (per-test reuse), closing the package board (needs an owner note)
