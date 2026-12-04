---
name: pig-appscript-git
description: Implement, review, and deliver changes in Piggy Duo. Use for app behavior, Google Sheets synchronization, Apps Script maintenance, reliability, UI, or Git delivery.
metadata:
  short-description: Piggy Duo app and release workflow
---

# Piggy Duo project workflow

Use this skill for work in this repository. Start by reading `AGENTS.md`, this file, and the relevant source. Preserve the user's existing behavior and data rules unless their request changes them.

## Project invariants

- Google Sheets is the shared source of truth for the online app. LocalStorage is a display cache, not a second authoritative database.
- When offline, the app is read-only. Do not queue or replay mutations from local storage when connectivity returns.
- A data mutation is successful only after the remote endpoint confirms its write. On failure, keep the last confirmed state visible, show a clear error, and do not imply the action succeeded.
- Protect shared data from stale-device writes, reset resurrection, and duplicate actions. Inspect pull/merge/write/verify paths for any task that touches synchronization or persistence.
- `google-apps-script/Code.gs` is the canonical Apps Script source. Any frontend code-copy UI and generated Apps Script documentation must match it.

## Workflow

### 1. Understand the task and working tree

- Inspect the current branch, remote, `git status`, and relevant files before editing.
- Read nearby code and follow existing architecture: UI should use the repository interface; domain logic should stay in domain/action modules; persistence belongs in the repository or Apps Script layer.
- Separate the user's requested change from unrelated existing modifications. Do not overwrite or stage unrelated work.
- For bug reports, trace the full path from UI action through domain rules, repository, network request, Apps Script, and sheet/readback as applicable.

### 2. Implement and verify

- Make the smallest complete change that satisfies the request and preserves adjacent behavior.
- For synchronization work, review online/offline behavior, missing endpoint behavior, failed GET/POST behavior, merge semantics, UI optimistic state, and whether success is shown only after remote confirmation.
- For Apps Script changes, compare the canonical file with all copies or generated docs. Keep one canonical source and regenerate derived docs using the repository script where available.
- Run relevant verification. For application code, run typecheck/build when practical; run focused tests when the user asks to verify or the change warrants them. Report pre-existing warnings/failures separately.
- Inspect `git diff --check`, the final diff, and status before delivery.

### 3. Decide whether Apps Script replacement is needed

- Determine whether `google-apps-script/Code.gs` behavior changed in this task. A refactor, formatting-only change, or frontend-only change does not by itself require redeploying the live Apps Script.
- If backend behavior changed, tell the user explicitly that the running Web App will not update from a Git push. Provide these steps:
  1. Open the connected Google Sheet and choose **Extensions → Apps Script**.
  2. Replace the contents of `Code.gs` with the repository's canonical `google-apps-script/Code.gs` (preserve any per-sheet IDs/secrets that must be configured).
  3. Save, then open **Deploy → Manage deployments**, edit the Web App deployment, select **New version**, and deploy.
  4. Return to the app and refresh/pull from Sheets.
- If only client code changed, state that Apps Script redeployment is not needed. Never claim to have edited or deployed the user's live Apps Script unless that action was actually performed through an authorized connected tool.

### 4. Git delivery

- The user has asked for completed Piggy Duo changes to be pushed without asking again. After finishing and verifying the requested task, commit and push task-owned changes to the current intended branch and configured remote.
- Before committing, inspect branch, remotes, status, and diff. Stage only files created or changed for this task; preserve unrelated user modifications.
- Never force-push, discard changes, or silently change the remote/branch. If the normal push is rejected or destination is ambiguous, stop and explain the blocker.
- Include the commit hash, destination branch/remote, verification results, and whether Apps Script redeployment is needed in the Vietnamese completion summary.

### 5. Maintain this skill after every task

- At the end of every completed task in this repository, review this document and update its **Task update log** with the client-local date and a concise note on what the task taught or changed in the workflow. If it revealed a durable invariant or failure mode, update the relevant section too.
- Keep the log newest-first and limited to the latest 8 entries; remove older entries so the skill remains useful. Do not record secrets, personal data, or verbose task details.
- Include the skill-document update in the same task commit/push. If the implementation is blocked before completion, update the log only when a durable finding has been established and clearly report the incomplete work.

## Task update log

- 2026-12-04 — Redesigned Chance & Fortune summaries in `MonthSummaryCard` and `ChancePage` into lightweight gender-tinted pastel pills matching Piggy Duo's native UI; UI-only change requires no Apps Script redeployment.
- 2026-12-04 — Added automatic recovery of `contributionBonus` and `usedDate` in `recoverMissingReveals` (and preservation in `mergeStates`) for pre-upgrade used multiplier cards using activity/notification logs with a safe reveal-amount fallback; client-only change requires no Apps Script redeployment.
- 2026-12-04 — Unified Chance & Fortune breakdowns into aligned 2-column per-person cards on `MonthSummaryCard` and `ChancePage` using consistent color cues (green = decrease, rose/violet = increase); UI-only change requires no Apps Script redeployment.
- 2026-12-04 — Separated `fortuneIncrease` (including `contributionBonus`) for UI display from legacy `fortuneBonus` (`appliedBonus`) in `getMonthlyAdjustments` so Home and Chance summaries show Fortune gains without double-counting confirmed month totals; client-only change requires no Apps Script redeployment.
- 2026-12-03 — Added an ephemeral "Đang gửi…" chat bubble in `CoupleChatDrawer` during remote confirmation, clearing and restoring unsent input on failure without mutating confirmed `state.messages`; UI-only change requires no Apps Script redeployment.
- 2026-12-03 — Aligned the Chance/Fortune unit test with 2/2 pending confirmation and bidirectional Chance transfers, bringing the test suite to 19/19 passing; test-only updates do not require Apps Script redeployment.
- 2026-12-03 — Excluded Chance transfers and Fortune multiplier `contributionBonus` from `monthRevealed` using `chanceEvents` & `fortuneCards` rather than extra fields on `Reveal`, because `Code.gs` reconciles `DailyReveals` rows back into `state.reveals` on `doGet`.
- 2026-12-03 — Grouped Fortune multiplier cards into one equal card-type slot with weighted tier rolls and deterministic `rand` injection for domain draw helpers and unit tests; domain-only card probability updates do not require Apps Script redeployment.
