import { kvs } from '@forge/kvs';
import { randomUUID } from 'node:crypto';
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

            const draftId = generateId();
            const createdAt = now();

            const draft = {
                draftId,
                caseId,
                source: 'rovo',
                status: 'pending_approval',
                createdAt,
                createdBy: requesterAccountId,
                requiresHumanApproval: true,

                tasks: validation.tasks.map((task) => ({
                    ...task,
                    taskId: generateId(),
                    status: 'pending_approval',
                    jiraIssueKey: null,
                })),
            };

            // Prevent accidental replacement of an existing draft.
            await store.set(
                `handover-draft:${caseId}:${draftId}`,
                draft,
                {
                    keyPolicy: 'FAIL_IF_EXISTS',
                }
            );

            // Do not expose internal account identifiers.
            return {
                success: true,
                draftId,
                caseId,
                status: 'pending_approval',
                taskCount: draft.tasks.length,
                tasks: draft.tasks,
                requiresHumanApproval: true,
            };

        } catch {
            return failure(
                'DRAFT_STORAGE_FAILED',
                'Unable to save handover draft recommendations.'
            );
        }
    };

    return {
        saveDrafts,
    };
};

export const handoverDraftService =
    createHandoverDraftService();