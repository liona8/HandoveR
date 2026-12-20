import { kvs, WhereConditions } from '@forge/kvs';
import { createHash, randomUUID } from 'node:crypto';
import {
    DEFAULT_DEMO_CASE,
    isValidAccountId,
} from '../config.js';

import {
    offboardingCaseService,
} from './offboarding-case-service.js';

// Limits protect storage and prevent oversized AI inputs.
const MAX_TASKS = 10;

const VALID_PRIORITIES = new Set([
    'High',
    'Medium',
    'Low',
]);

const VALID_TASK_FIELDS = new Set([
    'title',
    'priority',
    'reason',
    'expectedDeliverable',
    'supportingEvidence',
]);

const validText = (value, maximumLength) =>
    typeof value === 'string'
    && value.trim().length > 0
    && value.length <= maximumLength;

const canonicalText = (value) => value
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const getBatchFingerprint = (tasks) => {
    const canonicalTasks = tasks
        .map((task) => ({
            title: canonicalText(task.title),
            priority: canonicalText(task.priority),
            reason: canonicalText(task.reason),
            expectedDeliverable:
                canonicalText(task.expectedDeliverable),
            supportingEvidence:
                canonicalText(task.supportingEvidence),
        }))
        .sort((first, second) => first.title < second.title ? -1 : first.title > second.title ? 1 : 0);

    return createHash('sha256')
        .update(JSON.stringify(canonicalTasks))
        .digest('hex');
};

const getSaveResponse = (draft, alreadySaved) => ({
    success: true,
    draftId: draft.draftId,
    caseId: draft.caseId,
    status: draft.status,
    taskCount: draft.tasks.length,
    tasks: draft.tasks.map((task) => {
        const safeTask = { ...task };
        delete safeTask.reviewedBy;
        return safeTask;
    }),
    alreadySaved,
    requiresHumanApproval: true,
});

// Return consistent and safe error responses.
const failure = (code, error) => ({
    success: false,
    code,
    error,
});

// Validate untrusted AI-generated recommendations.
export function validateHandoverTasks(tasks) {
    if (
        !Array.isArray(tasks)
        || tasks.length === 0
        || tasks.length > MAX_TASKS
    ) {
        return failure(
            'INVALID_TASK_COUNT',
            'Provide between 1 and 10 handover tasks.'
        );
    }

    const validatedTasks = [];
    const seenTitles = new Set();

    for (const task of tasks) {
        if (
            !task
            || typeof task !== 'object'
            || Array.isArray(task)
        ) {
            return failure(
                'INVALID_TASK',
                'Invalid handover task.'
            );
        }

        // Reject unexpected fields, including approval status,
        // account identifiers and Jira issue creation settings.
        if (
            Object.keys(task).some(
                (key) => !VALID_TASK_FIELDS.has(key)
            )
        ) {
            return failure(
                'INVALID_TASK_FIELDS',
                'Unexpected handover task fields.'
            );
        }

        if (
            !validText(task.title, 200)
            || !VALID_PRIORITIES.has(task.priority)
            || !validText(task.reason, 1500)
            || !validText(task.expectedDeliverable, 1500)
            || !validText(task.supportingEvidence, 1000)
        ) {
            return failure(
                'INVALID_TASK',
                'A handover task contains invalid or missing fields.'
            );
        }

        const title = task.title.trim();

        const normalizedTitle = title
            .replace(/\s+/g, ' ')
            .toLowerCase();

        if (seenTitles.has(normalizedTitle)) {
            return failure(
                'DUPLICATE_TASK',
                'Duplicate handover task titles are not allowed.'
            );
        }

        seenTitles.add(normalizedTitle);

        // Copy only explicitly permitted fields.
        validatedTasks.push({
            title,
            priority: task.priority,
            reason: task.reason.trim(),
            expectedDeliverable:
                task.expectedDeliverable.trim(),
            supportingEvidence:
                task.supportingEvidence.trim(),
        });
    }

    return {
        success: true,
        tasks: validatedTasks,
    };
}

