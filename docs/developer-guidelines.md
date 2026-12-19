# Development Guidelines

1. Collect requirements and obtain review before implementation.
2. Ensure concurrency safety and code hardening.
3. Avoid outdated or unnecessary dependencies.
4. Provide debug logging for complex processes.
5. Use decimal arithmetic instead of floating-point arithmetic where fractional calculations are required.
6. Work step by step.
7. Provide complete function implementations and exact file locations.
8. Protect sensitive employee and organisational data.
9. Never log credentials or confidential source content.
10. Require explicit human approval before creating handover tasks.
11. Preserve ownership boundaries between backend task creation and the human approval workflow.
12. Never automatically retry an ambiguous Jira creation request.

## Backend Jira task creation

### Ownership and responsibilities

- `HandoveR/src/services/jira-task-creation-service.js` owns Jira issue creation and creation-state recovery. It does not approve or reject tasks.
- Developer A owns the backend Jira task creation service, Jira permission handling, duplicate prevention, recovery logic, error handling, and backend tests.
- Developer B owns the human approval/rejection workflow, approval state transitions, audit records, Approve/Reject UI, and dashboard integration.
- Developer A must not implement or modify Developer B's approval/rejection workflow or frontend/dashboard UI unless explicitly agreed.

### Creation interface

- The internal interface is:

  `jiraTaskCreationService.createApprovedTask({ caseId, draftId, taskId }, context)`

- The caller must pass trusted Forge execution context.
- It must not pass task content, project key, approval status, or requester identity as arguments.
- Developer B's approval service must persist the task's explicit `status: 'approved'` before calling this interface.
- The creation service reads the stored draft and refuses pending or rejected tasks. It never changes approval state.
- The service must recheck that the task remains approved immediately before sending the Jira creation request.

### Jira issue creation

- Creation maps the stored title to Jira summary, priority to Jira priority, and reason, expected deliverable, and supporting evidence to ADF description.
- It creates issue type `Task` in configured project `HDO`.
- Jira calls use `api.asUser()`.
- The requester must pass `authorizeRovoRequester` and its configured requester allowlist.
- Jira separately enforces that user's Create Issues permission in HDO.
- The Forge manifest must retain `read:jira-work` and include `write:jira-work`.

### Creation-state tracking and duplicate prevention

- A per-task KVS creation record is claimed with `FAIL_IF_EXISTS`, separate from approval status.
- The tracking record uses the `jira-task-tracking` KVS entity and records:
  - `creating`, `created`, `uncertain`, or `failed` status.
  - Attempt ID and requester metadata.
  - Stable Jira creation marker.
  - Jira issue key, where available.
  - Request and completion timestamps.
  - Safe error code.
- Tracking records are keyed by case, draft, and task so simultaneous creations cannot overwrite other draft updates.
- Draft retrieval overlays its created issue key onto the task response.
- The issue description contains a stable application-generated marker.
- Stale claims and ambiguous outcomes must be reconciled by searching HDO for the marker before any further create attempt.
- If reconciliation cannot establish the outcome, state remains uncertain. The service must never automatically resubmit an ambiguous POST.
- Jira and KVS do not share an atomic transaction. This is duplicate prevention with reconciliation, not an exactly-once guarantee.
- Definitive failed records block automatic resubmission and require explicit operational recovery.

### Failed creation recovery

- Recovery is implemented in `HandoveR/src/services/jira-task-creation-service.js`.
- The internal recovery interface is:

  `jiraTaskCreationService.recoverFailedTaskCreation({ caseId, draftId, taskId }, context)`

- Recovery is a separate administrator/developer operation. It must not be triggered automatically by a normal approval request.
- Recovery authorization uses `authorizeRecoveryRequester` and the separate `AUTHORIZED_RECOVERY_ACCOUNT_IDS` allowlist.
- Do not treat every authorized Rovo requester as an administrator or recovery operator.
- Recovery must verify:
  1. The trusted requester is authorized for recovery.
  2. The demo offboarding case exists, remains active, and has the expected demo mapping.
  3. The tracking record exists and has `status: 'failed'`.
  4. The failure code is explicitly recoverable.
  5. The original draft and task still exist.
  6. The task remains explicitly approved.
  7. The task does not already contain a Jira issue key.
  8. Jira reconciliation can establish whether the issue already exists.

