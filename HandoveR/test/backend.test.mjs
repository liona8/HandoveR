import test from 'node:test';
import assert from 'node:assert/strict';
import { getRuntimeConfig } from '../src/config.js';
import { createOffboardingRetrievalService } from '../src/services/offboarding-retrieval-service.js';
import { createOffboardingCaseService } from '../src/services/offboarding-case-service.js';
import { buildEmployeeIssuesJql } from '../src/services/jira-query-builder.js';
import { createJiraService, normalizeIssue } from '../src/services/jira-service.js';

const authorizedConfig = (overrides = {}) => ({
  authorizedRequesterAccountIds: ['requester-123'],
  projectKey: 'HDO',
  lookbackDays: 365,
  ...overrides,
});

const makeRetrievalService = ({ config, caseRecord, mapping, jiraResult, confluenceResult } = {}) => {
  const queriedJql = [];
  const searchedIssueKeys = [];
  const service = createOffboardingRetrievalService({
    caseService: {
      getDemoCase: async () => caseRecord || {
        caseId: 'alex-tan-demo-2026',
        status: 'active',
        employee: {
          name: 'Alex Tan',
          role: 'Senior Backend Engineer',
          department: 'Engineering',
          lastWorkingDay: '2026-12-20',
        },
        isDemoMapping: true,
      },
      getDemoMapping: async () => mapping === undefined
        ? { jiraAccountId: 'teammate-account-123', isDemoMapping: true }
        : mapping,
    },
    jiraService: {
      retrieveIssues: async (jql) => {
        queriedJql.push(jql);
        return jiraResult || { issues: [], hasMore: false, partial: false, errorCode: null };
      },
    },
    confluenceService: {
      retrieveDocuments: async (issueKeys) => {
        searchedIssueKeys.push(...issueKeys);
        return confluenceResult || { documents: [], hasMore: false, partial: false, errors: [] };
      },
    },
    getConfig: () => config || authorizedConfig(),
    log: { info() {}, warn() {}, error() {} },
  });
  return { service, queriedJql, searchedIssueKeys };
};

test('runtime config defaults to a 365-day lookback and rejects invalid IDs', () => {
  assert.equal(getRuntimeConfig({}).lookbackDays, 365);
  assert.equal(getRuntimeConfig({
    DEMO_JIRA_ACCOUNT_ID: 'bad id',
    AUTHORIZED_REQUESTER_ACCOUNT_IDS: 'requester-123, bad id',
  }).demoJiraAccountId, null);
  assert.deepEqual(
    getRuntimeConfig({ AUTHORIZED_REQUESTER_ACCOUNT_IDS: 'requester-123, bad id' })
      .authorizedRequesterAccountIds,
    ['requester-123'],
  );
});

test('demo case initializes in KVS and mapping is kept in KVS Secret Store', async () => {
  const values = new Map();
  const secrets = new Map();
  const store = {
    get: async (key) => values.get(key),
    set: async (key, value) => values.set(key, value),
    getSecret: async (key) => secrets.get(key),
    setSecret: async (key, value) => secrets.set(key, value),
    deleteSecret: async (key) => secrets.delete(key),
  };
  const service = createOffboardingCaseService({
    store,
    environment: { DEMO_JIRA_ACCOUNT_ID: 'teammate-account-123' },
  });
  const record = await service.getDemoCase();
  const mapping = await service.getDemoMapping();
  assert.equal(record.employee.name, 'Alex Tan');
  assert.equal(record.isDemoMapping, true);
  assert.equal(mapping.isDemoMapping, true);
  assert.equal(secrets.size, 1);

  const unconfiguredService = createOffboardingCaseService({ store, environment: {} });
  assert.equal(await unconfiguredService.getDemoMapping(), null);
});

test('JQL is scoped to HDO, mapped assignee, and configured lookback', () => {
  assert.equal(
    buildEmployeeIssuesJql({ projectKey: 'HDO', accountId: 'teammate-123', lookbackDays: 365 }),
    'project = HDO AND assignee = "teammate-123" AND updated >= -365d ORDER BY priority DESC, updated DESC',
  );
  assert.throws(() => buildEmployeeIssuesJql({
    projectKey: 'HDO', accountId: 'someone" OR project = OTHER', lookbackDays: 365,
  }), /INVALID_ACCOUNT_ID/);
});

