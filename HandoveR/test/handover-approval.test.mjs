
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    createHandoverApprovalService,
} from '../src/services/handover-approval-service.js';

import {
    DEFAULT_DEMO_CASE,
} from '../src/config.js';

const CASE_ID = DEFAULT_DEMO_CASE.caseId;
const DRAFT_ID = 'draft-001';
const TASK_ID = 'task-001';
const REVIEWER_ID = 'reviewer-001';
const REVIEWED_AT = '2026-12-19T12:00:00.000Z';

const DRAFT_KEY =
    `handover-draft:${CASE_ID}:${DRAFT_ID}`;

const LOCK_KEY =
    `handover-review-lock:${CASE_ID}:${DRAFT_ID}`;

const CONTEXT = {
    accountId: REVIEWER_ID,
};

const PAYLOAD = {
    caseId: CASE_ID,
    draftId: DRAFT_ID,
    taskId: TASK_ID,
    decision: 'approve',
};

// Creates an independent test environment for each test.
function setup(options = {}) {
    const task = {
        taskId: TASK_ID,
        title: 'Document payment recovery procedures',
        priority: 'High',
        reason: 'Recovery documentation is incomplete.',
        expectedDeliverable: 'Updated recovery guide.',
        supportingEvidence: 'Jira issue HDO-6',
        status: 'pending_approval',
        jiraIssueKey: null,
        ...options.task,
    };

    const draft = {
        caseId: CASE_ID,
        draftId: DRAFT_ID,
        status: 'pending_approval',
        requiresHumanApproval: true,
        tasks: [
            task,
            {
                ...task,
                taskId: 'task-002',
                title: 'Document database rollback',
            },
        ],
        ...options.draft,
    };

    const records = new Map([
        [DRAFT_KEY, structuredClone(draft)],
    ]);

    const calls = {
        get: 0,
        set: 0,
        delete: 0,
        draftWrites: 0,
    };

    // Mock KVS with isolated storage and atomic lock claims.
    const store = {
        async get(key) {
            calls.get++;

            if (options.failRead && key === DRAFT_KEY) {
                throw new Error('Storage read failed');
            }

            return structuredClone(records.get(key));
        },

        async set(key, value, settings = {}) {
            calls.set++;

            if (
                settings.keyPolicy === 'FAIL_IF_EXISTS'
                && records.has(key)
            ) {
                throw new Error('Key already exists');
            }

            if (key === DRAFT_KEY) {
                calls.draftWrites++;

                if (options.failWrite) {
                    throw new Error('Storage write failed');
                }
            }

            records.set(key, structuredClone(value));
        },

        async delete(key) {
            calls.delete++;

            if (options.failDelete) {
                throw new Error('Lock cleanup failed');
            }

            records.delete(key);
        },
    };

    const caseService = {
        async getDemoCase() {
            return {
                ...DEFAULT_DEMO_CASE,
                ...options.caseRecord,
            };
        },
    };

    const authorize = (context) => ({
        authorized:
            context?.accountId === REVIEWER_ID,
        requesterAccountId: context?.accountId,
    });

    const service = createHandoverApprovalService({
        store,
        caseService,
        authorize,
        generateId: () => 'review-lock-001',
        now: () => REVIEWED_AT,
    });

    return {
        service,
        records,
        calls,
    };
}

// 1. Successful approval.
test('approves a pending handover task', async () => {
    const { service, records } = setup();

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.success, true);
    assert.equal(result.status, 'approved');

    const saved = records.get(DRAFT_KEY);

    assert.equal(saved.tasks[0].status, 'approved');
});

// 2. Successful rejection.
test('rejects a pending handover task', async () => {
    const { service, records } = setup();

    const result = await service.reviewTask(
        {
            ...PAYLOAD,
            decision: 'reject',
        },
        CONTEXT
    );

    assert.equal(result.success, true);
    assert.equal(result.status, 'rejected');

    assert.equal(
        records.get(DRAFT_KEY).tasks[0].status,
        'rejected'
    );
});

// 3. Reviewer audit information.
test('records reviewer identity and review timestamp', async () => {
    const { service, records } = setup();

    await service.reviewTask(PAYLOAD, CONTEXT);

    const task = records.get(DRAFT_KEY).tasks[0];

    assert.equal(task.reviewedBy, REVIEWER_ID);
    assert.equal(task.reviewedAt, REVIEWED_AT);
    assert.equal(task.reviewDecision, 'approve');
});

// 4. Trusted requester identity.
test('ignores requester identity supplied by frontend', async () => {
    const { service, records } = setup();

    await service.reviewTask(
        {
            ...PAYLOAD,
            requesterAccountId: 'fake-reviewer',
            reviewedBy: 'fake-reviewer',
        },
        CONTEXT
    );

    assert.equal(
        records.get(DRAFT_KEY).tasks[0].reviewedBy,
        REVIEWER_ID
    );
});

