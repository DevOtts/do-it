---
name: build
description: >-
  Run only the build-it stage of the do-it lifecycle: build a planned goal to its Definition of Done. Use when the user types "/do-it:build" or asks
  do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# /do-it:build

This is the stage entry for **build-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `build-it:build-it` with the Skill tool, by that fully qualified name only. Never invoke the bare name `build-it`: other skills (user skills, claude.ai skills) can share it, and the host then refuses it as ambiguous. Pass the user's arguments through unchanged.
2. If `build-it:build-it` is not available, say the companion is not installed and do not run the stage from memory. build-it is a dependency of do-it. Install it with `/plugin install build-it@devotts`.
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
