import { isValidAccountId } from '../config.js';

const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}$/;

export const buildEmployeeIssuesJql = ({ projectKey, accountId, lookbackDays }) => {
  if (!PROJECT_KEY_PATTERN.test(projectKey || '')) {
    throw new Error('INVALID_PROJECT_KEY');
  }
  if (!isValidAccountId(accountId)) {
    throw new Error('INVALID_ACCOUNT_ID');
  }
  if (!Number.isInteger(lookbackDays) || lookbackDays < 1 || lookbackDays > 3650) {
    throw new Error('INVALID_LOOKBACK_DAYS');
  }

  // Account IDs are restricted to safe identifier characters before quoting.
  return `project = ${projectKey} AND assignee = "${accountId}" AND updated >= -${lookbackDays}d ORDER BY priority DESC, updated DESC`;
};