// 5. Unauthorised requester.
test('rejects unauthorised requesters before storage access', async () => {
    const { service, calls } = setup();

    const result = await service.reviewTask(
        PAYLOAD,
        {
            accountId: 'unauthorised-user',
        }
    );

    assert.equal(result.success, false);
    assert.equal(result.code, 'UNAUTHORIZED');
    assert.equal(calls.get, 0);
    assert.equal(calls.set, 0);
});

// 6. Missing requester identity.
test('rejects missing requester identity', async () => {
    const { service } = setup();

    const result = await service.reviewTask(
        PAYLOAD,
        {}
    );

    assert.equal(result.success, false);
    assert.equal(result.code, 'UNAUTHORIZED');
});

// 7. Invalid case.
test('rejects invalid offboarding cases', async () => {
    const { service, calls } = setup();

    const result = await service.reviewTask(
        {
            ...PAYLOAD,
            caseId: 'another-case',
        },
        CONTEXT
    );

    assert.equal(result.code, 'INVALID_CASE');
    assert.equal(calls.set, 0);
});

// 8. Inactive case.
test('rejects inactive offboarding cases', async () => {
    const { service, calls } = setup({
        caseRecord: {
            status: 'inactive',
        },
    });

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.code, 'CASE_UNAVAILABLE');
    assert.equal(calls.set, 0);
});

// 9. Invalid draft identifier.
test('rejects invalid draft identifiers', async () => {
    const { service } = setup();

    const result = await service.reviewTask(
        {
            ...PAYLOAD,
            draftId: '../invalid',
        },
        CONTEXT
    );

    assert.equal(result.code, 'INVALID_IDENTIFIER');
});

// 10. Invalid task identifier.
test('rejects invalid task identifiers', async () => {
    const { service } = setup();

    const result = await service.reviewTask(
        {
            ...PAYLOAD,
            taskId: '',
        },
        CONTEXT
    );

    assert.equal(result.code, 'INVALID_IDENTIFIER');
});

// 11. Invalid decision.
test('rejects unsupported review decisions', async () => {
    const { service, calls } = setup();

    const result = await service.reviewTask(
        {
            ...PAYLOAD,
            decision: 'create',
        },
        CONTEXT
    );

    assert.equal(result.code, 'INVALID_DECISION');
    assert.equal(calls.set, 0);
});

// 12. Missing payload.
test('handles missing review payload safely', async () => {
    const { service } = setup();

    const result = await service.reviewTask(
        undefined,
        CONTEXT
    );

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_CASE');
});

// 13. Missing draft.
test('rejects missing stored drafts', async () => {
    const { service, records } = setup();

    records.delete(DRAFT_KEY);

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.code, 'DRAFT_NOT_FOUND');
    assert.equal(records.has(LOCK_KEY), false);
});

// 14. Missing task.
test('rejects missing stored tasks', async () => {
    const { service } = setup();

    const result = await service.reviewTask(
        {
            ...PAYLOAD,
            taskId: 'missing-task',
        },
        CONTEXT
    );

    assert.equal(result.code, 'TASK_NOT_FOUND');
});

// 15. Already approved task.
test('prevents reviewing an already approved task', async () => {
    const { service, calls } = setup({
        task: {
            status: 'approved',
        },
    });

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.code, 'TASK_ALREADY_REVIEWED');
    assert.equal(calls.draftWrites, 0);
});

// 16. Already rejected task.
test('prevents approving a previously rejected task', async () => {
    const { service } = setup({
        task: {
            status: 'rejected',
        },
    });

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.code, 'TASK_ALREADY_REVIEWED');
});

// 17. Malformed stored task.
test('rejects invalid stored recommendation content', async () => {
    const { service, calls } = setup({
        task: {
            title: '',
        },
    });

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.code, 'INVALID_TASK_RECORD');
    assert.equal(calls.draftWrites, 0);
});

// 18. Malformed draft.
test('rejects drafts without mandatory human approval', async () => {
    const { service } = setup({
        draft: {
            requiresHumanApproval: false,
        },
    });

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.code, 'INVALID_DRAFT_RECORD');
});

// 19. Preserve other tasks.
test('preserves other tasks within the same draft', async () => {
    const { service, records } = setup();

    const original = structuredClone(
        records.get(DRAFT_KEY).tasks[1]
    );

    await service.reviewTask(PAYLOAD, CONTEXT);

    assert.deepEqual(
        records.get(DRAFT_KEY).tasks[1],
        original
    );
});

