import api, { route } from '@forge/api';
import {
  authorizeRovoRequester,
  rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';

/**
 * Retrieve Jira issue evidence using the current user's
 * permissions. This action is read-only.
 */
export async function getJiraIssueEvidence(payload, context) {
  // Verify requester authorisation before retrieving Jira data.
  const authorization = authorizeRovoRequester(context);

  if (!authorization.authorized) {
    return rovoUnauthorizedResponse();
  }
  console.log('[HandoveR] Jira evidence action invoked');

  // Validate the supplied issue key.
  const input = payload?.issueKey;

  if (typeof input !== 'string' || input.length > 50) {
    return {
      success: false,
      error: 'A valid Jira issue key is required.',
    };
  }

  const issueKey = input.trim().toUpperCase();

  // Restrict initial testing to the HandoveR Demo project.
  if (!/^HDO-[1-9]\d*$/.test(issueKey)) {
    return {
      success: false,
      error: 'Only HandoveR Demo issue keys are supported.',
    };
  }

  try {
    // Retrieve only the fields required for analysis.
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,status,description,duedate,labels`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      }
    );

    // Handle failed requests without exposing sensitive data.
    if (!response.ok) {
      console.log(
        '[HandoveR] Jira request failed:',
        response.status
      );

      return {
        success: false,
        error: 'Unable to retrieve the requested Jira issue.',
        status: response.status,
      };
    }

    const issue = await response.json();
    const fields = issue.fields ?? {};

    console.log('[HandoveR] Jira evidence retrieved');

    // Return selected evidence, not the entire API response.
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
    // Never log credentials, payloads or confidential content.
    console.log('[HandoveR] Jira evidence request failed');

    return {
      success: false,
      error: 'Jira evidence retrieval failed.',
    };
  }
}