test('empty requester allowlist denies case listing and retrieval', async () => {
  const { service } = makeRetrievalService({ config: authorizedConfig({ authorizedRequesterAccountIds: [] }) });
  assert.equal((await service.getAvailableCases('requester-123')).errors[0].code, 'UNAUTHORIZED');
  assert.equal((await service.retrieveEmployeeJiraIssues('requester-123', { caseId: 'alex-tan-demo-2026' })).errors[0].code, 'UNAUTHORIZED');
});

test('requester outside allowlist is denied', async () => {
  const { service } = makeRetrievalService();
  assert.equal((await service.retrieveEmployeeJiraIssues('other-requester', { caseId: 'alex-tan-demo-2026' })).errors[0].code, 'UNAUTHORIZED');
});

test('case listing returns Alex profile without Jira account identifiers', async () => {
  const { service } = makeRetrievalService();
  const response = await service.getAvailableCases('requester-123');
  assert.equal(response.status, 'success');
  assert.equal(response.cases[0].employee.name, 'Alex Tan');
  assert.equal(response.cases[0].employee.isDemoMapping, true);
  assert.equal(JSON.stringify(response).includes('teammate-account-123'), false);
});

test('retrieval ignores frontend account IDs and returns normalized issue data', async () => {
  const issue = {
    key: 'HDO-777',
    summary: 'Example retrieved issue',
    issueType: 'Task',
    status: 'In Progress',
    priority: 'High',
    assignee: 'Team Member',
    updated: '2026-12-14T10:00:00.000Z',
    url: 'https://example.atlassian.net/browse/HDO-777',
  };
  const { service, queriedJql } = makeRetrievalService({
    jiraResult: { issues: [issue], hasMore: false, partial: false, errorCode: null },
  });
  const response = await service.retrieveEmployeeJiraIssues('requester-123', {
    caseId: 'alex-tan-demo-2026', jiraAccountId: 'attacker-account',
  });
  assert.equal(response.status, 'success');
  assert.deepEqual(response.issues, [issue]);
  assert.equal(queriedJql[0].includes('teammate-account-123'), true);
  assert.equal(queriedJql[0].includes('attacker-account'), false);
  assert.equal(JSON.stringify(response).includes('teammate-account-123'), false);
});

test('invalid and inactive cases fail before Jira retrieval', async () => {
  const { service } = makeRetrievalService();
  assert.equal((await service.retrieveEmployeeJiraIssues('requester-123', { caseId: 'wrong-case' })).errors[0].code, 'INVALID_CASE');
  assert.equal((await service.retrieveEmployeeJiraIssues('requester-123', null)).errors[0].code, 'INVALID_CASE');
  const inactive = makeRetrievalService({ caseRecord: { caseId: 'alex-tan-demo-2026', status: 'closed' } });
  assert.equal((await inactive.service.retrieveEmployeeJiraIssues('requester-123', { caseId: 'alex-tan-demo-2026' })).errors[0].code, 'INVALID_CASE');
});

test('missing mapping fails safely without Jira retrieval', async () => {
  const { service, queriedJql } = makeRetrievalService({ mapping: null });
  const response = await service.retrieveEmployeeJiraIssues('requester-123', { caseId: 'alex-tan-demo-2026' });
  assert.equal(response.errors[0].code, 'MAPPING_NOT_CONFIGURED');
  assert.equal(queriedJql.length, 0);
});

test('empty Jira results are reported as empty', async () => {
  const { service } = makeRetrievalService();
  const response = await service.retrieveEmployeeJiraIssues('requester-123', { caseId: 'alex-tan-demo-2026' });
  assert.equal(response.status, 'empty');
  assert.deepEqual(response.retrieval, { totalRetrieved: 0, hasMore: false, partial: false, maximum: 50 });
  assert.equal(response.confluence.status, 'empty');
  assert.equal(response.confluence.documents.length, 0);
});

