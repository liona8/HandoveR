
import api, { route } from '@forge/api';

/**
 * Retrieve Jira issues assigned to a selected employee.
 *
 * This action is read-only and restricted to the
 * HandoveR Demo project during development.
 */
export async function getEmployeeJiraIssues(payload) {
  console.log('[HandoveR] Employee Jira search invoked');

  const input = payload?.accountId;

  // Validate the account ID to prevent JQL injection.
  if (
    typeof input !== 'string' ||
    !/^[a-zA-Z0-9:_-]{1,128}$/.test(input.trim())
  ) {
    return {
      success: false,
      error: 'A valid Atlassian account ID is required.',
    };
  }

  const accountId = input.trim();

  // Restrict the search to the demo project.
  const jql =
    `project = HDO AND assignee = "${accountId}" ` +
    'ORDER BY updated DESC';

  const issues = [];
  const seenTokens = new Set();

  // Limit retrieval to protect execution time and AI context.
  const MAX_PAGES = 5;
  const PAGE_SIZE = 20;

  let nextPageToken;
  let searchComplete = false;

  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const requestBody = {
        jql,
        maxResults: PAGE_SIZE,
        fields: [
          'summary',
          'status',
          'priority',
          'issuetype',
          'duedate',
          'updated',
          'labels',
        ],
      };

      // Request the next page when available.
      if (nextPageToken) {
        requestBody.nextPageToken = nextPageToken;
      }

      const response = await api.asUser().requestJira(
        route`/rest/api/3/search/jql`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestBody),
        }
      );

      // Handle unsuccessful Jira API requests.
      if (!response.ok) {
        console.log(
          '[HandoveR] Employee Jira search failed:',
          response.status
        );

        return {
          success: false,
          error: 'Unable to retrieve employee Jira issues.',
          status: response.status,
        };
      }

      const data = await response.json();

      // Validate the response before processing it.
      if (!Array.isArray(data.issues)) {
        return {
          success: false,
          error: 'Unexpected Jira search response.',
        };
      }

      // Return only fields needed for knowledge analysis.
      for (const issue of data.issues) {
        const fields = issue.fields ?? {};

        issues.push({
          key: issue.key,
          summary: fields.summary ?? null,
          status: fields.status?.name ?? null,
          priority: fields.priority?.name ?? null,
          issueType: fields.issuetype?.name ?? null,
          dueDate: fields.duedate ?? null,
          updated: fields.updated ?? null,
          labels: fields.labels ?? [],
        });
      }

      // Stop when Jira confirms the final page.
      if (data.isLast === true) {
        searchComplete = true;
        break;
      }

      nextPageToken = data.nextPageToken;

      // Prevent repeated or invalid pagination requests.
      if (!nextPageToken || seenTokens.has(nextPageToken)) {
        break;
      }

      seenTokens.add(nextPageToken);
    }

    console.log(
      '[HandoveR] Employee Jira issues retrieved:',
      issues.length
    );

    return {
      success: true,
      source: 'jira-rest-api',
      projectKey: 'HDO',
      issueCount: issues.length,
      searchComplete,
      issues,
      warning: searchComplete
        ? null
        : 'Search results may be incomplete.',
      requiresHumanApproval: true,
    };
  } catch {
    // Never log employee identifiers or confidential data.
    console.log('[HandoveR] Employee Jira search failed');

    return {
      success: false,
      error: 'Employee Jira issue retrieval failed.',
    };
  }
}
