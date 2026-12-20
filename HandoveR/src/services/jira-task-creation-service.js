import api, { route } from '@forge/api';
import { kvs, Filter, FilterConditions } from '@forge/kvs';
import { offboardingCaseService } from './offboarding-case-service.js';
import { randomUUID } from 'node:crypto';
import { getRuntimeConfig } from '../config.js';
import { authorizeRovoRequester, authorizeRecoveryRequester } from '../utils/rovo-authorization.js';
import { logger } from '../utils/logger.js';

const ISSUE_TYPE = 'Task';
const PRIORITIES = new Set(['High', 'Medium', 'Low']);
const TRACKING_PREFIX = 'jira-task-creation';
const MARKER_PREFIX = 'HANDOVER-CREATION';
const STALE_CLAIM_MS = 60_000;

const resultError = (code, error, status) => ({
  success: false,
  status: code,
  code,
  error,
  ...(status ? { httpStatus: status } : {}),
});

const makeAdfDescription = (task, marker) => ({
  version: 1,
  type: 'doc',
  content: [
    ['Reason', task.reason],
    ['Expected deliverable', task.expectedDeliverable],
    ['Supporting evidence', task.supportingEvidence],
  ].flatMap(([heading, value]) => [
    { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: heading }] },
    { type: 'paragraph', content: [{ type: 'text', text: value }] },
  ]).concat([
    { type: 'paragraph', content: [{ type: 'text', text: `${MARKER_PREFIX}:${marker}` }] },
  ]),
});

const validId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);

/**
 * Creates Jira issues only for tasks whose stored status is already approved.
 * The approval workflow owns status transitions; this service only reads them.
 */
