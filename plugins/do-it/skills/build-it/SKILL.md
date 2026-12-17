---
name: build-it
description: >-
  Run only the build-it stage of the do-it lifecycle: build a planned goal to its Definition of Done. Use when the user
  types "/do-it:build-it" or asks do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# do-it: build-it

This is the stage entry for **build-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `build-it` (in Claude Code it is `build-it:build-it`). Pass the user's arguments through unchanged.
2. If the companion is not installed, say so and offer `do-it doctor --install`. Do not run the stage from memory.
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
