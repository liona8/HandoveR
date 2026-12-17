import test from 'node:test';
import assert from 'node:assert/strict';

import {
    createSaveHandoverDraftsAction,
} from '../src/actions/saveHandoverDrafts.js';

import {
    DEFAULT_DEMO_CASE,
} from '../src/config.js';

// Fictional task recommendation.
const validTask = {
    title: 'Document Payment Recovery Procedures',
    priority: 'High',
    reason: 'Recovery documentation is incomplete.',
    expectedDeliverable: 'Updated troubleshooting guide.',
    supportingEvidence: 'HDO-6',
};

const validPayload = {
    caseId: DEFAULT_DEMO_CASE.caseId,
    tasksJson: JSON.stringify([validTask]),
};

const trustedAccountId = 'test-requester-123';

// Create an isolated action with simulated dependencies.
function makeAction({
    authorized = true,
    storageFailure = false,
    serviceResult,
} = {}) {
    const calls = [];
    const authorizationCalls = [];

    const action = createSaveHandoverDraftsAction({
        authorize(context) {
            authorizationCalls.push(context);

            return authorized
                ? {
                    authorized: true,
                    requesterAccountId: trustedAccountId,
                }
                : {
                    authorized: false,
                };
        },

        draftService: {
            async saveDrafts(input) {
                calls.push(input);

                if (storageFailure) {
                    throw new Error('Internal storage error');
                }

                return serviceResult ?? {
                    success: true,
                    draftId: 'test-draft-001',
                    caseId: input.caseId,
                    status: 'pending_approval',
                    taskCount: input.tasks.length,
                    tasks: input.tasks.map((task) => ({
                        ...task,
                        status: 'pending_approval',
                        jiraIssueKey: null,
                    })),
                    requiresHumanApproval: true,
                };
            },
        },
    });

    return { action, calls, authorizationCalls };
}

// ---------------------------------------
// Authorisation tests
// ---------------------------------------

test('allows an authorised requester to save drafts', async () => {
    const { action, calls } = makeAction();

    const result = await action(validPayload, {});

    assert.equal(result.success, true);
    assert.equal(calls.length, 1);
});

test('rejects unauthorised requesters', async () => {
    const { action, calls } = makeAction({
        authorized: false,
    });

    const result = await action(validPayload, {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'UNAUTHORIZED');
    assert.equal(calls.length, 0);
});

test('uses trusted context instead of payload identity', async () => {
    const { action, calls } = makeAction();

    await action({
        ...validPayload,
        requesterAccountId: 'untrusted-account',
    }, {});

    assert.equal(
        calls[0].requesterAccountId,
        trustedAccountId
    );
});

test('passes Forge context to the authorisation helper', async () => {
    const { action, authorizationCalls } = makeAction();

    const context = {
        principal: {
            accountId: trustedAccountId,
        },
    };

    await action(validPayload, context);

    assert.equal(authorizationCalls[0], context);
});

// ---------------------------------------
// Input validation tests
// ---------------------------------------

test('rejects missing payload', async () => {
    const { action, calls } = makeAction();

    const result = await action(undefined, {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_CASE');
    assert.equal(calls.length, 0);
});

test('rejects empty case identifiers', async () => {
    const { action, calls } = makeAction();

    const result = await action({
        ...validPayload,
        caseId: '',
    }, {});

    assert.equal(result.code, 'INVALID_CASE');
    assert.equal(calls.length, 0);
});

test('rejects oversized case identifiers', async () => {
    const { action, calls } = makeAction();

    const result = await action({
        ...validPayload,
        caseId: 'A'.repeat(101),
    }, {});

    assert.equal(result.code, 'INVALID_CASE');
    assert.equal(calls.length, 0);
});

test('rejects missing task JSON', async () => {
    const { action, calls } = makeAction();

    const result = await action({
        caseId: DEFAULT_DEMO_CASE.caseId,
    }, {});

    assert.equal(result.code, 'INVALID_TASK_INPUT');
    assert.equal(calls.length, 0);
});

test('rejects non-string task input', async () => {
    const { action, calls } = makeAction();

    const result = await action({
        ...validPayload,
        tasksJson: [validTask],
    }, {});

    assert.equal(result.code, 'INVALID_TASK_INPUT');
    assert.equal(calls.length, 0);
});

test('rejects oversized task JSON', async () => {
    const { action, calls } = makeAction();

    const result = await action({
        ...validPayload,
        tasksJson: 'A'.repeat(50001),
    }, {});

    assert.equal(result.code, 'INVALID_TASK_INPUT');
    assert.equal(calls.length, 0);
});

test('rejects malformed JSON', async () => {
    const { action, calls } = makeAction();

    const result = await action({
        ...validPayload,
        tasksJson: '{invalid-json',
    }, {});

    assert.equal(result.code, 'INVALID_JSON');
    assert.equal(calls.length, 0);
});

test('parses JSON before passing tasks to storage', async () => {
    const { action, calls } = makeAction();

    await action(validPayload, {});

    assert.deepEqual(calls[0].tasks, [validTask]);
});

// ---------------------------------------
// Approval and error handling tests
// ---------------------------------------

test('preserves mandatory human approval', async () => {
    const { action } = makeAction();

    const result = await action(validPayload, {});

    assert.equal(result.status, 'pending_approval');
    assert.equal(result.requiresHumanApproval, true);
});

test('does not pass payload approval settings to storage', async () => {
    const { action, calls } = makeAction();

    await action({
        ...validPayload,
        status: 'approved',
        requiresHumanApproval: false,
    }, {});

    assert.equal(calls[0].status, undefined);
    assert.equal(
        calls[0].requiresHumanApproval,
        undefined
    );
});

test('preserves storage validation failures', async () => {
    const { action } = makeAction({
        serviceResult: {
            success: false,
            code: 'DUPLICATE_TASK',
            error: 'Duplicate task titles.',
        },
    });

    const result = await action(validPayload, {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'DUPLICATE_TASK');
});

test('handles unexpected storage errors safely', async () => {
    const { action } = makeAction({
        storageFailure: true,
    });

    const result = await action(validPayload, {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'DRAFT_SAVE_FAILED');

    assert.equal(
        JSON.stringify(result).includes(
            'Internal storage error'
        ),
        false
    );
});

test('confirms that no Jira issues have been created', async () => {
    const { action } = makeAction();

    const result = await action(validPayload, {});

    assert.equal(result.tasks[0].jiraIssueKey, null);

    assert.match(
        result.message,
        /No Jira issues have been created/
    );
});