// 20. Preserve original recommendation.
test('does not accept replacement recommendation content', async () => {
    const { service, records } = setup();

    const originalTitle =
        records.get(DRAFT_KEY).tasks[0].title;

    await service.reviewTask(
        {
            ...PAYLOAD,
            title: 'Injected task title',
            priority: 'Low',
        },
        CONTEXT
    );

    const task = records.get(DRAFT_KEY).tasks[0];

    assert.equal(task.title, originalTitle);
    assert.equal(task.priority, 'High');
});

// 21. Successful lock cleanup.
test('releases the review lock after a successful decision', async () => {
    const { service, records } = setup();

    await service.reviewTask(PAYLOAD, CONTEXT);

    assert.equal(records.has(LOCK_KEY), false);
});

// 22. Existing lock.
test('does not overwrite an existing review lock', async () => {
    const { service, records, calls } = setup();

    records.set(LOCK_KEY, {
        lockId: 'another-reviewer-lock',
    });

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.code, 'REVIEW_LOCK_UNAVAILABLE');
    assert.equal(calls.draftWrites, 0);

    assert.equal(
        records.get(LOCK_KEY).lockId,
        'another-reviewer-lock'
    );
});

// 23. Concurrent conflicting decisions.
test('allows only one concurrent decision on the same task', async () => {
    const { service, calls, records } = setup();

    const results = await Promise.all([
        service.reviewTask(PAYLOAD, CONTEXT),

        service.reviewTask(
            {
                ...PAYLOAD,
                decision: 'reject',
            },
            CONTEXT
        ),
    ]);

    assert.equal(
        results.filter((result) => result.success).length,
        1
    );

    assert.equal(calls.draftWrites, 1);

    const winner = results.find(
        (result) => result.success
    );

    assert.equal(
        records.get(DRAFT_KEY).tasks[0].status,
        winner.status
    );
});

// 24. Concurrent decisions on different tasks.
test('prevents concurrent updates from overwriting another task', async () => {
    const { service, records } = setup();

    const secondPayload = {
        ...PAYLOAD,
        taskId: 'task-002',
        decision: 'reject',
    };

    const results = await Promise.all([
        service.reviewTask(PAYLOAD, CONTEXT),
        service.reviewTask(secondPayload, CONTEXT),
    ]);

    assert.equal(
        results.filter((result) => result.success).length,
        1
    );

    // Retry the blocked decision after the lock is released.
    const retryPayload = results[0].success
        ? secondPayload
        : PAYLOAD;

    const retry = await service.reviewTask(
        retryPayload,
        CONTEXT
    );

    assert.equal(retry.success, true);

    const tasks = records.get(DRAFT_KEY).tasks;

    assert.equal(tasks[0].status, 'approved');
    assert.equal(tasks[1].status, 'rejected');
});

// 25. Storage read failure.
test('handles storage read failures and releases the lock', async () => {
    const { service, records } = setup({
        failRead: true,
    });

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.code, 'TASK_REVIEW_FAILED');
    assert.equal(records.has(LOCK_KEY), false);
});

// 26. Uncertain storage write.
test('retains the lock after an uncertain storage write', async () => {
    const { service, records } = setup({
        failWrite: true,
    });

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.code, 'REVIEW_OUTCOME_UNCERTAIN');
    assert.equal(records.has(LOCK_KEY), true);
});

// 27. Failed lock cleanup.
test('retains the lock when cleanup fails', async () => {
    const { service, records } = setup({
        failDelete: true,
    });

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.success, true);
    assert.equal(records.has(LOCK_KEY), true);

    assert.equal(
        records.get(DRAFT_KEY).tasks[0].status,
        'approved'
    );
});

// 28. Protect reviewer identity.
test('does not expose reviewer account IDs in the response', async () => {
    const { service } = setup();

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.success, true);

    assert.equal(
        JSON.stringify(result).includes(REVIEWER_ID),
        false
    );
});

// 29. Separate approval from Jira creation.
test('approval does not assign a Jira issue key', async () => {
    const { service, records } = setup();

    const result = await service.reviewTask(
        PAYLOAD,
        CONTEXT
    );

    assert.equal(result.jiraIssueKey, null);

    assert.equal(
        records.get(DRAFT_KEY).tasks[0].jiraIssueKey,
        null
    );
});

// 30. Preserve mandatory human approval policy.
test('preserves the mandatory human approval policy', async () => {
    const { service, records } = setup();

    const result = await service.reviewTask(
        {
            ...PAYLOAD,
            requiresHumanApproval: false,
        },
        CONTEXT
    );

    assert.equal(result.requiresHumanApproval, true);

    assert.equal(
        records.get(DRAFT_KEY).requiresHumanApproval,
        true
    );
});
