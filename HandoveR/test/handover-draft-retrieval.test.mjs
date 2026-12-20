import test from 'node:test';
import assert from 'node:assert/strict';

import {
    createHandoverDraftService,
} from '../src/services/handover-draft-service.js';

import {
    DEFAULT_DEMO_CASE,
} from '../src/config.js';

const CASE_ID = DEFAULT_DEMO_CASE.caseId;

const validRequest = {
    caseId: CASE_ID,
    requesterAccountId: 'test-requester-123',
};

// Simulated draft stored in Forge KVS.
const validDraft = {
    draftId: 'draft-001',
    caseId: CASE_ID,
    source: 'rovo',
    status: 'pending_approval',
    createdAt: '2026-12-17T00:00:00.000Z',
    createdBy: 'internal-account-123',
    requiresHumanApproval: true,

    tasks: [
        {
            taskId: 'task-001',
            title: 'Document Payment Recovery Procedures',
            priority: 'High',
            reason: 'Recovery documentation is incomplete.',
            expectedDeliverable: 'Updated troubleshooting guide.',
            supportingEvidence: 'HDO-6; Confluence Page 3277094',
            status: 'pending_approval',
            jiraIssueKey: null,
        },
    ],
};

const validEntry = {
    key: `handover-draft:${CASE_ID}:draft-001`,
    value: validDraft,
};

// Create a simulated KVS query for isolated testing.
function makeService({
    entries = [validEntry],
    nextCursor,
    caseRecord = DEFAULT_DEMO_CASE,
    storageError = false,
} = {}) {

    const calls = {
        queries: 0,
        where: [],
        limits: [],
        cursors: [],
        writes: 0,
    };

    const query = {
        where(field, condition) {
            calls.where.push({ field, condition });
            return this;
        },

        limit(value) {
            calls.limits.push(value);
            return this;
        },

        cursor(value) {
            calls.cursors.push(value);
            return this;
        },

        async getMany() {
            if (storageError) {
                throw new Error('Internal storage error');
            }

            return {
                results: entries,
                nextCursor,
            };
        },
    };

    const store = {
        async get() {
            if (storageError) {
                throw new Error('Internal storage error');
            }
            return undefined;
        },

        query() {
            calls.queries++;
            return query;
        },

        async set() {
            calls.writes++;
            throw new Error('Unexpected storage write');
        },
    };

    const caseService = {
        async getDemoCase() {
            return caseRecord;
        },
    };

    const service = createHandoverDraftService({
        store,
        caseService,
    });

    return { service, calls };
}

test('retrieves saved handover drafts', async () => {
    const { service } = makeService();

    const result = await service.listDrafts(validRequest);

    assert.equal(result.success, true);
    assert.equal(result.caseId, CASE_ID);
    assert.equal(result.draftCount, 1);
    assert.equal(result.drafts[0].draftId, 'draft-001');
    assert.equal(result.drafts[0].taskCount, 1);
});

test('preserves pending approval status', async () => {
    const { service } = makeService();

    const result = await service.listDrafts(validRequest);

    assert.equal(
        result.drafts[0].status,
        'pending_approval'
    );

    assert.equal(
        result.drafts[0].tasks[0].status,
        'pending_approval'
    );

    assert.equal(result.requiresHumanApproval, true);
});

test('preserves task supporting evidence', async () => {
    const { service } = makeService();

    const result = await service.listDrafts(validRequest);

    assert.equal(
        result.drafts[0].tasks[0].supportingEvidence,
        validDraft.tasks[0].supportingEvidence
    );
});

test('returns shared review time and decision without exposing reviewer identity', async () => {
    const reviewedEntry = structuredClone(validEntry);
    reviewedEntry.value.tasks[0] = {
        ...reviewedEntry.value.tasks[0],
        status: 'approved',
        reviewedBy: 'private-reviewer-123',
        reviewedAt: '2026-12-20T12:00:00.000Z',
        reviewDecision: 'approve',
    };
    const { service } = makeService({ entries: [reviewedEntry] });
    const result = await service.listDrafts(validRequest);
    const task = result.drafts[0].tasks[0];

    assert.equal(task.status, 'approved');
    assert.equal(task.reviewedAt, '2026-12-20T12:00:00.000Z');
    assert.equal(task.reviewDecision, 'approve');
    assert.equal(JSON.stringify(result).includes('private-reviewer-123'), false);
});

