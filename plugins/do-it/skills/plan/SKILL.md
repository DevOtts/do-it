---
name: plan
description: >-
  Run only the plan-it stage of the do-it lifecycle: turn an idea into a spec set and delivery package. Use when the user types "/do-it:plan" or asks
  do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# /do-it:plan

This is the stage entry for **plan-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `plan-it:plan-it` with the Skill tool, by that fully qualified name only. Never invoke the bare name `plan-it`: other skills (user skills, claude.ai skills) can share it, and the host then refuses it as ambiguous. Pass the user's arguments through unchanged.
2. If `plan-it:plan-it` is not available, say the companion is not installed and do not run the stage from memory. plan-it is a dependency of do-it. Install it with `/plugin install plan-it@devotts`.
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
