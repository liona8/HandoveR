import {
  authorizeRovoRequester,
  rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';

/**
 * Read-only Rovo Action for retrieving fictional
 * employee knowledge profiles.
 */
export function getEmployeeKnowledgeProfile(payload, context) {
  // Verify requester authorisation before accessing employee data.
  const authorization = authorizeRovoRequester(context);

  if (!authorization.authorized) {
    return rovoUnauthorizedResponse();
  }
  // Safe diagnostic log without employee information.
  console.log('[HandoveR] Employee profile action invoked');

  const employeeName = payload?.employeeName;

    // Validate the input.
    if (
        typeof employeeName !== 'string' ||
        employeeName.trim().length === 0 ||
        employeeName.length > 100
    ) {
        return {
            success: false,
            error: 'A valid employee name is required.',
        };
    }

    // Support case-insensitive name matching.
    const normalisedName = employeeName.trim().toLowerCase();

    // Only support our fictional test employee.
    if (normalisedName !== 'alex tan') {
        return {
            success: false,
            error: 'No matching fictional employee profile found.',
            source: 'mock-data',
        };
    }

    // Return fictional employee knowledge evidence.
    return {
        success: true,
        source: 'mock-data',
        isFictional: true,

        employee: {
            name: 'Alex Tan',
            role: 'Senior Software Engineer',
            lastWorkingDay: '2026-12-30',
        },

        responsibilities: [
            {
                name: 'Payment integration maintenance',
                backupOwner: null,
                backupStatus: 'Not confirmed',
                documentationStatus: 'Unknown',
                businessCriticality: 'Unknown',
            },
            {
                name: 'Production deployment procedures',
                backupOwner: null,
                backupStatus: 'Unknown',
                documentationStatus: 'Outdated',
                businessCriticality: 'Unknown',
            },
            {
                name: 'External vendor communication',
                backupOwner: null,
                backupStatus: 'Unknown',
                documentationStatus: 'Undocumented',
                businessCriticality: 'Unknown',
            },
        ],

        evidence: {
            source: 'HandoveR fictional backend test profile',
            jiraIssues: [],
            confluencePages: [],
            jiraDataStatus: 'Not retrieved',
            confluenceDataStatus: 'Not retrieved',
        },

        requiresHumanApproval: true,
    };
}
