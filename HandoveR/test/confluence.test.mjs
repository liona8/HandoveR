import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIssueDocumentCql,
  isValidIssueKey,
} from '../src/services/confluence-query-builder.js';
import {
  createConfluenceService,
  MAX_CONFLUENCE_DOCUMENTS,
  buildDocumentUrl,
  normalizeDocument,
} from '../src/services/confluence-service.js';

const quietLog = { info() {}, warn() {}, error() {} };

const makeSearchResult = (id, issueKey, overrides = {}) => ({
  content: { id: String(id), type: 'page', status: 'current' },
  title: `Notes for ${issueKey}`,
  url: `/wiki/spaces/ENG/pages/${id}/notes`,
  lastModified: '2026-12-15T10:00:00.000Z',
  space: { key: 'ENG', name: 'Engineering' },
  ...overrides,
});

const makePage = (results, nextCursor) => ({
  results,
  _links: {
    base: 'https://example.atlassian.net/wiki',
    ...(nextCursor ? { next: `/rest/api/search?cursor=${nextCursor}` } : {}),
  },
});

const makeConfluenceService = (respond, options = {}) => {
  const calls = [];
  const service = createConfluenceService({
    ...options,
    getConfluenceClient: () => ({
      requestConfluence: async (path) => {
        const pathValue = path.value_;
        calls.push(pathValue);
        const parsed = new URL(pathValue, 'https://forge.invalid');
        const cql = parsed.searchParams.get('cql');
        const cursor = parsed.searchParams.get('cursor');
        const body = await respond({ cql, cursor, call: calls.length });
        return new Response(JSON.stringify(body), { status: 200 });
      },
    }),
    log: quietLog,
  });
  return { service, calls };
};

test('CQL searches page and blogpost text using a safely validated issue key', () => {
  assert.equal(isValidIssueKey('HDO-123'), true);
  assert.equal(isValidIssueKey('HDO-123 OR type=comment'), false);
  assert.equal(
    buildIssueDocumentCql('HDO-123'),
    'type IN (page, blogpost) AND text ~ "\\"HDO-123\\""',
  );
  assert.throws(() => buildIssueDocumentCql('HDO-1" OR text ~ "secret'), /INVALID_ISSUE_KEY/);
});

test('document normalization returns metadata and URL only', () => {
  const normalized = normalizeDocument(
    makeSearchResult('42', 'HDO-123', { excerpt: 'private excerpt' }),
    'https://example.atlassian.net/wiki',
    'HDO-123',
  );
  assert.deepEqual(normalized, {
    id: '42',
    title: 'Notes for HDO-123',
    type: 'page',
    status: 'current',
    space: { key: 'ENG', name: 'Engineering' },
    lastUpdated: '2026-12-15T10:00:00.000Z',
    url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/42/notes',
    relatedIssueKeys: ['HDO-123'],
  });
  assert.equal(JSON.stringify(normalized).includes('private excerpt'), false);
  assert.equal(
    buildDocumentUrl('/spaces/ENG/pages/42/notes', 'https://example.atlassian.net/wiki'),
    'https://example.atlassian.net/wiki/spaces/ENG/pages/42/notes',
  );
  assert.equal(
    buildDocumentUrl('https://outside.example/page', 'https://example.atlassian.net/wiki'),
    null,
  );
});

test('cursor pagination follows pages and deduplicates documents across issue keys', async () => {
  const { service, calls } = makeConfluenceService(async ({ cql, cursor }) => {
    if (cql.includes('HDO-1')) {
      if (!cursor) return makePage([makeSearchResult('42', 'HDO-1')], 'jira-one-next');
      return makePage([makeSearchResult('43', 'HDO-1')]);
    }
    return makePage([makeSearchResult('42', 'HDO-2')]);
  });

  const result = await service.retrieveDocuments(['HDO-1', 'HDO-2']);
  assert.equal(result.documents.length, 2);
  assert.deepEqual(result.documents[0].relatedIssueKeys, ['HDO-1', 'HDO-2']);
  assert.deepEqual(result.documents[1].relatedIssueKeys, ['HDO-1']);
  assert.equal(result.documents[0].title.includes('HDO-1'), true);
  assert.equal(result.hasMore, false);
  assert.equal(result.partial, false);
  assert.equal(calls.length, 3);
  assert.equal(calls.some((path) => path.includes('cursor=jira-one-next')), true);
});

test('retrieval stops at 50 unique documents and marks more results as partial', async () => {
  const results = Array.from({ length: MAX_CONFLUENCE_DOCUMENTS + 1 }, (_, index) =>
    makeSearchResult(String(index + 1), 'HDO-9'));
  const { service } = makeConfluenceService(async () => makePage(results));
  const result = await service.retrieveDocuments(['HDO-9']);
  assert.equal(result.documents.length, MAX_CONFLUENCE_DOCUMENTS);
  assert.equal(result.hasMore, true);
  assert.equal(result.partial, true);
});

test('malformed results and invalid issue keys produce partial metadata', async () => {
  const { service } = makeConfluenceService(async () => makePage([
    { title: 'Missing content ID', content: { type: 'page' } },
  ]));
  const result = await service.retrieveDocuments(['HDO-1', 'not-a-key']);
  assert.equal(result.documents.length, 0);
  assert.equal(result.partial, true);
  assert.deepEqual(result.errors.map((error) => error.code).sort(), [
    'CONFLUENCE_INVALID_ISSUE_KEY',
    'CONFLUENCE_MALFORMED_RESULT',
  ]);
});

test('Confluence API permission failures return a safe error code', async () => {
  const service = createConfluenceService({
    getConfluenceClient: () => ({
      requestConfluence: async () => new Response('', { status: 403 }),
    }),
    log: quietLog,
  });
  const result = await service.retrieveDocuments(['HDO-1']);
  assert.equal(result.documents.length, 0);
  assert.equal(result.partial, true);
  assert.equal(result.errors[0].code, 'CONFLUENCE_NOT_AUTHORIZED');
});

test('Confluence rate limits retry twice then return a safe error code', async () => {
  let attempts = 0;
  const service = createConfluenceService({
    getConfluenceClient: () => ({
      requestConfluence: async () => {
        attempts += 1;
        return new Response('', { status: 429, headers: { 'retry-after': '0' } });
      },
    }),
    sleep: async () => {},
    log: quietLog,
  });
  const result = await service.retrieveDocuments(['HDO-1']);
  assert.equal(attempts, 3);
  assert.equal(result.errors[0].code, 'CONFLUENCE_RATE_LIMITED');
});
