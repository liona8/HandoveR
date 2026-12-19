const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9:_-]{3,128}$/;
const REQUESTER_LIST_SEPARATOR = /[,\n]/;
const DEFAULT_LOOKBACK_DAYS = 365;
const MAX_LOOKBACK_DAYS = 3650;

export const isValidAccountId = (value) =>
  typeof value === 'string' && ACCOUNT_ID_PATTERN.test(value.trim());

export const getRuntimeConfig = (environment = process.env) => {
  const rawRequesterIds = environment.AUTHORIZED_REQUESTER_ACCOUNT_IDS || '';
  const rawRecoveryIds = environment.AUTHORIZED_RECOVERY_ACCOUNT_IDS || '';
  const authorizedRecoveryAccountIds = rawRecoveryIds
    .split(REQUESTER_LIST_SEPARATOR)
    .map((accountId) => accountId.trim())
    .filter(Boolean);
  const authorizedRequesterAccountIds = rawRequesterIds
    .split(REQUESTER_LIST_SEPARATOR)
    .map((accountId) => accountId.trim())
    .filter(Boolean);

  const configuredLookback = Number(environment.JIRA_LOOKBACK_DAYS);
  const lookbackDays = Number.isInteger(configuredLookback)
    && configuredLookback >= 1
    && configuredLookback <= MAX_LOOKBACK_DAYS
    ? configuredLookback
    : DEFAULT_LOOKBACK_DAYS;

  return {
    demoJiraAccountId: isValidAccountId(environment.DEMO_JIRA_ACCOUNT_ID)
      ? environment.DEMO_JIRA_ACCOUNT_ID
      : null,
    authorizedRequesterAccountIds: authorizedRequesterAccountIds.filter(isValidAccountId),
    authorizedRecoveryAccountIds: authorizedRecoveryAccountIds.filter(isValidAccountId),
    lookbackDays,
    projectKey: 'HDO',
  };
};

export const DEFAULT_DEMO_CASE = Object.freeze({
  caseId: 'alex-tan-demo-2026',
  status: 'active',
  employee: {
    name: 'Alex Tan',
    role: 'Senior Backend Engineer',
    department: 'Engineering',
    lastWorkingDay: '2026-12-20',
  },
  isDemoMapping: true,
});

export const DEMO_CASE_KEY = `offboarding-case:${DEFAULT_DEMO_CASE.caseId}`;
export const DEMO_MAPPING_SECRET_KEY = `offboarding-mapping:${DEFAULT_DEMO_CASE.caseId}`;
export const MAX_ISSUES = 50;
export const PAGE_SIZE = 25;
