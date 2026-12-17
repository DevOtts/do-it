---
name: reconcile-it
description: >-
  Run only the reconcile-it stage of the do-it lifecycle: take stock of drifted branches and worktrees. Use when the user
  types "/do-it:reconcile-it" or asks do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# do-it: reconcile-it

This is the stage entry for **reconcile-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `reconcile-it` (in Claude Code it is `reconcile-it:reconcile-it`). Pass the user's arguments through unchanged.
2. If the companion is not installed, say so and offer `do-it doctor --install`. Do not run the stage from memory.
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
