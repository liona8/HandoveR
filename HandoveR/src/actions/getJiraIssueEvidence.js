
import api, { route } from '@forge/api';
import { DEFAULT_DEMO_CASE } from '../config.js';
import { offboardingCaseService } from '../services/offboarding-case-service.js';
import {
  authorizeRovoRequester,
  rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';

/**
 * Retrieve Jira evidence for the authorised demo employee.
 * Enforces requester permissions and employee-specific access.
 */
export function createGetJiraIssueEvidenceAction({
  authorize = authorizeRovoRequester,
  caseService = offboardingCaseService,
  getJiraClient = () => api.asUser(),
} = {}) {
  return async function getJiraIssueEvidence(payload, context) {
    const authorization = authorize(context);

    if (!authorization.authorized) {
      return rovoUnauthorizedResponse();
    }

    const input = payload?.issueKey;

    if (typeof input !== 'string' || input.length > 50) {
      return {
        success: false,
        error: 'A valid Jira issue key is required.',
      };
    }

    const issueKey = input.trim().toUpperCase();

    // Restrict evidence retrieval to the demo project.
    if (!/^HDO-[1-9]\d*$/.test(issueKey)) {
      return {
        success: false,
        error: 'Only HandoveR Demo issue keys are supported.',
      };
    }

    try {
      // Verify that the offboarding case is still active.
      const caseRecord =
        await caseService.getDemoCase();

      if (
        caseRecord?.caseId !== DEFAULT_DEMO_CASE.caseId ||
        caseRecord.status !== 'active' ||
        caseRecord.isDemoMapping !== true
      ) {
        return {
          success: false,
          code: 'CASE_UNAVAILABLE',
          error: 'The offboarding case is unavailable.',
        };
      }

      // Retrieve the trusted employee mapping.
      const mapping =
        await caseService.getDemoMapping();

      if (
        !mapping?.jiraAccountId ||
        mapping.isDemoMapping !== true
      ) {
        return {
          success: false,
          code: 'MAPPING_UNAVAILABLE',
          error: 'Employee evidence mapping is unavailable.',
        };
      }

      // Preserve the current user's Jira permissions.
      const response = await getJiraClient().requestJira(
        route`/rest/api/3/issue/${issueKey}?fields=summary,status,description,duedate,labels,assignee`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
        }
      );

      if (!response.ok) {
        return {
          success: false,
          error: 'Unable to retrieve the requested Jira issue.',
          status: response.status,
        };
      }

      const issue = await response.json();
      const fields = issue?.fields;

      // Deny access when employee assignment cannot be verified.
      if (
        issue?.key !== issueKey ||
        !fields ||
        fields.assignee?.accountId !== mapping.jiraAccountId
      ) {
        return {
          success: false,
          code: 'EVIDENCE_NOT_AUTHORIZED',
          error: 'This issue is not available as employee evidence.',
        };
      }

      // Do not return employee account metadata to Rovo.
      return {
        success: true,
        source: 'jira-rest-api',
        issue: {
          key: issue.key,
          summary: fields.summary ?? null,
          status: fields.status?.name ?? null,
          description: fields.description ?? null,
          dueDate: fields.duedate ?? null,
          labels: fields.labels ?? [],
        },
        requiresHumanApproval: true,
      };
    } catch {
      console.log('[HandoveR] Jira evidence request failed');

      return {
        success: false,
        error: 'Jira evidence retrieval failed.',
      };
    }
  };
}

export const getJiraIssueEvidence =
  createGetJiraIssueEvidenceAction();
