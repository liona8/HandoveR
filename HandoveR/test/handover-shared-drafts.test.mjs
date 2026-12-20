import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandoverDraftService } from '../src/services/handover-draft-service.js';
import { createHandoverApprovalService } from '../src/services/handover-approval-service.js';
import { DEFAULT_DEMO_CASE } from '../src/config.js';

const tasks = [
  {
    title: 'Document recovery process',
    priority: 'High',
    reason: 'The recovery process is not documented.',
    expectedDeliverable: 'A recovery guide.',
    supportingEvidence: 'HDO-12',
  },
  {
    title: 'Confirm backup owner',
    priority: 'Medium',
    reason: 'Backup ownership needs confirmation.',
    expectedDeliverable: 'A confirmed backup owner.',
    supportingEvidence: 'Knowledge profile',
  },
];

const makeSharedStore = () => {
  const records = new Map();
  const store = {
    async get(key) { return records.get(key); },
    async set(key, value, options) {
      if (options?.keyPolicy === 'FAIL_IF_EXISTS' && records.has(key)) {
        throw new Error('key already exists');
      }
      records.set(key, structuredClone(value));
    },
    async delete(key) { records.delete(key); },
    query() {
      let prefix = '';
      return {
        where(_field, condition) { prefix = condition.values[0]; return this; },
        limit() { return this; },
        cursor() { return this; },
        async getMany() {
          return {
            results: [...records.entries()]
              .filter(([key]) => key.startsWith(prefix))
              .map(([key, value]) => ({ key, value: structuredClone(value) })),
          };
        },
      };
    },
  };
  return { store, records };
};

const caseService = { async getDemoCase() { return DEFAULT_DEMO_CASE; } };
const authorize = (context) => ({
  authorized: Boolean(context?.accountId),
  requesterAccountId: context?.accountId,
});

test('one user saves a batch and another sees it, then sees shared approve and reject decisions', async () => {
  const { store, records } = makeSharedStore();
  const drafts = createHandoverDraftService({
    store,
    caseService,
    generateId: (() => { let id = 0; return () => `task-${++id}`; })(),
    now: () => '2026-12-20T12:00:00.000Z',
  });
  const approvals = createHandoverApprovalService({
    store,
    caseService,
    authorize,
    generateId: (() => { let id = 0; return () => `review-lock-${++id}`; })(),
    now: () => '2026-12-20T12:05:00.000Z',
  });

  const saved = await drafts.saveDrafts({
    caseId: DEFAULT_DEMO_CASE.caseId,
    requesterAccountId: 'user-a-123',
    tasks,
  });
  const userBView = await drafts.listDrafts({
    caseId: DEFAULT_DEMO_CASE.caseId,
    requesterAccountId: 'user-b-456',
  });
  assert.equal(userBView.drafts.length, 1);
  assert.equal(userBView.drafts[0].draftId, saved.draftId);
  assert.deepEqual(userBView.drafts[0].tasks.map((task) => task.status), [
    'pending_approval',
    'pending_approval',
  ]);

  const reviewContext = { accountId: 'reviewer-b-456' };
  for (const [task, decision] of [
    [saved.tasks[0], 'approve'],
    [saved.tasks[1], 'reject'],
  ]) {
    const result = await approvals.reviewTask({
      caseId: DEFAULT_DEMO_CASE.caseId,
      draftId: saved.draftId,
      taskId: task.taskId,
      decision,
    }, reviewContext);
    assert.equal(result.success, true);
  }

  const refreshedByUserA = await drafts.listDrafts({
    caseId: DEFAULT_DEMO_CASE.caseId,
    requesterAccountId: 'user-a-123',
  });
  assert.deepEqual(refreshedByUserA.drafts[0].tasks.map((task) => task.status), [
    'approved',
    'rejected',
  ]);
  assert.equal(refreshedByUserA.drafts[0].tasks[0].reviewedAt, '2026-12-20T12:05:00.000Z');
  assert.equal(Object.hasOwn(refreshedByUserA.drafts[0].tasks[0], 'reviewedBy'), false);
  const rawRecord = records.get(`handover-draft:${DEFAULT_DEMO_CASE.caseId}:${saved.draftId}`);
  assert.equal(rawRecord.createdBy, 'user-a-123');
  assert.equal(rawRecord.tasks[0].reviewedBy, 'reviewer-b-456');
});