- Only these definite Jira failures may be recovered:
  - `JIRA_PERMISSION_DENIED`
  - `JIRA_VALIDATION_FAILED`

- Recovery must not reset uncertain records, network/server failures, approval recheck failures, or other unsupported error states.
- If Jira finds exactly one matching marker, conditionally update the tracking record to `created` and persist the Jira issue key.
- If Jira conclusively confirms that no matching issue exists, conditionally delete the failed tracking record so a later explicit creation request can claim it again.
- If Jira search is unavailable, ambiguous, or inconclusive, recovery must stop without modifying the tracking record.
- Use KVS entity conditional transactions with both the expected status and attempt ID to prevent recovery from modifying a newer tracking attempt.
- Verify the resulting tracking state after a conditional update or deletion.
- Do not use an unconditional delete or overwrite for recovery.
- Recovery must never change the task's approval status or create a Jira issue itself.

### Authorization and configuration

- `AUTHORIZED_REQUESTER_ACCOUNT_IDS` controls who may request normal Jira task creation.
- `AUTHORIZED_RECOVERY_ACCOUNT_IDS` controls who may perform failed creation recovery.
- Both variables use comma- or newline-separated Atlassian account IDs.
- Keep the two allowlists separate.
- Authorization must use trusted Forge execution context. Never trust requester identity supplied in user-controlled arguments.
- Project key remains configured as `HDO` in `src/config.js`.
- No additional Jira permission scope is required specifically for recovery; the existing `storage:app` scope supports KVS tracking operations.

### Error handling and logging

- Stable errors include:
  - `UNAUTHORIZED`
  - `INVALID_TASK_REFERENCE`
  - `DRAFT_NOT_FOUND`
  - `TASK_NOT_FOUND`
  - `TASK_NOT_APPROVED`
  - `INVALID_PRIORITY`
  - `JIRA_PERMISSION_DENIED`
  - `INVALID_PROJECT`
  - `JIRA_VALIDATION_FAILED`
  - `JIRA_RATE_LIMITED`
  - `JIRA_SERVER_ERROR`
  - `JIRA_OUTCOME_UNCERTAIN`
  - `CREATION_FAILED`
  - `CREATION_IN_PROGRESS`
  - `CREATION_UNCERTAIN`
  - `RECOVERY_NOT_ALLOWED`
  - `RECOVERY_BLOCKED`
  - KVS and case verification failure codes.
- Logs must not contain account IDs, task content, confidential employee information, credentials, or full Jira responses.
- Log safe event names, attempt identifiers, and non-sensitive error codes where appropriate.
- Do not expose internal Jira responses or confidential data in user-facing error messages.

### Testing and validation

- Backend creation and recovery tests are in:

  `HandoveR/test/jira-task-creation.test.mjs`

- Run the full test suite:

  `npm test`

- Run configured source lint:

  `npm run lint`

- Check patch formatting:

  `git diff --check`

- Recovery tests must cover:
  - Unauthorized recovery requesters.
  - Recovery of definite permission failures.
  - Recovery of definite validation failures.
  - Refusal to recover uncertain or unsupported failure states.
  - Reconciliation of an existing Jira issue without deleting its tracking record.
  - Jira search unavailable or inconclusive.
  - Conditional transaction failures and tracking read-back verification.
  - Preservation of tracking records when recovery cannot be confirmed.

- Test mocks must simulate the entity tracking store and conditional transaction behavior. Do not weaken production safeguards just to make tests pass.
- Do not claim tests, lint, deployment, or live Jira operations succeeded unless they have actually been run and verified.