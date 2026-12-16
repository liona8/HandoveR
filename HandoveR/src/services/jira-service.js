import api, { route } from '@forge/api';
import { MAX_ISSUES, PAGE_SIZE } from '../config.js';
import { logger } from '../utils/logger.js';

const ISSUE_FIELDS = ['summary', 'issuetype', 'status', 'priority', 'assignee', 'updated'];
const MAX_RETRIES = 2;
const MAX_RETRY_DELAY_MS = 2000;

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const getRetryDelay = (response, retryNumber) => {
  const retryAfterHeader = response.headers.get('retry-after');
  if (retryAfterHeader !== null) {
    const retryAfterSeconds = Number(retryAfterHeader);
    if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0) {
      return Math.min(retryAfterSeconds * 1000, MAX_RETRY_DELAY_MS);
    }
    const retryAt = Date.parse(retryAfterHeader);
    if (Number.isFinite(retryAt)) {
      return Math.min(Math.max(0, retryAt - Date.now()), MAX_RETRY_DELAY_MS);
    }
  }
  return Math.min(250 * (2 ** retryNumber), MAX_RETRY_DELAY_MS);
};

const normalizeIssue = (issue) => {
  if (!issue || typeof issue.key !== 'string' || !issue.fields || typeof issue.fields !== 'object') {
    return null;
  }

  const fields = issue.fields;
  let url = null;
  if (typeof issue.self === 'string') {
    try {
      const issueUrl = new URL(issue.self);
      if (issueUrl.protocol === 'https:' && issueUrl.hostname) {
        url = `${issueUrl.origin}/browse/${encodeURIComponent(issue.key)}`;
      }
    } catch {
      url = null;
    }
  }

  return {
    key: issue.key,
    summary: typeof fields.summary === 'string' ? fields.summary : '',
    issueType: typeof fields.issuetype?.name === 'string' ? fields.issuetype.name : null,
    status: typeof fields.status?.name === 'string' ? fields.status.name : null,
    priority: typeof fields.priority?.name === 'string' ? fields.priority.name : null,
    assignee: typeof fields.assignee?.displayName === 'string' ? fields.assignee.displayName : null,
    updated: typeof fields.updated === 'string' ? fields.updated : null,
    url,
  };
};

export const createJiraService = ({ getJiraClient = () => api.asUser(), sleep = wait, log = logger } = {}) => {
  const requestPage = async (jql, maxResults, nextPageToken) => {
    const body = { jql, maxResults, fields: ISSUE_FIELDS };
    if (nextPageToken) body.nextPageToken = nextPageToken;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      log.info('JIRA_API_REQUEST', { pageSize: maxResults, attempt: attempt + 1 });
      let response;
      try {
        response = await getJiraClient().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } catch {
        if (attempt < MAX_RETRIES) {
          const delayMs = Math.min(250 * (2 ** attempt), MAX_RETRY_DELAY_MS);
          log.warn('JIRA_API_RETRY', { attempt: attempt + 1, delayMs, reason: 'network' });
          await sleep(delayMs);
          continue;
        }
        const error = new Error('JIRA_API_FAILED');
        error.code = 'JIRA_API_FAILED';
        throw error;
      }

      if (response.ok) return response.json();

      if ((response.status === 429 || response.status >= 500) && attempt < MAX_RETRIES) {
        const delayMs = getRetryDelay(response, attempt);
        log.warn('JIRA_API_RETRY', { status: response.status, attempt: attempt + 1, delayMs });
        await sleep(delayMs);
        continue;
      }

      const errorCode = response.status === 429
        ? 'JIRA_RATE_LIMITED'
        : (response.status === 401 || response.status === 403 ? 'JIRA_NOT_AUTHORIZED' : 'JIRA_API_FAILED');
      const error = new Error(errorCode);
      error.code = errorCode;
      error.status = response.status;
      throw error;
    }
    throw new Error('JIRA_API_FAILED');
  };

  const retrieveIssues = async (jql) => {
    const issues = [];
    const seenTokens = new Set();
    let nextPageToken;
    let hasMore = false;
    let partial = false;
    let errorCode = null;

    do {
      const pageSize = Math.min(PAGE_SIZE, MAX_ISSUES - issues.length);
      if (pageSize <= 0) {
        hasMore = Boolean(nextPageToken);
        partial = hasMore;
        break;
      }

      try {
        const page = await requestPage(jql, pageSize, nextPageToken);
        log.info('JIRA_PAGE_RECEIVED', {
          pageSize: Array.isArray(page.issues) ? page.issues.length : 0,
          hasNextPage: Boolean(page.nextPageToken),
        });

        if (!Array.isArray(page.issues)) {
          errorCode = 'JIRA_MALFORMED_RESPONSE';
          partial = issues.length > 0;
          break;
        }

        for (const rawIssue of page.issues) {
          const issue = normalizeIssue(rawIssue);
          if (issue) issues.push(issue);
          else {
            partial = true;
            errorCode = 'JIRA_MALFORMED_ISSUE';
          }
          if (issues.length >= MAX_ISSUES) break;
        }

        nextPageToken = typeof page.nextPageToken === 'string' ? page.nextPageToken : undefined;
        hasMore = Boolean(nextPageToken) || page.isLast === false;
        if (nextPageToken && seenTokens.has(nextPageToken)) {
          errorCode = 'JIRA_PAGINATION_INVALID';
          partial = true;
          break;
        }
        if (nextPageToken) seenTokens.add(nextPageToken);
        if (issues.length >= MAX_ISSUES && hasMore) partial = true;
      } catch (error) {
        errorCode = error.code || 'JIRA_API_FAILED';
        partial = issues.length > 0;
        hasMore = partial;
        break;
      }
    } while (nextPageToken && issues.length < MAX_ISSUES);

    return { issues, hasMore, partial, errorCode };
  };

  return { retrieveIssues };
};

export { normalizeIssue };
export const jiraService = createJiraService();
