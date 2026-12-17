
import {
  getRuntimeConfig,
  DEFAULT_DEMO_CASE,
} from '../config.js';

import {
  offboardingCaseService,
} from '../services/offboarding-case-service.js';

import {
  jiraService,
} from '../services/jira-service.js';

import {
  confluenceService,
} from '../services/confluence-service.js';

import {
  createOffboardingRetrievalService,
} from '../services/offboarding-retrieval-service.js';

import {
  authorizeRovoRequester,
  rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';

// Reuse the existing backend retrieval service.
const retrievalService = createOffboardingRetrievalService({
  caseService: offboardingCaseService,
  jiraService,
  confluenceService,
  getConfig: getRuntimeConfig,
});

/**
 * Retrieve Jira evidence for an authorised offboarding case.
 * Employee account mapping is handled by the backend.
 */
export async function getEmployeeJiraIssues(payload, context) {
  const authorization = authorizeRovoRequester(context);

  if (!authorization.authorized) {
    return rovoUnauthorizedResponse();
  }

  console.log('[HandoveR] Employee Jira search invoked');

  // Validate the selected offboarding case.
  const caseId = payload?.caseId;

  if (caseId !== DEFAULT_DEMO_CASE.caseId) {
    return {
      success: false,
      code: 'INVALID_CASE',
      error: 'A valid offboarding case is required.',
    };
  }

  // Retrieve issues using the secure server-side mapping.
  const result = await retrievalService.retrieveEmployeeJiraIssues(
    authorization.requesterAccountId,
    { caseId },
    { includeConfluence: false }
  );

  const success = ['success', 'partial', 'empty'].includes(
    result.status
  );

  return {
    success,
    source: 'jira-rest-api',
    status: result.status,
    employee: result.employee ?? null,
    projectKey: 'HDO',
    issueCount: result.issues?.length ?? 0,
    searchComplete:
      success && result.retrieval?.partial === false,
    issues: result.issues ?? [],
    errors: result.errors ?? [],
    warning: result.retrieval?.partial
      ? 'Search results may be incomplete.'
      : null,
    requiresHumanApproval: true,
  };
}
