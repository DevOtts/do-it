---
name: review-it
description: >-
  Run only the review-it stage of the do-it lifecycle: review a change or a delivery and loop on fixes. Use when the user
  types "/do-it:review-it" or asks do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# do-it: review-it

This is the stage entry for **review-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `review-it` (in Claude Code it is `review-it:review-it`). Pass the user's arguments through unchanged.
2. If the companion is not installed, say so and offer `do-it doctor --install`. Do not run the stage from memory.
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