test('does not expose internal requester account IDs', async () => {
    const { service } = makeService();

    const result = await service.listDrafts(validRequest);

    assert.equal(
        Object.hasOwn(result.drafts[0], 'createdBy'),
        false
    );

    assert.equal(
        JSON.stringify(result).includes('internal-account-123'),
        false
    );
});

test('rejects missing requester identity', async () => {
    const { service, calls } = makeService();

    const result = await service.listDrafts({
        caseId: CASE_ID,
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'UNAUTHORIZED');
    assert.equal(calls.queries, 0);
});

test('rejects invalid offboarding cases', async () => {
    const { service, calls } = makeService();

    const result = await service.listDrafts({
        ...validRequest,
        caseId: 'unknown-case',
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_CASE');
    assert.equal(calls.queries, 0);
});

test('rejects inactive offboarding cases', async () => {
    const { service, calls } = makeService({
        caseRecord: {
            ...DEFAULT_DEMO_CASE,
            status: 'inactive',
        },
    });

    const result = await service.listDrafts(validRequest);

    assert.equal(result.success, false);
    assert.equal(result.code, 'CASE_UNAVAILABLE');
    assert.equal(calls.queries, 0);
});

test('handles empty draft results', async () => {
    const { service } = makeService({
        entries: [],
    });

    const result = await service.listDrafts(validRequest);

    assert.equal(result.success, true);
    assert.equal(result.draftCount, 0);
    assert.deepEqual(result.drafts, []);
    assert.equal(result.hasMore, false);
    assert.equal(result.nextCursor, null);
});

test('uses a case-specific query and bounded page size', async () => {
    const { service, calls } = makeService();

    await service.listDrafts(validRequest);

    assert.equal(calls.queries, 1);
    assert.equal(calls.where.length, 1);
    assert.equal(calls.where[0].field, 'key');
    assert.deepEqual(calls.limits, [10]);
});

test('returns pagination information', async () => {
    const { service } = makeService({
        nextCursor: 'next-page-token',
    });

    const result = await service.listDrafts(validRequest);

    assert.equal(result.success, true);
    assert.equal(result.hasMore, true);
    assert.equal(result.nextCursor, 'next-page-token');
});

test('passes a valid pagination cursor to storage', async () => {
    const { service, calls } = makeService();

    await service.listDrafts({
        ...validRequest,
        cursor: 'next-page-token',
    });

    assert.deepEqual(calls.cursors, ['next-page-token']);
});

test('rejects invalid pagination cursors', async () => {
    const { service, calls } = makeService();

    const result = await service.listDrafts({
        ...validRequest,
        cursor: 123,
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_CURSOR');
    assert.equal(calls.queries, 0);
});

test('rejects oversized pagination cursors', async () => {
    const { service } = makeService();

    const result = await service.listDrafts({
        ...validRequest,
        cursor: 'x'.repeat(4097),
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_CURSOR');
});

test('rejects drafts belonging to another case', async () => {
    const { service } = makeService({
        entries: [
            {
                ...validEntry,
                value: {
                    ...validDraft,
                    caseId: 'another-case',
                },
            },
        ],
    });

    const result = await service.listDrafts(validRequest);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_DRAFT_RECORD');
});

test('rejects inconsistent storage keys', async () => {
    const { service } = makeService({
        entries: [
            {
                ...validEntry,
                key: 'unexpected-storage-key',
            },
        ],
    });

    const result = await service.listDrafts(validRequest);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_DRAFT_RECORD');
});

test('rejects malformed stored draft records', async () => {
    const { service } = makeService({
        entries: [
            {
                ...validEntry,
                value: {
                    ...validDraft,
                    tasks: null,
                },
            },
        ],
    });

    const result = await service.listDrafts(validRequest);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_DRAFT_RECORD');
});

test('handles storage failures safely', async () => {
    const { service } = makeService({
        storageError: true,
    });

    const result = await service.listDrafts(validRequest);

    assert.equal(result.success, false);
    assert.equal(result.code, 'DRAFT_RETRIEVAL_FAILED');

    assert.equal(
        JSON.stringify(result).includes('Internal storage error'),
        false
    );
});

test('retrieval does not modify drafts or create Jira issues', async () => {
    const { service, calls } = makeService();

    const result = await service.listDrafts(validRequest);

    assert.equal(result.success, true);
    assert.equal(calls.writes, 0);
    assert.equal(result.drafts[0].tasks[0].jiraIssueKey, null);
});