// Create a testable storage service.
export const createHandoverDraftService = ({
    store = kvs,
    trackingStore = store === kvs ? kvs.entity('jira-task-tracking') : store,
    caseService = offboardingCaseService,
    generateId = randomUUID,
    now = () => new Date().toISOString(),
} = {}) => {

    const saveDrafts = async ({
        caseId,
        requesterAccountId,
        tasks,
    } = {}) => {

        // The calling action must obtain this identity
        // from trusted and authorised Forge context.
        if (!isValidAccountId(requesterAccountId)) {
            return failure(
                'UNAUTHORIZED',
                'Unable to verify requester identity.'
            );
        }

        // Restrict this MVP to the fictional demo case.
        if (caseId !== DEFAULT_DEMO_CASE.caseId) {
            return failure(
                'INVALID_CASE',
                'Invalid offboarding case.'
            );
        }

        const validation = validateHandoverTasks(tasks);

        if (!validation.success) {
            return validation;
        }

        try {
            const caseRecord = await caseService.getDemoCase();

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

            const batchFingerprint = getBatchFingerprint(validation.tasks);
            const draftId = `batch-${batchFingerprint}`;
            const createdAt = now();

            const draft = {
                draftId,
                caseId,
                source: 'rovo',
                status: 'pending_approval',
                createdAt,
                createdBy: requesterAccountId,
                batchFingerprint,
                requiresHumanApproval: true,

                tasks: validation.tasks.map((task) => ({
                    ...task,
                    taskId: generateId(),
                    status: 'pending_approval',
                    jiraIssueKey: null,
                })),
            };

            // Prevent accidental replacement of an existing draft.
            const draftKey = `handover-draft:${caseId}:${draftId}`;
            try {
                await store.set(draftKey, draft, {
                    keyPolicy: 'FAIL_IF_EXISTS',
                });
                return getSaveResponse(draft, false);
            } catch {
                // A matching deterministic key means another request saved
                // this batch first. Never replace its task or review history.
                const existing = await store.get(draftKey);
                if (
                    existing?.caseId === caseId
                    && existing.draftId === draftId
                    && existing.batchFingerprint === batchFingerprint
                    && Array.isArray(existing.tasks)
                ) {
                    return getSaveResponse(existing, true);
                }
                throw new Error('DRAFT_STORAGE_FAILED');
            }

        } catch {
            return failure(
                'DRAFT_STORAGE_FAILED',
                'Unable to save handover draft recommendations.'
            );
        }
    };

    // Retrieve saved drafts for an authorised offboarding case.
    const listDrafts = async ({
        caseId,
        requesterAccountId,
        cursor,
    } = {}) => {

        // Identity must come from authorised Forge context.
        if (!isValidAccountId(requesterAccountId)) {
            return failure(
                'UNAUTHORIZED',
                'Unable to verify requester identity.'
            );
        }

        // Restrict retrieval to the supported demo case.
        if (caseId !== DEFAULT_DEMO_CASE.caseId) {
            return failure(
                'INVALID_CASE',
                'Invalid offboarding case.'
            );
        }

        // Validate the optional pagination cursor.
        if (
            cursor !== undefined
            && !validText(cursor, 4096)
        ) {
            return failure(
                'INVALID_CURSOR',
                'Invalid pagination cursor.'
            );
        }

        try {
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

            const prefix = `handover-draft:${caseId}:`;

            // Retrieve only drafts belonging to this case.
            let query = store.query()
                .where(
                    'key',
                    WhereConditions.beginsWith(prefix)
                )
                .limit(10);

            // Retrieve the next page when requested.
            if (cursor !== undefined) {
                query = query.cursor(cursor);
            }

            const result = await query.getMany();

            const drafts = [];

            for (const entry of result.results) {
                const draft = entry.value;

                // Reject unexpected or inconsistent records.
                if (
                    !draft
                    || draft.caseId !== caseId
                    || !validText(draft.draftId, 100)
                    || entry.key !== `${prefix}${draft.draftId}`
                    || !Array.isArray(draft.tasks)
                ) {
                    return failure(
                        'INVALID_DRAFT_RECORD',
                        'A stored draft could not be validated.'
                    );
                }

                // Return only fields required by the UI.
                // Internal requester account IDs are excluded.
                drafts.push({
                    draftId: draft.draftId,
                    caseId: draft.caseId,
                    source: draft.source,
                    status: draft.status,
                    createdAt: draft.createdAt,
                    requiresHumanApproval: true,
                    taskCount: draft.tasks.length,

                    tasks: await Promise.all(draft.tasks.map(async (task) => {
                        // Jira creation state is stored separately per task so
                        // concurrent creations cannot overwrite draft updates.
                        const key = `jira-task-creation:${caseId}:${draft.draftId}:${task.taskId}`;
                        const legacy = await store.get(key);
                        const current = trackingStore === store ? undefined : await trackingStore.get(key);
                        if (legacy && current) throw new Error('TRACKING_CONFLICT');
                        const creation = current || legacy;

                        return {
                            taskId: task.taskId,
                            title: task.title,
                            priority: task.priority,
                            reason: task.reason,
                            expectedDeliverable:
                                task.expectedDeliverable,
                            supportingEvidence:
                                task.supportingEvidence,
                            status: task.status,
                            reviewedAt: task.reviewedAt ?? null,
                            reviewDecision: task.reviewDecision ?? null,
                            jiraIssueKey:
                                task.jiraIssueKey
                                || creation?.jiraIssueKey
                                || null,
                        };
                    })),
                });
            }

            return {
                success: true,
                caseId,
                draftCount: drafts.length,
                drafts,
                nextCursor: result.nextCursor ?? null,
                hasMore: Boolean(result.nextCursor),
                requiresHumanApproval: true,
            };

        } catch {
            return failure(
                'DRAFT_RETRIEVAL_FAILED',
                'Unable to retrieve handover drafts.'
            );
        }
    };

    return {
        saveDrafts,
        listDrafts,
    };
};

export const handoverDraftService =
    createHandoverDraftService();
