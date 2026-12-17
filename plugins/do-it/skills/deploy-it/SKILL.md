---
name: deploy-it
description: >-
  Run only the deploy-it stage of the do-it lifecycle: deploy a verified change and prove it in prod. Use when the user
  types "/do-it:deploy-it" or asks do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# do-it: deploy-it

This is the stage entry for **deploy-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `deploy-it` (in Claude Code it is `deploy-it:deploy-it`). Pass the user's arguments through unchanged.
2. If the companion is not installed, say so and offer `do-it doctor --install`. Do not run the stage from memory.
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
