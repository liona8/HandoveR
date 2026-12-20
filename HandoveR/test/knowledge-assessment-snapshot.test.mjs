import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGetKnowledgeRiskAssessmentAction,
} from '../src/actions/getKnowledgeRiskAssessment.js';
import {
  createKnowledgeAssessmentStorageService,
  KNOWLEDGE_ASSESSMENT_VERSION,
  knowledgeAssessmentKey,
} from '../src/services/knowledge-assessment-storage-service.js';

const profile = {
  success: true,
  caseId: 'alex-tan-demo-2026',
  employee: { name: 'Alex Tan', role: 'Engineer', department: 'Engineering', lastWorkingDay: '2027-01-01' },
};
const jira = {
  success: true,
  source: 'jira-rest-api',
  status: 'success',
  searchComplete: true,
  issues: [{ key: 'HDO-12', status: 'Open', priority: 'High', updated: '2026-12-20T00:00:00Z' }],
};
const confluence = {
  success: true,
  source: 'confluence-rest-api',
  searchComplete: true,
  pages: [{ pageId: '3113204', title: 'Recovery guide', version: 4, relatedJiraIssues: ['HDO-12'] }],
};
const assessment = {
  success: true,
  source: 'handoveR-risk-engine',
  scoringVersion: '1.0.0',
  assessmentComplete: true,
  summary: { totalAreas: 1, high: 1 },
  assessments: [{ knowledgeArea: 'Recovery guide' }],
};

const makeHarness = ({ snapshot = null, access = true, writeFailure = false, jiraEvidence = jira, confluenceEvidence = confluence } = {}) => {
  let current = snapshot;
  let writes = 0;
  let jiraReads = 0;
  let confluenceReads = 0;
  const storage = {
    async readSnapshot() { return current; },
    async writeSnapshot(caseId, next, expectedRevision) {
      if (writeFailure) throw new Error('storage failure');
      if ((current?.revision ?? 0) !== expectedRevision) {
        return { written: false, conflict: true, snapshot: current };
      }
      current = { ...next, revision: expectedRevision + 1 };
      writes++;
      return { written: true, snapshot: current };
    },
    getCurrent() { return current; },
    getWrites() { return writes; },
  };
  const action = createGetKnowledgeRiskAssessmentAction({
    authorize: (context) => ({ authorized: context?.authorized === true }),
    getProfile: async () => structuredClone(profile),
    getJiraEvidence: async () => { jiraReads++; return structuredClone(jiraEvidence); },
    getConfluenceEvidenceForCase: async () => { confluenceReads++; return structuredClone(confluenceEvidence); },
    buildAssessment: () => structuredClone(assessment),
    storage,
    sourceAccess: { async canReadSnapshotSources() { return access; } },
    now: () => '2026-12-20T12:00:00.000Z',
  });
  return {
    action,
    storage,
    counters: () => ({ jiraReads, confluenceReads }),
  };
};

const contextA = { authorized: true, accountId: 'user-a' };
const contextB = { authorized: true, accountId: 'user-b' };

test('two authorized users reuse the same persisted case assessment', async () => {
  const harness = makeHarness();
  const first = await harness.action({ employeeName: 'Alex Tan' }, contextA);
  const second = await harness.action({ employeeName: 'Alex Tan' }, contextB);

  assert.equal(first.success, true);
  assert.equal(second.success, true);
  assert.deepEqual(second.assessments, first.assessments);
  assert.equal(second.generatedAt, first.generatedAt);
  assert.equal(second.snapshotRevision, 1);
  assert.deepEqual(harness.counters(), { jiraReads: 1, confluenceReads: 1 });
  assert.equal(harness.storage.getCurrent().sourceMetadata.jira.retrievedAt, '2026-12-20T12:00:00.000Z');
});

test('snapshot key is deterministic and records assessment version and evidence identifiers', async () => {
  const harness = makeHarness();
  const result = await harness.action({ employeeName: 'Alex Tan' }, contextA);
  assert.equal(knowledgeAssessmentKey(profile.caseId), `knowledge-assessment:${profile.caseId}:v${KNOWLEDGE_ASSESSMENT_VERSION}`);
  assert.equal(result.assessmentVersion, KNOWLEDGE_ASSESSMENT_VERSION);
  assert.deepEqual(result.sourceMetadata.jira.identifiers, ['HDO-12']);
  assert.deepEqual(result.sourceMetadata.confluence.identifiers, ['3113204']);
  assert.equal(result.evidenceSnapshot.confluence[0].version, 4);
});

test('unauthorized users cannot read or generate an assessment', async () => {
  const harness = makeHarness();
  const result = await harness.action({ employeeName: 'Alex Tan' }, { authorized: false });
  assert.equal(result.code, 'UNAUTHORIZED');
  assert.equal(harness.storage.getWrites(), 0);
  assert.deepEqual(harness.counters(), { jiraReads: 0, confluenceReads: 0 });
});

