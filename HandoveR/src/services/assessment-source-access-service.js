import api, { route } from '@forge/api';

const MAX_SOURCE_IDS = 1000;
const JIRA_BATCH_SIZE = 100;

const uniqueStrings = (values, pattern) => {
  if (!Array.isArray(values) || values.length > MAX_SOURCE_IDS) return null;
  const unique = [...new Set(values)];
  return unique.every((value) => typeof value === 'string' && pattern.test(value))
    ? unique
    : null;
};

/**
 * Confirm access to every source represented in a shared snapshot.
 * Requests run as the current user and fail closed on malformed or unavailable data.
 */
export const createAssessmentSourceAccessService = ({
  getJiraClient = () => api.asUser(),
  getConfluenceClient = () => api.asUser(),
} = {}) => {
  const canReadSnapshotSources = async (sourceMetadata) => {
    const jiraKeys = uniqueStrings(
      sourceMetadata?.jira?.identifiers,
      /^[A-Z][A-Z0-9]+-[1-9]\d*$/,
    );
    const pageIds = uniqueStrings(
      sourceMetadata?.confluence?.identifiers,
      /^[1-9]\d*$/,
    );
    if (!jiraKeys || !pageIds) return false;

    try {
      for (let offset = 0; offset < jiraKeys.length; offset += JIRA_BATCH_SIZE) {
        const batch = jiraKeys.slice(offset, offset + JIRA_BATCH_SIZE);
        const jql = `key in (${batch.join(',')})`;
        const response = await getJiraClient().requestJira(
          route`/rest/api/3/search/jql`,
          {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ jql, maxResults: JIRA_BATCH_SIZE, fields: ['key'] }),
          },
        );
        if (!response.ok) return false;
        const result = await response.json();
        const accessibleKeys = new Set((result.issues || []).map((issue) => issue.key));
        if (batch.some((key) => !accessibleKeys.has(key))) return false;
      }

      for (const pageId of pageIds) {
        const response = await getConfluenceClient().requestConfluence(
          route`/wiki/api/v2/pages/${pageId}`,
          { headers: { Accept: 'application/json' } },
        );
        if (!response.ok) return false;
        const page = await response.json();
        if (String(page.id) !== pageId) return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  return { canReadSnapshotSources };
};

export const assessmentSourceAccessService =
  createAssessmentSourceAccessService();
