---
name: pig-appscript-git
description: Maintain Piggy Duo app changes, keep the Google Apps Script source synchronized, tell the user when a redeploy is needed, and deliver task changes to Git.
metadata:
  short-description: Piggy Duo Apps Script and Git workflow
---

# Piggy Duo app workflow

Apply this workflow when changing or reviewing this repository.

## Apps Script

- Treat `google-apps-script/Code.gs` as the canonical Apps Script source. Check whether the task changed its behavior, and check any frontend copy or generated documentation that should match it.
- If backend code changed, clearly tell the user that the Google Sheet's Apps Script must be replaced with the updated source and a new Web App version deployed. Give concise, concrete steps. Do not claim to have deployed the live script.
- If only frontend code changed, say that no Apps Script redeploy is needed. Keep any in-app “copy Apps Script” content synchronized with the canonical file when editing that feature.
- Google Sheets is the shared source of truth. LocalStorage is a display cache; a mutation is not successful until the server confirms the write. Offline use is read-only.

## Git delivery

- The user has asked Codex to push completed Piggy Duo changes without asking again. After completing and checking the task, inspect the current branch, remote, and working tree; commit and push the changes created by the task to the intended current branch.
- Stage only files belonging to the task. Preserve and exclude unrelated pre-existing user changes.
- Never force-push or silently change the target remote or branch. If normal push is rejected or the destination is ambiguous, stop and explain the specific blocker.
- Summarize the implementation, verification, commit hash, push destination, and whether Apps Script redeployment is required, in Vietnamese.

Keep actions scoped to the current request. Do not deploy live Apps Script as part of ordinary Git delivery.