test('snapshot access validation fails closed without returning saved evidence', async () => {
  const saved = {
    assessment,
    evidenceSnapshot: { jira: [], confluence: [] },
    sourceMetadata: { jira: { identifiers: ['HDO-12'] }, confluence: { identifiers: ['3113204'] } },
    assessmentVersion: KNOWLEDGE_ASSESSMENT_VERSION,
    generatedAt: '2026-12-19T00:00:00.000Z',
    revision: 3,
  };
  const harness = makeHarness({ snapshot: saved, access: false });
  const result = await harness.action({ employeeName: 'Alex Tan' }, contextB);
  assert.equal(result.code, 'ASSESSMENT_ACCESS_DENIED');
  assert.equal(Object.hasOwn(result, 'assessments'), false);
  assert.deepEqual(harness.counters(), { jiraReads: 0, confluenceReads: 0 });
});

test('partial Jira or Confluence retrieval preserves the previous shared snapshot with a warning', async (t) => {
  const saved = {
    assessment,
    evidenceSnapshot: { jira: [], confluence: [] },
    sourceMetadata: { jira: { identifiers: [] }, confluence: { identifiers: [] } },
    assessmentVersion: KNOWLEDGE_ASSESSMENT_VERSION,
    generatedAt: '2026-12-19T00:00:00.000Z',
    revision: 4,
  };
  for (const [name, sourceOptions] of [
    ['Jira', { jiraEvidence: { ...jira, searchComplete: false } }],
    ['Confluence', { confluenceEvidence: { ...confluence, searchComplete: false } }],
  ]) {
    await t.test(name, async () => {
      const harness = makeHarness({ snapshot: structuredClone(saved), ...sourceOptions });
      const result = await harness.action({ employeeName: 'Alex Tan', refresh: true }, contextA);
      assert.equal(result.success, true);
      assert.match(result.refreshWarning, /incomplete/i);
      assert.equal(result.generatedAt, saved.generatedAt);
      assert.equal(result.snapshotRevision, saved.revision);
      assert.equal(harness.storage.getWrites(), 0);
    });
  }
});

test('failed persistence preserves and returns the previous snapshot with a warning', async () => {
  const saved = {
    assessment,
    evidenceSnapshot: { jira: [], confluence: [] },
    sourceMetadata: { jira: { identifiers: [] }, confluence: { identifiers: [] } },
    assessmentVersion: KNOWLEDGE_ASSESSMENT_VERSION,
    generatedAt: '2026-12-19T00:00:00.000Z',
    revision: 2,
  };
  const harness = makeHarness({ snapshot: saved, writeFailure: true });
  const result = await harness.action({ employeeName: 'Alex Tan', refresh: true }, contextA);
  assert.equal(result.success, true);
  assert.match(result.refreshWarning, /could not be saved/i);
  assert.equal(result.generatedAt, saved.generatedAt);
  assert.equal(harness.storage.getCurrent(), saved);
});

test('simultaneous refreshes use compare-and-set and return the winning revision', async () => {
  const harness = makeHarness();
  const [first, second] = await Promise.all([
    harness.action({ employeeName: 'Alex Tan', refresh: true }, contextA),
    harness.action({ employeeName: 'Alex Tan', refresh: true }, contextB),
  ]);
  assert.equal(harness.storage.getWrites(), 1);
  assert.equal(harness.storage.getCurrent().revision, 1);
  assert.equal(first.snapshotRevision, 1);
  assert.equal(second.snapshotRevision, 1);
});

test('KVS storage uses revision conditions and rejects a stale writer', async () => {
  const records = new Map();
  const store = { async get(key) { return records.get(key); } };
  const transact = () => {
    let pending;
    const builder = {
      set(key, value, entity, options) {
        pending = { key, value, entity, options };
        return builder;
      },
      async execute() {
        const { key, value, entity } = pending;
        const current = records.get(key);
        const filters = entity.conditions.filters();
        const valid = filters.every(({ property, condition, values }) => {
          if (condition === 'NOT_EXISTS') return current?.[property] === undefined;
          if (condition === 'EQUAL_TO') return current?.[property] === values[0];
          return false;
        });
        if (!valid) throw new Error('conditional transaction failed');
        records.set(key, structuredClone(value));
      },
    };
    return builder;
  };
  const storage = createKnowledgeAssessmentStorageService({ store, transact });
  const snapshot = {
    assessment,
    evidenceSnapshot: { jira: [], confluence: [] },
    sourceMetadata: { jira: { identifiers: [] }, confluence: { identifiers: [] } },
    generatedAt: '2026-12-20T12:00:00.000Z',
  };
  const first = await storage.writeSnapshot(profile.caseId, snapshot, 0);
  const next = await storage.writeSnapshot(profile.caseId, snapshot, 1);
  const stale = await storage.writeSnapshot(profile.caseId, snapshot, 1);
  assert.equal(first.snapshot.revision, 1);
  assert.equal(next.snapshot.revision, 2);
  assert.equal(stale.conflict, true);
  assert.equal(stale.snapshot.revision, 2);
});
