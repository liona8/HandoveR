import test from 'node:test';
import assert from 'node:assert/strict';
import { createAssessmentSourceAccessService } from '../src/services/assessment-source-access-service.js';

const metadata = {
  jira: { identifiers: ['HDO-12'] },
  confluence: { identifiers: ['3113204'] },
};

test('validates all Jira and Confluence sources as the current user', async () => {
  const calls = [];
  const service = createAssessmentSourceAccessService({
    getJiraClient: () => ({
      async requestJira(path, options) {
        calls.push({ source: 'jira', path: String(path), options });
        return { ok: true, async json() { return { issues: [{ key: 'HDO-12' }] }; } };
      },
    }),
    getConfluenceClient: () => ({
      async requestConfluence(path) {
        calls.push({ source: 'confluence', path: String(path) });
        return { ok: true, async json() { return { id: '3113204' }; } };
      },
    }),
  });
  assert.equal(await service.canReadSnapshotSources(metadata), true);
  assert.deepEqual(calls.map((call) => call.source), ['jira', 'confluence']);
  assert.match(calls[0].options.body, /HDO-12/);
});

test('denies access when any Jira issue is missing from the current user search', async () => {
  const service = createAssessmentSourceAccessService({
    getJiraClient: () => ({
      async requestJira() {
        return { ok: true, async json() { return { issues: [] }; } };
      },
    }),
    getConfluenceClient: () => ({
      async requestConfluence() { throw new Error('Must not query Confluence after Jira denial'); },
    }),
  });
  assert.equal(await service.canReadSnapshotSources(metadata), false);
});

test('fails closed on inaccessible pages, malformed IDs, and API errors', async () => {
  const inaccessiblePage = createAssessmentSourceAccessService({
    getJiraClient: () => ({
      async requestJira() { return { ok: true, async json() { return { issues: [{ key: 'HDO-12' }] }; } }; },
    }),
    getConfluenceClient: () => ({
      async requestConfluence() { return { ok: false, async json() { return {}; } }; },
    }),
  });
  assert.equal(await inaccessiblePage.canReadSnapshotSources(metadata), false);
  assert.equal(await inaccessiblePage.canReadSnapshotSources({ ...metadata, jira: { identifiers: ['HDO-12" OR 1=1'] } }), false);
});