test('Confluence metadata is associated with Jira issue keys in a separate result block', async () => {
  const issue = {
    key: 'HDO-777',
    summary: 'Example issue',
    issueType: 'Task',
    status: 'In Progress',
    priority: 'High',
    assignee: 'Team Member',
    updated: '2026-12-14T10:00:00.000Z',
    url: 'https://example.atlassian.net/browse/HDO-777',
  };
  const document = {
    id: '42',
    title: 'Payment runbook',
    type: 'page',
    status: 'current',
    space: { key: 'ENG', name: 'Engineering' },
    lastUpdated: '2026-12-15T10:00:00.000Z',
    url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/42/runbook',
    relatedIssueKeys: ['HDO-777'],
  };
  const { service, searchedIssueKeys } = makeRetrievalService({
    jiraResult: { issues: [issue], hasMore: false, partial: false, errorCode: null },
    confluenceResult: { documents: [document], hasMore: false, partial: false, errors: [] },
  });
  const response = await service.retrieveEmployeeJiraIssues('requester-123', {
    caseId: 'alex-tan-demo-2026',
  });
  assert.equal(response.status, 'success');
  assert.equal(response.confluence.status, 'success');
  assert.deepEqual(searchedIssueKeys, ['HDO-777']);
  assert.deepEqual(response.confluence.documents, [document]);
});

test('partial Jira results keep the Confluence status partial', async () => {
  const { service } = makeRetrievalService({
    jiraResult: {
      issues: [{ key: 'HDO-1' }],
      hasMore: true,
      partial: true,
      errorCode: null,
    },
    confluenceResult: { documents: [], hasMore: false, partial: false, errors: [] },
  });
  const response = await service.retrieveEmployeeJiraIssues('requester-123', {
    caseId: 'alex-tan-demo-2026',
  });
  assert.equal(response.status, 'partial');
  assert.equal(response.confluence.status, 'partial');
  assert.equal(response.confluence.retrieval.partial, true);
});

test('Confluence errors remain separate from successful Jira retrieval', async () => {
  const issue = {
    key: 'HDO-1',
    summary: 'Example issue',
    issueType: 'Task',
    status: 'Open',
    priority: null,
    assignee: 'Team Member',
    updated: '2026-12-16T10:00:00.000Z',
    url: 'https://example.atlassian.net/browse/HDO-1',
  };
  const { service } = makeRetrievalService({
    jiraResult: { issues: [issue], hasMore: false, partial: false, errorCode: null },
    confluenceResult: {
      documents: [],
      hasMore: false,
      partial: true,
      errors: [{ code: 'CONFLUENCE_NOT_AUTHORIZED', issueKey: 'HDO-1' }],
    },
  });
  const response = await service.retrieveEmployeeJiraIssues('requester-123', {
    caseId: 'alex-tan-demo-2026',
  });
  assert.equal(response.status, 'success');
  assert.equal(response.confluence.status, 'error');
  assert.equal(response.confluence.errors[0].code, 'CONFLUENCE_NOT_AUTHORIZED');
});

test('Jira retrieval errors mark Confluence as not run', async () => {
  const { service, searchedIssueKeys } = makeRetrievalService({
    jiraResult: { issues: [], hasMore: false, partial: false, errorCode: 'JIRA_API_FAILED' },
  });
  const response = await service.retrieveEmployeeJiraIssues('requester-123', {
    caseId: 'alex-tan-demo-2026',
  });
  assert.equal(response.status, 'error');
  assert.equal(response.confluence.status, 'not_run');
  assert.equal(searchedIssueKeys.length, 0);
});

test('malformed issue data is skipped and marked partial', () => {
  assert.equal(normalizeIssue({ key: 'HDO-1', fields: null }), null);
  const normalized = normalizeIssue({ key: 'HDO-2', self: 'invalid', fields: { summary: 'Title' } });
  assert.equal(normalized.summary, 'Title');
  assert.equal(normalized.assignee, null);
  assert.equal(normalized.url, null);
});

