---
name: conclude
description: >-
  Run only the conclude-it stage of the do-it lifecycle: close the session, shipping first if it shipped. Use when the user types "/do-it:conclude" or asks
  do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# /do-it:conclude

This is the stage entry for **conclude-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `conclude-it:conclude-it` with the Skill tool, by that fully qualified name only. Never invoke the bare name `conclude-it`: other skills (user skills, claude.ai skills) can share it, and the host then refuses it as ambiguous. Pass the user's arguments through unchanged.
2. If `conclude-it:conclude-it` is not available, say the companion is not installed and do not run the stage from memory. conclude-it is a dependency of do-it. Install it with `/plugin install conclude-it@devotts`.
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
