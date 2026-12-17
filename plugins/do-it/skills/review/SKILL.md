---
name: review
description: >-
  Run only the review-it stage of the do-it lifecycle: review a change or a delivery and loop on fixes. Use when the user types "/do-it:review" or asks
  do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# /do-it:review

This is the stage entry for **review-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `review-it:review-it` with the Skill tool, by that fully qualified name only. Never invoke the bare name `review-it`: other skills (user skills, claude.ai skills) can share it, and the host then refuses it as ambiguous. Pass the user's arguments through unchanged.
2. If `review-it:review-it` is not available, say the companion is not installed and do not run the stage from memory. review-it is a dependency of do-it. Install it with `/plugin install review-it@devotts`.
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
