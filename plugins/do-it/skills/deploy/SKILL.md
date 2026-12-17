---
name: deploy
description: >-
  Run only the deploy-it stage of the do-it lifecycle: deploy a verified change and prove it in prod. Use when the user types "/do-it:deploy" or asks
  do-it for just this stage.
author: DevOtts
author_url: https://github.com/DevOtts
---

# /do-it:deploy

This is the stage entry for **deploy-it**. The user wants this stage alone, not the whole lifecycle.

1. Invoke the companion skill `deploy-it:deploy-it` with the Skill tool, by that fully qualified name only. Never invoke the bare name `deploy-it`: other skills (user skills, claude.ai skills) can share it, and the host then refuses it as ambiguous. Pass the user's arguments through unchanged.
2. If `deploy-it:deploy-it` is not available, say the companion is not installed and do not run the stage from memory. deploy-it is optional and not in the devotts marketplace. Install it from its own marketplace: `/plugin marketplace add DevOtts/deploy-it`, then `/plugin install deploy-it@devotts-deploy-it` (the repository is private: it needs GitHub access).
3. Do not start a full do-it run. When the stage finishes, offer `/do-it:do-it` for the stages after it.

---
_Authored by [DevOtts](https://github.com/DevOtts)._
