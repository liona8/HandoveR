
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    createGetJiraIssueEvidenceAction,
} from '../src/actions/getJiraIssueEvidence.js';

import { DEFAULT_DEMO_CASE } from '../src/config.js';

const employeeId = 'test-employee-123';
const payload = { issueKey: 'HDO-6' };

function makeAction({
    authorized = true,
    assignee = { accountId: employeeId },
    mapping = {
        jiraAccountId: employeeId,
        isDemoMapping: true,
    },
    caseRecord = DEFAULT_DEMO_CASE,
    httpStatus = 200,
    returnedKey = 'HDO-6',
} = {}) {
    const calls = [];

    const action = createGetJiraIssueEvidenceAction({
        authorize: () => ({
            authorized,
            requesterAccountId: 'test-requester-123',
        }),

        caseService: {
            async getDemoCase() {
                calls.push('case');
                return caseRecord;
            },

            async getDemoMapping() {
                calls.push('mapping');
                return mapping;
            },
        },

        getJiraClient: () => ({
            async requestJira() {
                calls.push('jira');

                return {
                    ok: httpStatus === 200,
                    status: httpStatus,

                    async json() {
                        return {
                            key: returnedKey,
                            fields: {
                                summary: 'Payment recovery evidence',
                                status: { name: 'To Do' },
                                description: null,
                                duedate: null,
                                labels: [],
                                assignee,
                            },
                        };
                    },
                };
            },
        }),
    });

    return { action, calls };
}

test('allows evidence assigned to the mapped employee', async () => {
    const { action } = makeAction();
    const result = await action(payload, {});

    assert.equal(result.success, true);
    assert.equal(result.issue.key, 'HDO-6');
    assert.equal(result.requiresHumanApproval, true);

    assert.equal(
        JSON.stringify(result).includes(employeeId),
        false
    );
});

test('rejects unauthorized requesters before data access', async () => {
    const { action, calls } = makeAction({
        authorized: false,
    });

    const result = await action(payload, {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'UNAUTHORIZED');
    assert.equal(calls.length, 0);
});

test('rejects issues assigned to another employee', async () => {
    const { action } = makeAction({
        assignee: { accountId: 'another-employee' },
    });

    const result = await action(payload, {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'EVIDENCE_NOT_AUTHORIZED');
    assert.equal(result.issue, undefined);
});

test('rejects unassigned Jira issues', async () => {
    const { action } = makeAction({
        assignee: null,
    });

    const result = await action(payload, {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'EVIDENCE_NOT_AUTHORIZED');
});

test('rejects missing employee mapping', async () => {
    const { action, calls } = makeAction({
        mapping: null,
    });

    const result = await action(payload, {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'MAPPING_UNAVAILABLE');
    assert.equal(calls.includes('jira'), false);
});

test('preserves Jira permission denial', async () => {
    const { action } = makeAction({
        httpStatus: 403,
    });

    const result = await action(payload, {});

    assert.equal(result.success, false);
    assert.equal(result.status, 403);
    assert.equal(result.issue, undefined);
});

test('rejects inactive offboarding cases', async () => {
    const { action, calls } = makeAction({
        caseRecord: {
            ...DEFAULT_DEMO_CASE,
            status: 'inactive',
        },
    });

    const result = await action(payload, {});

    assert.equal(result.code, 'CASE_UNAVAILABLE');
    assert.equal(calls.includes('jira'), false);
});

test('rejects Jira issues outside the demo project', async () => {
    const { action, calls } = makeAction();

    const result = await action({
        issueKey: 'OTHER-123',
    }, {});

    assert.equal(result.success, false);
    assert.equal(calls.length, 0);
});

test('rejects mismatched Jira response keys', async () => {
    const { action } = makeAction({
        returnedKey: 'HDO-99',
    });

    const result = await action(payload, {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'EVIDENCE_NOT_AUTHORIZED');
});
