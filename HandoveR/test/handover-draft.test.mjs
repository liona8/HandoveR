import test from 'node:test';
import assert from 'node:assert/strict';

import {
    validateHandoverTasks,
    createHandoverDraftService,
} from '../src/services/handover-draft-service.js';

import {
    DEFAULT_DEMO_CASE,
} from '../src/config.js';

// Fictional task used for automated testing.
const validTask = {
    title: 'Document Payment Recovery Procedures',
    priority: 'High',
    reason: 'Recovery procedures are incomplete.',
    expectedDeliverable: 'Updated troubleshooting guide.',
    supportingEvidence: 'HDO-6, Confluence page 3277094',
};

// Create an isolated service without real Forge storage.
function makeService({
    caseRecord = DEFAULT_DEMO_CASE,
    storageFailure = false,
} = {}) {
    const records = new Map();
    let idCounter = 0;

    const store = {
        async set(key, value, options) {
            if (storageFailure) {
                throw new Error('Simulated storage failure');
            }

            if (
                options?.keyPolicy === 'FAIL_IF_EXISTS'
                && records.has(key)
            ) {
                throw new Error('Duplicate storage key');
            }

            records.set(key, value);
        },
    };

    const service = createHandoverDraftService({
        store,
        caseService: {
            async getDemoCase() {
                return caseRecord;
            },
        },
        generateId: () => `test-id-${++idCounter}`,
        now: () => '2026-12-17T00:00:00.000Z',
    });

    return { service, records };
}

const validRequest = {
    caseId: DEFAULT_DEMO_CASE.caseId,
    requesterAccountId: 'test-requester-123',
    tasks: [validTask],
};

// ---------------------------------------
// Task validation tests
// ---------------------------------------

test('accepts a valid handover task', () => {
    const result = validateHandoverTasks([validTask]);

    assert.equal(result.success, true);
    assert.equal(result.tasks.length, 1);
});

test('rejects missing task input', () => {
    const result = validateHandoverTasks();

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK_COUNT');
});

test('rejects an empty task list', () => {
    const result = validateHandoverTasks([]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK_COUNT');
});

test('rejects more than 10 tasks', () => {
    const tasks = Array.from(
        { length: 11 },
        (_, index) => ({
            ...validTask,
            title: `Task ${index}`,
        })
    );

    const result = validateHandoverTasks(tasks);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK_COUNT');
});

test('rejects malformed task objects', () => {
    const result = validateHandoverTasks([null]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK');
});

test('rejects an invalid task priority', () => {
    const result = validateHandoverTasks([
        { ...validTask, priority: 'Critical' },
    ]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK');
});

test('rejects missing task titles', () => {
    const result = validateHandoverTasks([
        { ...validTask, title: '' },
    ]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK');
});

test('rejects oversized task titles', () => {
    const result = validateHandoverTasks([
        { ...validTask, title: 'A'.repeat(201) },
    ]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK');
});

test('rejects missing supporting evidence', () => {
    const result = validateHandoverTasks([
        { ...validTask, supportingEvidence: '' },
    ]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK');
});

test('rejects AI-generated approval status', () => {
    const result = validateHandoverTasks([
        { ...validTask, status: 'approved' },
    ]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK_FIELDS');
});

test('rejects AI-generated account identifiers', () => {
    const result = validateHandoverTasks([
        { ...validTask, assigneeAccountId: 'test-user' },
    ]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_TASK_FIELDS');
});

test('rejects duplicate task titles', () => {
    const result = validateHandoverTasks([
        validTask,
        { ...validTask },
    ]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'DUPLICATE_TASK');
});

test('detects duplicate titles despite case and spacing', () => {
    const result = validateHandoverTasks([
        validTask,
        {
            ...validTask,
            title: ' document  payment recovery procedures ',
        },
    ]);

    assert.equal(result.success, false);
    assert.equal(result.code, 'DUPLICATE_TASK');
});

test('trims surrounding whitespace', () => {
    const result = validateHandoverTasks([
        { ...validTask, title: '  Document procedures  ' },
    ]);

    assert.equal(result.success, true);
    assert.equal(result.tasks[0].title, 'Document procedures');
});

// ---------------------------------------
// Draft storage tests
// ---------------------------------------

test('saves a valid draft successfully', async () => {
    const { service, records } = makeService();

    const result = await service.saveDrafts(validRequest);

    assert.equal(result.success, true);
    assert.equal(result.taskCount, 1);
    assert.equal(records.size, 1);
});

test('forces all drafts and tasks to pending approval', async () => {
    const { service } = makeService();

    const result = await service.saveDrafts(validRequest);

    assert.equal(result.status, 'pending_approval');
    assert.equal(result.tasks[0].status, 'pending_approval');
    assert.equal(result.requiresHumanApproval, true);
});

test('does not assign a Jira issue before approval', async () => {
    const { service } = makeService();

    const result = await service.saveDrafts(validRequest);

    assert.equal(result.tasks[0].jiraIssueKey, null);
});

test('generates unique draft and task identifiers', async () => {
    const { service } = makeService();

    const result = await service.saveDrafts({
        ...validRequest,
        tasks: [
            validTask,
            { ...validTask, title: 'Confirm backup owner' },
        ],
    });

    const ids = [
        result.draftId,
        ...result.tasks.map((task) => task.taskId),
    ];

    assert.equal(new Set(ids).size, 3);
});

test('rejects invalid employee cases', async () => {
    const { service, records } = makeService();

    const result = await service.saveDrafts({
        ...validRequest,
        caseId: 'unknown-case',
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_CASE');
    assert.equal(records.size, 0);
});

test('rejects missing requester identity', async () => {
    const { service, records } = makeService();

    const result = await service.saveDrafts({
        ...validRequest,
        requesterAccountId: undefined,
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'UNAUTHORIZED');
    assert.equal(records.size, 0);
});

test('rejects inactive offboarding cases', async () => {
    const { service, records } = makeService({
        caseRecord: {
            ...DEFAULT_DEMO_CASE,
            status: 'closed',
        },
    });

    const result = await service.saveDrafts(validRequest);

    assert.equal(result.success, false);
    assert.equal(result.code, 'CASE_UNAVAILABLE');
    assert.equal(records.size, 0);
});

test('does not expose requester identity in responses', async () => {
    const { service } = makeService();

    const result = await service.saveDrafts(validRequest);

    assert.equal(
        JSON.stringify(result).includes(
            validRequest.requesterAccountId
        ),
        false
    );
});

test('handles storage failures safely', async () => {
    const { service } = makeService({
        storageFailure: true,
    });

    const result = await service.saveDrafts(validRequest);

    assert.equal(result.success, false);
    assert.equal(result.code, 'DRAFT_STORAGE_FAILED');

    assert.equal(
        JSON.stringify(result).includes(
            'Simulated storage failure'
        ),
        false
    );
});