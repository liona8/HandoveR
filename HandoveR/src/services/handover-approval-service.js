
import { kvs } from '@forge/kvs';
import { randomUUID } from 'node:crypto';

import { DEFAULT_DEMO_CASE } from '../config.js';
import { offboardingCaseService } from './offboarding-case-service.js';

import {
    authorizeRovoRequester,
    rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';

import {
    validateHandoverTasks,
} from './handover-draft-service.js';

// Only these human decisions are supported.
const VALID_DECISIONS = new Set([
    'approve',
    'reject',
]);

// Restrict identifiers before constructing storage keys.
const validId = (value) =>
    typeof value === 'string'
    && /^[A-Za-z0-9_-]{1,100}$/.test(value);

// Return safe errors without exposing internal details.
const failure = (code, error) => ({
    success: false,
    code,
    error,
});

/**
 * Creates the human approval service.
 *
 * Dependencies can be replaced with mocks during testing.
 * This service records decisions only.
 * It does not create Jira issues.
 */
export const createHandoverApprovalService = ({
    store = kvs,
    caseService = offboardingCaseService,
    authorize = authorizeRovoRequester,
    generateId = randomUUID,
    now = () => new Date().toISOString(),
} = {}) => {

    const reviewTask = async (payload, context) => {

        // 1. Verify the requester using trusted Forge context.
        const authorization = authorize(context);

        if (!authorization.authorized) {
            return rovoUnauthorizedResponse();
        }

        const requesterAccountId =
            authorization.requesterAccountId;

        const {
            caseId,
            draftId,
            taskId,
            decision,
        } = payload ?? {};

        // 2. Validate the requested case.
        if (caseId !== DEFAULT_DEMO_CASE.caseId) {
            return failure(
                'INVALID_CASE',
                'Invalid offboarding case.'
            );
        }

        // 3. Validate draft and task identifiers.
        if (!validId(draftId) || !validId(taskId)) {
            return failure(
                'INVALID_IDENTIFIER',
                'Invalid draft or task identifier.'
            );
        }

        // 4. Validate the human decision.
        if (!VALID_DECISIONS.has(decision)) {
            return failure(
                'INVALID_DECISION',
                'Select approve or reject.'
            );
        }

        const draftKey =
            `handover-draft:${caseId}:${draftId}`;

        const lockKey =
            `handover-review-lock:${caseId}:${draftId}`;

        const lockId = generateId();

        let lockAcquired = false;
        let retainLock = false;

        try {
            // 5. Verify that the offboarding case is active.
            const caseRecord =
                await caseService.getDemoCase();

            if (
                caseRecord?.caseId !== caseId
                || caseRecord.status !== 'active'
                || caseRecord.isDemoMapping !== true
            ) {
                return failure(
                    'CASE_UNAVAILABLE',
                    'The offboarding case is unavailable.'
                );
            }

            // 6. Acquire an exclusive draft-level lock.
            // Different tasks may belong to the same draft.
            // Locking the whole draft prevents lost updates.
            try {
                await store.set(
                    lockKey,
                    {
                        lockId,
                        acquiredAt: now(),
                    },
                    {
                        keyPolicy: 'FAIL_IF_EXISTS',
                    }
                );

                lockAcquired = true;

            } catch {
                return failure(
                    'REVIEW_LOCK_UNAVAILABLE',
                    'This draft cannot be locked for review. '
                    + 'Refresh and try again.'
                );
            }

            // 7. Retrieve the latest stored draft after locking.
            const draft = await store.get(draftKey);

            if (!draft) {
                return failure(
                    'DRAFT_NOT_FOUND',
                    'The handover draft was not found.'
                );
            }

            // 8. Verify the stored draft structure.
            if (
                draft.caseId !== caseId
                || draft.draftId !== draftId
                || draft.requiresHumanApproval !== true
                || !Array.isArray(draft.tasks)
                || draft.tasks.length === 0
                || draft.tasks.length > 10
            ) {
                return failure(
                    'INVALID_DRAFT_RECORD',
                    'The stored draft could not be validated.'
                );
            }

            // Ensure exactly one matching task exists.
            const matchingTasks = draft.tasks.filter(
                (task) => task?.taskId === taskId
            );

            if (matchingTasks.length !== 1) {
                return failure(
                    'TASK_NOT_FOUND',
                    'The handover task could not be identified.'
                );
            }

            const task = matchingTasks[0];

            // 9. Only pending tasks can receive a decision.
            if (
                task.status !== 'pending_approval'
                || task.jiraIssueKey !== null
            ) {
                return failure(
                    'TASK_ALREADY_REVIEWED',
                    'This task is no longer pending approval.'
                );
            }

            // 10. Revalidate the stored recommendation.
            // Do not accept replacement task content from UI.
            const validation = validateHandoverTasks([
                {
                    title: task.title,
                    priority: task.priority,
                    reason: task.reason,
                    expectedDeliverable:
                        task.expectedDeliverable,
                    supportingEvidence:
                        task.supportingEvidence,
                },
            ]);

            if (!validation.success) {
                return failure(
                    'INVALID_TASK_RECORD',
                    'The stored task could not be validated.'
                );
            }

            // 11. Determine the new task status.
            const newStatus = decision === 'approve'
                ? 'approved'
                : 'rejected';

            const reviewedAt = now();

            // 12. Record the human decision and audit data.
            const updatedTask = {
                ...task,
                status: newStatus,
                reviewedBy: requesterAccountId,
                reviewedAt,
                reviewDecision: decision,
            };

            const updatedDraft = {
                ...draft,
                tasks: draft.tasks.map((existingTask) =>
                    existingTask?.taskId === taskId
                        ? updatedTask
                        : existingTask
                ),
            };

            // 13. Persist the updated draft.
            // If the outcome is uncertain, retain the lock
            // to prevent another reviewer overwriting it.
            retainLock = true;

            await store.set(
                draftKey,
                updatedDraft,
                {
                    keyPolicy: 'OVERRIDE',
                }
            );

            retainLock = false;

            // 14. Return only safe response fields.
            return {
                success: true,
                caseId,
                draftId,
                taskId,
                status: newStatus,
                reviewedAt,
                jiraIssueKey: null,
                requiresHumanApproval: true,
                message: decision === 'approve'
                    ? 'Handover task approved.'
                    : 'Handover task rejected.',
            };

        } catch {
            return failure(
                retainLock
                    ? 'REVIEW_OUTCOME_UNCERTAIN'
                    : 'TASK_REVIEW_FAILED',
                retainLock
                    ? 'The review outcome requires reconciliation.'
                    : 'Unable to review the handover task.'
            );

        } finally {
            // 15. Release the lock after a known outcome.
            // Never release a lock that was not acquired.
            if (lockAcquired && !retainLock) {
                try {
                    await store.delete(lockKey);
                } catch {
                    // Fail closed if lock cleanup fails.
                    // Manual reconciliation may be required.
                }
            }
        }
    };

    return {
        reviewTask,
    };
};

export const handoverApprovalService =
    createHandoverApprovalService();
