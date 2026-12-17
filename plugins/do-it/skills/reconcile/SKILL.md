---
name: reconcile
description: >-
  Run only the reconcile-it stage of the do-it lifecycle: take stock of drifted branches and worktrees. Use when the user types "/do-it:reconcile" or asks
  do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# /do-it:reconcile

This is the stage entry for **reconcile-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `reconcile-it:reconcile-it` with the Skill tool, by that fully qualified name only. Never invoke the bare name `reconcile-it`: other skills (user skills, claude.ai skills) can share it, and the host then refuses it as ambiguous. Pass the user's arguments through unchanged.
2. If `reconcile-it:reconcile-it` is not available, say the companion is not installed and do not run the stage from memory. reconcile-it is optional and not in the devotts marketplace. Install it from its own marketplace: `/plugin marketplace add DevOtts/reconcile-it`, then `/plugin install reconcile-it@reconcile-it` (the repository is private: it needs GitHub access).
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
