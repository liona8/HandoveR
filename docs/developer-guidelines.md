# Development Guidelines

1. Collect requirements and obtain review before implementation.
2. Ensure concurrency safety and code hardening.
3. Avoid outdated or unnecessary dependencies.
4. Provide debug logging for complex processes.
5. Use decimal arithmetic instead of floating-point arithmetic
   where fractional calculations are required.
6. Work step by step.
7. Provide complete function implementations and exact file locations.
8. Protect sensitive employee and organisational data.
9. Never log credentials or confidential source content.
10. Require explicit human approval before creating handover tasks.

## Backend Jira task creation

- `HandoveR/src/services/jira-task-creation-service.js` owns Jira issue
  creation and creation-state recovery. It does not approve or reject tasks.
- The internal interface is
  `jiraTaskCreationService.createApprovedTask({ caseId, draftId, taskId }, context)`.
  The caller must pass trusted Forge execution context. It must not pass task
  content, project key, approval status, or requester identity as arguments.
- Developer B's approval service must persist the task's explicit
  `status: 'approved'` before calling this interface. The creation service
  reads the stored draft and refuses pending or rejected tasks; it never
  changes approval state.
- Creation maps the stored title to Jira summary, priority to Jira priority,
  and reason, expected deliverable, and supporting evidence to ADF description.
  It creates issue type `Task` in configured project `HDO`.
- Jira calls use `api.asUser()`. The requester must pass
  `authorizeRovoRequester` and its configured requester allowlist, and Jira
  separately enforces that user's Create Issues permission in HDO. The Forge
  manifest must retain `read:jira-work` and include `write:jira-work`.
- A per-task KVS creation record is claimed with `FAIL_IF_EXISTS`, separate
  from approval status. It records `creating`, `created`, `uncertain`, or
  `failed`, attempt and requester metadata, the marker, issue key, timestamps,
  and a safe error code. This per-task record is keyed by case, draft, and task
  so simultaneous creations cannot overwrite other draft updates. Draft
  retrieval overlays its created issue key onto the task response.
- The issue description contains a stable application-generated marker.
  Stale claims and ambiguous outcomes are reconciled by searching HDO for the
  marker before any further create attempt. If reconciliation cannot establish
  the outcome, state remains uncertain; the service never automatically
  resubmits an ambiguous POST. Jira and KVS do not share an atomic transaction,
  so this is duplicate prevention with reconciliation, not an exactly-once
  guarantee. Definitive failed records also block automatic resubmission and
  require explicit operational recovery.
- Stable errors include `UNAUTHORIZED`, `DRAFT_NOT_FOUND`, `TASK_NOT_FOUND`,
  `TASK_NOT_APPROVED`, `INVALID_PRIORITY`, `JIRA_PERMISSION_DENIED`,
  `INVALID_PROJECT`, `JIRA_VALIDATION_FAILED`, `JIRA_RATE_LIMITED`,
  `JIRA_SERVER_ERROR`, `JIRA_OUTCOME_UNCERTAIN`, `CREATION_FAILED`,
  `CREATION_IN_PROGRESS`, `CREATION_UNCERTAIN`, and KVS failure codes.
  Logs must not contain account IDs, task content, or full Jira responses.
- Backend creation tests are in
  `HandoveR/test/jira-task-creation.test.mjs`. Run `npm test` for the full
  suite and `npm run lint` for the configured source lint.
- No additional environment variables are required. Project key remains
  configured as `HDO` in `src/config.js`.
