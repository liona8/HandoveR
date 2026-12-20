import {
    authorizeRovoRequester,
    rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';

import {
    handoverDraftService,
} from '../services/handover-draft-service.js';

// Limit untrusted input before parsing JSON.
const MAX_JSON_LENGTH = 50000;

export function createSaveHandoverDraftsAction({
    authorize = authorizeRovoRequester,
    draftService = handoverDraftService,
} = {}) {

    return async function saveDraftsAction(payload, context) {

        // Always authorise using trusted Forge context.
        const authorization = authorize(context);

        if (!authorization.authorized) {
            return rovoUnauthorizedResponse();
        }

        const caseId = payload?.caseId;
        const tasksJson = payload?.tasksJson;

        // Validate the case identifier.
        if (
            typeof caseId !== 'string'
            || caseId.trim().length === 0
            || caseId.length > 100
        ) {
            return {
                success: false,
                code: 'INVALID_CASE',
                error: 'A valid offboarding case is required.',
            };
        }

        // Reject missing or oversized JSON input.
        if (
            typeof tasksJson !== 'string'
            || tasksJson.trim().length === 0
            || tasksJson.length > MAX_JSON_LENGTH
        ) {
            return {
                success: false,
                code: 'INVALID_TASK_INPUT',
                error: 'Valid handover task JSON is required.',
            };
        }

        let tasks;

        try {
            tasks = JSON.parse(tasksJson);
        } catch {
            return {
                success: false,
                code: 'INVALID_JSON',
                error: 'Unable to parse handover task recommendations.',
            };
        }

        try {
            // The storage service performs further validation
            // and forces every task to pending approval.
            const result = await draftService.saveDrafts({
                caseId: caseId.trim(),
                requesterAccountId:
                    authorization.requesterAccountId,
                tasks,
            });

            if (!result.success) {
                return result;
            }

            return {
                ...result,
                message: result.alreadySaved
                    ? 'This handover recommendation batch was already saved. Its existing review status was preserved.'
                    : 'Handover recommendations saved as pending drafts. '
                        + 'No Jira issues have been created.',
                requiresHumanApproval: true,
            };

        } catch {
            return {
                success: false,
                code: 'DRAFT_SAVE_FAILED',
                error: 'Unable to save handover recommendations.',
            };
        }
    };
}

export const saveHandoverDrafts =
    createSaveHandoverDraftsAction();