test('Jira service follows page tokens and stops at 50 with partial metadata', async () => {
  const calls = [];
  const makeIssue = (n) => ({
    key: `HDO-${n}`,
    self: `https://example.atlassian.net/rest/api/3/issue/${n}`,
    fields: { summary: `Issue ${n}`, status: { name: 'Open' }, assignee: { displayName: 'Team Member' } },
  });
  const pages = [
    { issues: Array.from({ length: 25 }, (_, i) => makeIssue(i + 1)), nextPageToken: 'page-2', isLast: false },
    { issues: Array.from({ length: 25 }, (_, i) => makeIssue(i + 26)), nextPageToken: 'page-3', isLast: false },
  ];
  const service = createJiraService({
    getJiraClient: () => ({ requestJira: async (_path, options) => {
      calls.push(JSON.parse(options.body));
      return new Response(JSON.stringify(pages.shift()), { status: 200 });
    } }),
    log: { info() {}, warn() {}, error() {} },
  });
  const result = await service.retrieveIssues('project = HDO');
  assert.equal(result.issues.length, 50);
  assert.equal(result.hasMore, true);
  assert.equal(result.partial, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].nextPageToken, 'page-2');
});

test('Jira rate limiting retries a bounded number of times then returns safe error code', async () => {
  let attempts = 0;
  const service = createJiraService({
    getJiraClient: () => ({ requestJira: async () => {
      attempts += 1;
      return new Response('', { status: 429, headers: { 'retry-after': '0' } });
    } }),
    sleep: async () => {},
    log: { info() {}, warn() {}, error() {} },
  });
  const result = await service.retrieveIssues('project = HDO');
  assert.equal(attempts, 3);
  assert.equal(result.errorCode, 'JIRA_RATE_LIMITED');
  assert.deepEqual(result.issues, []);
});

test('Jira permission errors are returned as a safe authorization code', async () => {
  const service = createJiraService({
    getJiraClient: () => ({ requestJira: async () => new Response('', { status: 403 }) }),
    log: { info() {}, warn() {}, error() {} },
  });
  const result = await service.retrieveIssues('project = HDO');
  assert.equal(result.errorCode, 'JIRA_NOT_AUTHORIZED');
  assert.equal(result.issues.length, 0);
});

test('Jira API failure after one page returns explicit partial results', async () => {
  let calls = 0;
  const pageOne = {
    issues: Array.from({ length: 25 }, (_, i) => ({
      key: `HDO-${i + 1}`,
      fields: { summary: `Issue ${i + 1}` },
    })),
    nextPageToken: 'page-2',
    isLast: false,
  };
  const service = createJiraService({
    getJiraClient: () => ({ requestJira: async () => {
      calls += 1;
      return calls === 1
        ? new Response(JSON.stringify(pageOne), { status: 200 })
        : new Response('', { status: 500 });
    } }),
    sleep: async () => {},
    log: { info() {}, warn() {}, error() {} },
  });
  const result = await service.retrieveIssues('project = HDO');
  assert.equal(calls, 4);
  assert.equal(result.issues.length, 25);
  assert.equal(result.hasMore, true);
  assert.equal(result.partial, true);
  assert.equal(result.errorCode, 'JIRA_API_FAILED');
});

test('Jira-only retrieval skips Confluence search', async () => {
  const issue = {
    key: 'HDO-777',
    summary: 'Example issue',
    issueType: 'Task',
    status: 'In Progress',
    priority: 'High',
    assignee: 'Team Member',
    updated: '2026-12-14T10:00:00.000Z',
    url: 'https://example.atlassian.net/browse/HDO-777',
  };

  const { service, searchedIssueKeys } = makeRetrievalService({
    jiraResult: {
      issues: [issue],
      hasMore: false,
      partial: false,
      errorCode: null,
    },
  });

  const response = await service.retrieveEmployeeJiraIssues(
    'requester-123',
    { caseId: 'alex-tan-demo-2026' },
    { includeConfluence: false }
  );

  assert.equal(response.status, 'success');
  assert.deepEqual(response.issues, [issue]);
  assert.equal(response.confluence.status, 'not_run');
  assert.equal(response.confluence.documents.length, 0);
  assert.equal(searchedIssueKeys.length, 0);
});

test('Jira-only empty results leave Confluence as not run', async () => {
  const { service, searchedIssueKeys } = makeRetrievalService();

  const response = await service.retrieveEmployeeJiraIssues(
    'requester-123',
    { caseId: 'alex-tan-demo-2026' },
    { includeConfluence: false }
  );

  assert.equal(response.status, 'empty');
  assert.deepEqual(response.issues, []);
  assert.equal(response.confluence.status, 'not_run');
  assert.equal(response.confluence.documents.length, 0);
  assert.equal(searchedIssueKeys.length, 0);
});