export const createJiraTaskCreationService = ({
  store = kvs,
  trackingStore = kvs.entity('jira-task-tracking'),
  transact = () => kvs.transact(),
  caseService = offboardingCaseService,
  jiraClient = () => api.asUser(),
  authorize = authorizeRovoRequester,
  authorizeRecovery = authorizeRecoveryRequester,
  projectKey = () => getRuntimeConfig().projectKey,
  generateId = randomUUID,
  now = () => new Date().toISOString(),
  log = logger,
} = {}) => {
  const readDraft = async (caseId, draftId) => store.get(`handover-draft:${caseId}:${draftId}`);
  const trackingKey = (caseId, draftId, taskId) => `${TRACKING_PREFIX}:${caseId}:${draftId}:${taskId}`;

  // Legacy records are immutable: never create again when one exists.
  const readTracking = async (key) => {
    const legacy = await store.get(key);
    const current = await trackingStore.get(key);
    if (legacy && current) throw new Error('TRACKING_CONFLICT');
    return { tracking: current || legacy, legacy: Boolean(legacy) };
  };

  const findIssueByMarker = async (marker) => {
    const jql = `project = ${projectKey()} AND text ~ "${MARKER_PREFIX}:${marker}"`;
    let response;
    try {
      response = await jiraClient().requestJira(
        route`/rest/api/3/search/jql`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            jql,
            maxResults: 10,
            fields: ['summary', 'description'],
          }),
        }
      );
    } catch {
      return { status: 'unavailable' };
    }

    if (!response.ok) {
      return { status: 'unavailable' };
    }

    let page;
    try {
      page = await response.json();
    } catch {
      return { status: 'unavailable' };
    }

    if (!Array.isArray(page?.issues) || page.nextPageToken || page.isLast === false) return { status: 'unavailable' };
    const matches = page.issues.filter((issue) =>
      JSON.stringify(issue.fields?.description || '')
        .includes(`${MARKER_PREFIX}:${marker}`)
    );

    if (matches.length === 0) {
      return { status: 'not_found' };
    }

    if (matches.length !== 1 || !/^HDO-[1-9]\d*$/.test(matches[0].key)) {
      return { status: 'ambiguous' };
    }

    return {
      status: 'found',
      issueKey: matches[0].key,
    };
  };

  const createApprovedTask = async ({ caseId, draftId, taskId } = {}, context) => {
    const authorization = authorize(context);
    if (!authorization.authorized) return resultError('UNAUTHORIZED', 'You are not authorised to create Jira tasks.');
    if (![caseId, draftId, taskId].every(validId)) return resultError('INVALID_TASK_REFERENCE', 'A valid case, draft, and task reference is required.');
    let offboardingCase;
    try {
      offboardingCase = await caseService.getDemoCase();
    } catch {
      return resultError('CASE_READ_FAILED', 'Unable to verify the offboarding case.');
    }

    if (
      !offboardingCase
      || offboardingCase.caseId !== caseId
      || offboardingCase.status !== 'active'
      || offboardingCase.isDemoMapping !== true
    ) {
      return resultError('CASE_NOT_ACTIVE', 'The offboarding case is not active or is not a valid demo case.');
    }

    let draft;
    try {
      draft = await readDraft(caseId, draftId);
    } catch {
      return resultError('KVS_READ_FAILED', 'Unable to read the stored handover draft.');
    }
    if (!draft || draft.caseId !== caseId || draft.draftId !== draftId) return resultError('DRAFT_NOT_FOUND', 'The handover draft was not found.');
    let task = Array.isArray(draft.tasks) ? draft.tasks.find((entry) => entry.taskId === taskId) : null;
    if (!task) return resultError('TASK_NOT_FOUND', 'The handover task was not found.');
    if (task.status !== 'approved') return resultError('TASK_NOT_APPROVED', 'Only an approved handover task can be created in Jira.');
    if (!task.title || !task.reason || !task.expectedDeliverable || !task.supportingEvidence) return resultError('INVALID_TASK', 'The approved task is missing required Jira fields.');
    if (!PRIORITIES.has(task.priority)) return resultError('INVALID_PRIORITY', 'The approved task priority is not supported.');
    if (projectKey() !== 'HDO') return resultError('INVALID_PROJECT', 'Jira task creation is restricted to project HDO.');
    if (task.jiraIssueKey) return { success: true, status: 'created', issueKey: task.jiraIssueKey, alreadyCreated: true };

    const key = trackingKey(caseId, draftId, taskId);
    let tracking, legacy;
    try {
      ({ tracking, legacy } = await readTracking(key));
    } catch {
      return resultError('KVS_READ_FAILED', 'Unable to check Jira task creation state.');
    }
    if (tracking?.status === 'created' && tracking.jiraIssueKey) {
      return { success: true, status: 'created', issueKey: tracking.jiraIssueKey, alreadyCreated: true };
    }
    if (legacy) return resultError('CREATION_UNCERTAIN', 'Legacy creation record requires administrator review. No new issue was submitted.');
    if (tracking && !['creating', 'uncertain', 'failed'].includes(tracking.status)) return resultError('CREATION_UNCERTAIN', 'Invalid tracking state.');
    if (tracking?.status === 'failed') {
      return resultError('CREATION_FAILED', 'The previous Jira request failed and requires correction before a new creation attempt.');
    }
    const staleClaim = tracking?.status === 'creating'
      && Date.now() - Date.parse(tracking.requestedAt) >= STALE_CLAIM_MS;
    if (tracking?.status === 'creating' && !staleClaim) {
      return resultError('CREATION_IN_PROGRESS', 'Another request is creating this Jira task.');
    }
    if (staleClaim || tracking?.status === 'uncertain') {
      try {
        const reconciliation = await findIssueByMarker(tracking.marker);
        if (reconciliation.status === 'found') {
          const reconciledKey = reconciliation.issueKey;
          const completed = { ...tracking, status: 'created', jiraIssueKey: reconciledKey, completedAt: now() };
          await transact().set(key, completed, { entityName: 'jira-task-tracking', conditions: new Filter().and('status', FilterConditions.equalTo(tracking.status)).and('attemptId', FilterConditions.equalTo(tracking.attemptId)) }).execute();
          return { success: true, status: 'created', issueKey: reconciledKey, reconciled: true };
        }
      } catch {
        // A failed reconciliation cannot make a second POST safe.
      }
      return resultError(staleClaim || tracking.status === 'uncertain' ? 'CREATION_UNCERTAIN' : 'CREATION_IN_PROGRESS', 'Jira creation is being reconciled; no duplicate request was submitted.');
    }

    const attemptId = generateId();
    const marker = `${caseId}-${draftId}-${taskId}`;
    const claim = {
      status: 'creating', attemptId, marker, requestedAt: now(),
      requestedBy: authorization.requesterAccountId,
    };
    try {
      await trackingStore.set(key, claim, { keyPolicy: 'FAIL_IF_EXISTS' });
    } catch {
      // FAIL_IF_EXISTS is the cross-invocation claim; inspect the winning state.
      try {
        const { tracking: winner } = await readTracking(key);
        if (winner?.status === 'created' && winner.jiraIssueKey) return { success: true, status: 'created', issueKey: winner.jiraIssueKey, alreadyCreated: true };
        if (!winner) return resultError('KVS_WRITE_FAILED', 'Unable to claim this Jira task for creation.');
      } catch { /* return a safe claim conflict below */ }
      return resultError('CREATION_IN_PROGRESS', 'Another request has claimed this Jira task.');
    }

    // Re-read the approved task immediately before Jira creation.
    let latestDraft;
    try {
      latestDraft = await readDraft(caseId, draftId);
    } catch {
      await trackingStore.set(key, {
        ...claim,
        status: 'failed',
        lastErrorCode: 'APPROVAL_RECHECK_FAILED',
      }, { keyPolicy: 'OVERRIDE' }).catch(() => {});

      return resultError('KVS_READ_FAILED', 'Unable to recheck task approval before Jira creation.');
    }

    const latestTask = Array.isArray(latestDraft?.tasks)
      ? latestDraft.tasks.find((entry) => entry.taskId === taskId)
      : null;

    if (!latestTask || latestTask.status !== 'approved') {
      await trackingStore.set(key, {
        ...claim,
        status: 'failed',
        lastErrorCode: 'TASK_NOT_APPROVED',
      }, { keyPolicy: 'OVERRIDE' }).catch(() => {});

      return resultError('TASK_NOT_APPROVED', 'The task is no longer approved for Jira creation.');
    }

    task = latestTask;

    let response;
    try {
      const configuredProjectKey = projectKey();
      response = await jiraClient().requestJira(route`/rest/api/3/issue`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            project: { key: configuredProjectKey },
            issuetype: { name: ISSUE_TYPE },
            summary: task.title,
            priority: { name: task.priority },
            description: makeAdfDescription(task, marker),
          },
        }),
      });
    } catch (error) {
      const uncertain = { ...claim, status: 'uncertain', lastErrorCode: typeof error?.code === 'string' ? error.code : 'JIRA_NETWORK_ERROR' };
      await trackingStore.set(key, uncertain, { keyPolicy: 'OVERRIDE' }).catch(() => {});
      return resultError('JIRA_OUTCOME_UNCERTAIN', 'Jira creation outcome is unknown and requires reconciliation.');
    }

    if (!response.ok) {
      const status = response.status;
      const code = status === 401 || status === 403 ? 'JIRA_PERMISSION_DENIED'
        : status === 400 ? 'JIRA_VALIDATION_FAILED'
          : status === 429 ? 'JIRA_RATE_LIMITED'
            : status >= 500 ? 'JIRA_SERVER_ERROR' : 'JIRA_API_FAILED';
      if (status >= 500 || status === 429) {
        await trackingStore.set(key, { ...claim, status: 'uncertain', lastErrorCode: code }, { keyPolicy: 'OVERRIDE' }).catch(() => {});
        return { ...resultError('JIRA_OUTCOME_UNCERTAIN', 'Jira may have accepted the request; the task requires reconciliation.', status), jiraErrorCode: code };
      }
      await trackingStore.set(key, { ...claim, status: 'failed', lastErrorCode: code }, { keyPolicy: 'OVERRIDE' }).catch(() => {});
      return resultError(code, status === 400 ? 'Jira rejected the task fields or project configuration.' : 'The current Jira user cannot create issues in project HDO.', status);
    }

    let created;
    try { created = await response.json(); } catch { created = null; }
    if (typeof created?.key !== 'string' || !/^HDO-[1-9]\d*$/.test(created.key)) {
      await trackingStore.set(key, { ...claim, status: 'uncertain', lastErrorCode: 'JIRA_MALFORMED_RESPONSE' }, { keyPolicy: 'OVERRIDE' }).catch(() => {});
      return resultError('JIRA_OUTCOME_UNCERTAIN', 'Jira returned an incomplete result; the task requires reconciliation.');
    }

    const completed = { ...claim, status: 'created', jiraIssueKey: created.key, completedAt: now() };
    try {
      await trackingStore.set(key, completed, { keyPolicy: 'OVERRIDE' });
    } catch {
      log.error('JIRA_TASK_CREATION_TRACKING_FAILED', { attemptId });
      return resultError('CREATION_UNCERTAIN', 'Jira created the issue, but HandoveR could not save its key. Reconciliation is required.');
    }
    return { success: true, status: 'created', issueKey: created.key, attemptId };
  };

  const recoverFailedTaskCreation = async (
    { caseId, draftId, taskId } = {},
    context
  ) => {
    // Recovery requires a separate, trusted administrator allowlist.
    const authorization = authorizeRecovery(context);
    if (!authorization.authorized) {
      return resultError('UNAUTHORIZED', 'You are not authorised to recover Jira task creation.');
    }

    if (![caseId, draftId, taskId].every(validId)) {
      return resultError('INVALID_TASK_REFERENCE', 'A valid case, draft, and task reference is required.');
    }

    // Confirm that the demo case is still active.
    let offboardingCase;
    try {
      offboardingCase = await caseService.getDemoCase();
    } catch {
      return resultError('CASE_READ_FAILED', 'Unable to verify the offboarding case.');
    }

    if (
      !offboardingCase
      || offboardingCase.caseId !== caseId
      || offboardingCase.status !== 'active'
      || offboardingCase.isDemoMapping !== true
    ) {
      return resultError('CASE_NOT_ACTIVE', 'The offboarding case is not active or is not a valid demo case.');
    }

    const key = trackingKey(caseId, draftId, taskId);

    let tracking, legacy;
    try {
      ({ tracking, legacy } = await readTracking(key));
    } catch {
      return resultError('KVS_READ_FAILED', 'Unable to read Jira task creation state.');
    }

    if (legacy) return resultError('RECOVERY_BLOCKED', 'Legacy tracking requires administrator review.');
    if (tracking?.status !== 'failed') {
      return resultError('RECOVERY_NOT_ALLOWED', 'Only failed Jira task creations can be recovered.');
    }

    const recoverableErrors = new Set([
      'JIRA_PERMISSION_DENIED',
      'JIRA_VALIDATION_FAILED',
    ]);

    if (!recoverableErrors.has(tracking.lastErrorCode)) {
      return resultError('RECOVERY_NOT_ALLOWED', 'This failure type cannot be automatically recovered.');
    }

    if (!tracking.marker) {
      return resultError('RECOVERY_BLOCKED', 'The Jira creation marker is missing.');
    }

    // Verify that the original task still exists and remains approved.
    let draft;
    try {
      draft = await readDraft(caseId, draftId);
    } catch {
      return resultError('KVS_READ_FAILED', 'Unable to verify the approved handover task.');
    }

    if (!draft || draft.caseId !== caseId || draft.draftId !== draftId) {
      return resultError('DRAFT_NOT_FOUND', 'The handover draft was not found.');
    }

    const task = Array.isArray(draft.tasks)
      ? draft.tasks.find((entry) => entry.taskId === taskId)
      : null;

    if (!task || task.status !== 'approved') {
      return resultError('TASK_NOT_APPROVED', 'The task must remain approved before recovery.');
    }

    if (task.jiraIssueKey) {
      return resultError('RECOVERY_BLOCKED', 'The task already contains a Jira issue key.');
    }

    // Never reset tracking when Jira cannot establish the outcome.
    let reconciliation;
    try {
      reconciliation = await findIssueByMarker(tracking.marker);
    } catch {
      return resultError('RECOVERY_BLOCKED', 'Unable to verify whether Jira already created the issue.');
    }

    if (reconciliation.status === 'found') {
      const conditions = new Filter()
        .and('status', FilterConditions.equalTo('failed'))
        .and('attemptId', FilterConditions.equalTo(tracking.attemptId));

      try {
        await transact()
          .set(
            key,
            {
              ...tracking,
              status: 'created',
              jiraIssueKey: reconciliation.issueKey,
              completedAt: now(),
            },
            {
              entityName: 'jira-task-tracking',
              conditions,
            }
          )
          .execute();
      } catch {
        return resultError(
          'RECOVERY_BLOCKED',
          'The tracking record changed during recovery. Please check its current state.'
        );
      }

      let updatedTracking;
      try {
        updatedTracking = await trackingStore.get(key);
      } catch {
        return resultError(
          'KVS_READ_FAILED',
          'Unable to verify the updated Jira creation record.'
        );
      }

      if (
        updatedTracking?.status !== 'created' ||
        updatedTracking.attemptId !== tracking.attemptId ||
        updatedTracking.jiraIssueKey !== reconciliation.issueKey
      ) {
        return resultError(
          'RECOVERY_BLOCKED',
          'The tracking record changed during recovery. Please check its current state.'
        );
      }

      return {
        success: true,
        status: 'created',
        issueKey: reconciliation.issueKey,
        reconciled: true,
      };
    }

    if (reconciliation.status !== 'not_found') {
      return resultError('RECOVERY_BLOCKED', 'Jira could not conclusively confirm that no issue exists.');
    }

    const conditions = new Filter()
      .and('status', FilterConditions.equalTo('failed'))
      .and('attemptId', FilterConditions.equalTo(tracking.attemptId));

    try {
      await transact()
        .delete(key, {
          entityName: 'jira-task-tracking',
          conditions,
        })
        .execute();
    } catch {
      return resultError(
        'RECOVERY_BLOCKED',
        'The tracking record changed during recovery. It was not reset.'
      );
    }

    let remainingTracking;
    try {
      remainingTracking = await trackingStore.get(key);
    } catch {
      return resultError(
        'KVS_READ_FAILED',
        'Unable to verify the recovery deletion.'
      );
    }

    if (remainingTracking) {
      return resultError(
        'RECOVERY_BLOCKED',
        'The tracking record still exists. Recovery was not confirmed.'
      );
    }

    return {
      success: true,
      status: 'recovered',
      message: 'The failed creation record was reset. The approved task can now be submitted again.',
    };
  };

  return { createApprovedTask, recoverFailedTaskCreation };
};

export const jiraTaskCreationService = createJiraTaskCreationService();
