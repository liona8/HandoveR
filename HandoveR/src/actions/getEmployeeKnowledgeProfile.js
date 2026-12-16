
import {
    authorizeRovoRequester,
    rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';

import {
    offboardingCaseService,
} from '../services/offboarding-case-service.js';

import { DEFAULT_DEMO_CASE } from '../config.js';

/**
 * Retrieve an authorised employee's offboarding profile.
 * The backend case service is the single source of truth.
 */
export async function getEmployeeKnowledgeProfile(payload, context) {
    // Verify requester authorisation before accessing employee data.
    const authorization = authorizeRovoRequester(context);

    if (!authorization.authorized) {
        return rovoUnauthorizedResponse();
    }

    console.log('[HandoveR] Employee profile action invoked');

    const employeeName = payload?.employeeName;

    // Validate the requested employee name.
    if (
        typeof employeeName !== 'string' ||
        employeeName.trim().length === 0 ||
        employeeName.length > 100
    ) {
        return {
            success: false,
            code: 'INVALID_INPUT',
            error: 'A valid employee name is required.',
        };
    }

    try {
        // Retrieve the existing offboarding case from Forge KVS.
        const record = await offboardingCaseService.getDemoCase();

        // Only allow the supported active fictional demo case.
        if (
            !record ||
            record.caseId !== DEFAULT_DEMO_CASE.caseId ||
            record.status !== 'active' ||
            record.isDemoMapping !== true ||
            typeof record.employee?.name !== 'string' ||
            record.employee.name.trim().toLowerCase() !==
                employeeName.trim().toLowerCase()
        ) {
            return {
                success: false,
                code: 'CASE_NOT_FOUND',
                error: 'No matching active demo case found.',
            };
        }

        console.log('[HandoveR] Employee profile retrieved');

        // Return only the employee information required for analysis.
        // Never expose the underlying Atlassian account mapping.
        return {
            success: true,
            source: 'forge-kvs',
            isFictional: true,
            caseId: record.caseId,

            employee: {
                name: record.employee.name,
                role: record.employee.role ?? 'Unknown',
                department: record.employee.department ?? 'Unknown',
                lastWorkingDay:
                    record.employee.lastWorkingDay ?? 'Unknown',
            },

            evidence: {
                source: 'HandoveR offboarding case record',
                jiraDataStatus: 'Retrieve using employee Jira action',
                confluenceDataStatus:
                    'Retrieve using Confluence evidence action',
            },

            requiresHumanApproval: true,
        };
    } catch {
        // Do not expose internal storage errors or employee information.
        console.error('[HandoveR] Employee profile retrieval failed');

        return {
            success: false,
            code: 'PROFILE_RETRIEVAL_FAILED',
            error: 'Unable to retrieve the employee profile.',
        };
    }
}
