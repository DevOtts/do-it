---
name: doc
description: >-
  Run only doc-it, the documentation companion of the do-it family: which doc may be trusted, is an archived
  program really closed, which docs expired, is this checkout behind. Use when the user types "/do-it:doc" or asks
  do-it to check the docs.
author: DevOtts
author_url: https://github.com/DevOtts
---

# /do-it:doc

This is the entry for **doc-it**. It is not a lifecycle stage: plan-it, review-it and conclude-it call its checks during their own stages, and the user can call it at any time.

1. Invoke the companion skill `doc-it:doc-it` with the Skill tool, by that fully qualified name only. Never invoke the bare name `doc-it`: other skills (user skills, claude.ai skills) can share it, and the host then refuses it as ambiguous. Pass the user's arguments through unchanged.
2. If `doc-it:doc-it` is not available, say the companion is not installed and do not run its checks from memory. doc-it is a dependency of do-it. Install it with `/plugin install doc-it@devotts`.
3. Do not start a full do-it run. Report the findings as they are; the checks never fix anything.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
