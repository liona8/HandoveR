import test from "node:test";
import assert from "node:assert/strict";
import { createJiraTaskCreationService } from "../src/services/jira-task-creation-service.js";

const identity = { accountId: "trusted-user-123" };
const draft = {
  draftId: "draft-1",
  caseId: "case-1",
  status: "active",
  tasks: [
    {
      taskId: "task-1",
      title: "Document recovery",
      priority: "High",
      reason: "Recovery details are missing.",
      expectedDeliverable: "A recovery guide.",
      supportingEvidence: "HDO-8",
      status: "approved",
      jiraIssueKey: null,
    },
  ],
};

const makeHarness = ({
  status = 201,
  jiraBody = { key: "HDO-123" },
  authorize = () => ({
    authorized: true,
    requesterAccountId: identity.accountId,
  }),
  authorizeRecovery = () => ({
    authorized: true,
    requesterAccountId: identity.accountId,
  }),
  storeFailureKey,
  beforeResponse,
} = {}) => {
  const records = new Map([
    [`handover-draft:case-1:draft-1`, structuredClone(draft)],
  ]);
  const requests = [];
  const store = {
    async get(key) {
      return records.get(key);
    },
    async set(key, value, options) {
      if (storeFailureKey === key) throw new Error("storage failure");
      if (options?.keyPolicy === "FAIL_IF_EXISTS" && records.has(key))
        throw new Error("already exists");
      records.set(key, structuredClone(value));
    },
    async delete(key) {
      records.delete(key);
    },
  };
  const trackingStore = store;

const transact = () => {
  let operation;

  const builder = {
    set(key, value, options) {
      operation = { type: "set", key, value, options };
      return builder;
    },

    delete(key, options) {
      operation = { type: "delete", key, options };
      return builder;
    },

    async execute() {
      const { type, key, value, options } = operation;
      const current = records.get(key);
      const conditions = options.conditions.filters();

      const matches = current && conditions.every(({ property, values }) =>
        values.includes(current[property])
      );

      if (!matches) {
        throw new Error("Transaction condition failed");
      }

      if (type === "set") {
        records.set(key, structuredClone(value));
      } else {
        records.delete(key);
      }
    },
  };

  return builder;
};
  const jiraClient = () => ({
    async requestJira(path, options) {
      requests.push({ path: String(path), options });
      if (beforeResponse) await beforeResponse();
      return {
        ok: status >= 200 && status < 300,
        status,
        async json() {
          return jiraBody;
        },
      };
    },
  });

  const caseService = {
    async getDemoCase() {
      return {
        caseId: "case-1",
        status: "active",
        isDemoMapping: true,
      };
    },
  };

const service = createJiraTaskCreationService({
  store,
  trackingStore,
  transact,
  caseService,
  jiraClient,
  authorize,
  authorizeRecovery,
  generateId: () => "attempt-1",
  now: () => new Date().toISOString(),
  log: { info() {}, warn() {}, error() {} },
});

const refs = { caseId: "case-1", draftId: "draft-1", taskId: "task-1" };

test("creates a Jira Task from approved stored data and persists issue key", async () => {
  const { service, records, requests } = makeHarness();
  const result = await service.createApprovedTask(
    { ...refs, approved: true, title: "Untrusted title" },
    identity,
  );
  assert.equal(result.success, true);
  assert.equal(result.issueKey, "HDO-123");
  const requestBody = JSON.parse(requests[0].options.body);
  assert.deepEqual(requestBody.fields.project, { key: "HDO" });
  assert.deepEqual(requestBody.fields.issuetype, { name: "Task" });
  assert.equal(requestBody.fields.summary, "Document recovery");
  assert.deepEqual(requestBody.fields.priority, { name: "High" });
  assert.equal(requestBody.fields.description.type, "doc");
  assert.match(
    JSON.stringify(requestBody.fields.description),
    /Recovery details are missing/,
  );
  assert.equal(
    records.get("jira-task-creation:case-1:draft-1:task-1").jiraIssueKey,
    "HDO-123",
  );
});

test("rejects pending and rejected stored tasks regardless of caller approval fields", async () => {
  for (const taskStatus of ["pending_approval", "rejected"]) {
    const harness = makeHarness();
    harness.records.get("handover-draft:case-1:draft-1").tasks[0].status =
      taskStatus;
    const result = await harness.service.createApprovedTask(
      { ...refs, approved: true },
      identity,
    );
    assert.equal(result.code, "TASK_NOT_APPROVED");
    assert.equal(harness.requests.length, 0);
  }
});

test("rejects unauthorized requesters before storage or Jira operations", async () => {
  const { service, requests } = makeHarness({
    authorize: () => ({ authorized: false }),
  });
  const result = await service.createApprovedTask(refs, identity);
  assert.equal(result.code, "UNAUTHORIZED");
  assert.equal(requests.length, 0);
});

test("repeated requests return the stored issue without another create", async () => {
  const harness = makeHarness();
  await harness.service.createApprovedTask(refs, identity);
  const result = await harness.service.createApprovedTask(refs, identity);
  assert.equal(result.issueKey, "HDO-123");
  assert.equal(result.alreadyCreated, true);
  assert.equal(harness.requests.length, 1);
});

test("concurrent creation requests submit one Jira create call", async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const harness = makeHarness({ beforeResponse: () => gate });
  const first = harness.service.createApprovedTask(refs, identity);
  await new Promise((resolve) => setImmediate(resolve));
  const second = await harness.service.createApprovedTask(refs, identity);
  release();
  await first;
  assert.equal(second.code, "CREATION_IN_PROGRESS");
  assert.equal(harness.requests.length, 1);
});

test("maps Jira permission, validation, rate-limit, and server errors safely", async () => {
  for (const [status, expected, underlying] of [
    [401, "JIRA_PERMISSION_DENIED"],
    [403, "JIRA_PERMISSION_DENIED"],
    [400, "JIRA_VALIDATION_FAILED"],
    [429, "JIRA_OUTCOME_UNCERTAIN", "JIRA_RATE_LIMITED"],
    [503, "JIRA_OUTCOME_UNCERTAIN", "JIRA_SERVER_ERROR"],
  ]) {
    const harness = makeHarness({ status });
    const result = await harness.service.createApprovedTask(refs, identity);
    assert.equal(result.code, expected);
    if (underlying) assert.equal(result.jiraErrorCode, underlying);
  }
});

test("rejects missing drafts, missing tasks, and non-HDO configuration", async () => {
  const missingDraft = makeHarness();
  missingDraft.records.delete("handover-draft:case-1:draft-1");
  assert.equal(
    (await missingDraft.service.createApprovedTask(refs, identity)).code,
    "DRAFT_NOT_FOUND",
  );

  const missingTask = makeHarness();
  assert.equal(
    (
      await missingTask.service.createApprovedTask(
        { ...refs, taskId: "other-task" },
        identity,
      )
    ).code,
    "TASK_NOT_FOUND",
  );

  const wrongProject = createJiraTaskCreationService({
    store: {
      async get() {
        return structuredClone(draft);
      },
      async set() { },
    },
    projectKey: () => "OTHER",
    authorize: () => ({
      authorized: true,
      requesterAccountId: identity.accountId,
    }),
    caseService: {
      async getDemoCase() {
        return {
          caseId: "case-1",
          status: "active",
          isDemoMapping: true,
        };
      },
    },
  });
  assert.equal(
    (await wrongProject.createApprovedTask(refs, identity)).code,
    "INVALID_PROJECT",
  );
});

test("reconciles an uncertain result from the stable Jira marker", async () => {
  const harness = makeHarness();
  const key = "jira-task-creation:case-1:draft-1:task-1";
  harness.records.set(key, {
    status: "uncertain",
    marker: "case-1-draft-1-task-1",
    jiraIssueKey: null,
  });
  harness.service = createJiraTaskCreationService({
    store: {
      async get(storageKey) {
        return harness.records.get(storageKey);
      },
      async set(storageKey, value) {
        harness.records.set(storageKey, value);
      },
    },
    jiraClient: () => ({
      async requestJira() {
        return {
          ok: true,
          async json() {
            return {
              issues: [
                {
                  key: "HDO-77",
                  fields: {
                    description: {
                      content: [
                        {
                          content: [
                            { text: "HANDOVER-CREATION:case-1-draft-1-task-1" },
                          ],
                        },
                      ],
                    },
                  },
                },
              ],
            };
          },
        };
      },
    }),
    authorize: () => ({
      authorized: true,
      requesterAccountId: identity.accountId,
    }),
    caseService: {
      async getDemoCase() {
        return {
          caseId: "case-1",
          status: "active",
          isDemoMapping: true,
        };
      },
    },
  });
  const result = await harness.service.createApprovedTask(refs, identity);
  assert.equal(result.issueKey, "HDO-77");
  assert.equal(result.reconciled, true);
  assert.equal(harness.records.get(key).status, "created");
});

test("does not blindly retry an ambiguous network outcome", async () => {
  const harness = makeHarness();
  harness.service = createJiraTaskCreationService({
    store: {
      ...harness.records,
      async get(key) {
        return harness.records.get(key);
      },
      async set(key, value, options) {
        if (options?.keyPolicy === "FAIL_IF_EXISTS" && harness.records.has(key))
          throw new Error("exists");
        harness.records.set(key, value);
      },
    },
    authorize: () => ({
      authorized: true,
      requesterAccountId: identity.accountId,
    }),
    jiraClient: () => ({
      async requestJira() {
        throw new Error("timeout");
      },
    }),
    generateId: () => "attempt-timeout",
    log: { info() { }, warn() { }, error() { } },
    caseService: {
      async getDemoCase() {
        return {
          caseId: "case-1",
          status: "active",
          isDemoMapping: true,
        };
      },
    },
  });
  const first = await harness.service.createApprovedTask(refs, identity);
  const second = await harness.service.createApprovedTask(refs, identity);
  assert.equal(first.code, "JIRA_OUTCOME_UNCERTAIN");
  assert.equal(second.code, "CREATION_UNCERTAIN");
});

test("rejects unsupported priority without calling Jira", async () => {
  const harness = makeHarness();
  harness.records.get("handover-draft:case-1:draft-1").tasks[0].priority =
    "Critical";
  const result = await harness.service.createApprovedTask(refs, identity);
  assert.equal(result.code, "INVALID_PRIORITY");
  assert.equal(harness.requests.length, 0);
});

test("keeps an uncertain state when Jira succeeds but tracking persistence fails", async () => {
  const harness = makeHarness();
  const trackingKey = "jira-task-creation:case-1:draft-1:task-1";
  const originalSet = harness.records.set.bind(harness.records);
  let trackingWrites = 0;
  // Allow the claim and fail the post-Jira completion write.
  const store = {
    async get(key) {
      return harness.records.get(key);
    },
    async set(key, value, options) {
      if (
        key === trackingKey &&
        options?.keyPolicy === "OVERRIDE" &&
        ++trackingWrites > 0
      )
        throw new Error("tracking write failed");
      if (options?.keyPolicy === "FAIL_IF_EXISTS" && harness.records.has(key))
        throw new Error("exists");
      originalSet(key, value);
    },
  };
  const service = createJiraTaskCreationService({
    store,
    jiraClient: () => ({
      async requestJira() {
        return {
          ok: true,
          status: 201,
          async json() {
            return { key: "HDO-123" };
          },
        };
      },
    }),
    authorize: () => ({
      authorized: true,
      requesterAccountId: identity.accountId,
    }),
    generateId: () => "attempt-persist",
    log: { info() { }, warn() { }, error() { } },
    caseService: {
      async getDemoCase() {
        return {
          caseId: "case-1",
          status: "active",
          isDemoMapping: true,
        };
      },
    },
  });
  const result = await service.createApprovedTask(refs, identity);
  assert.equal(result.code, "CREATION_UNCERTAIN");
});


const trackingKey = "jira-task-creation:case-1:draft-1:task-1";

test("rejects recovery from unauthorized requesters", async () => {
  const harness = makeHarness({
    authorizeRecovery: () => ({ authorized: false }),
  });

  harness.records.set(trackingKey, {
    status: "failed",
    lastErrorCode: "JIRA_PERMISSION_DENIED",
    marker: "case-1-draft-1-task-1",
    attemptId: "attempt-1",
  });

  const result = await harness.service.recoverFailedTaskCreation(
    refs,
    identity,
  );

  assert.equal(result.code, "UNAUTHORIZED");
  assert.equal(harness.records.has(trackingKey), true);
  assert.equal(harness.requests.length, 0);
});

test("recovers a definite Jira permission failure when no issue exists", async () => {
  const harness = makeHarness({
    status: 200,
    jiraBody: { issues: [] },
  });

  harness.records.set(trackingKey, {
    status: "failed",
    lastErrorCode: "JIRA_PERMISSION_DENIED",
    marker: "case-1-draft-1-task-1",
    attemptId: "attempt-1",
  });

  const result = await harness.service.recoverFailedTaskCreation(
    refs,
    identity,
  );

  assert.equal(result.success, true);
  assert.equal(result.status, "recovered");
  assert.equal(harness.records.has(trackingKey), false);
});

test("recovers a definite Jira validation failure when no issue exists", async () => {
  const harness = makeHarness({
    status: 200,
    jiraBody: { issues: [] },
  });

  harness.records.set(trackingKey, {
    status: "failed",
    lastErrorCode: "JIRA_VALIDATION_FAILED",
    marker: "case-1-draft-1-task-1",
    attemptId: "attempt-1",
  });

  const result = await harness.service.recoverFailedTaskCreation(
    refs,
    identity,
  );

  assert.equal(result.success, true);
  assert.equal(harness.records.has(trackingKey), false);
});

test("does not recover uncertain or unsupported failure states", async () => {
  for (const tracking of [
    { status: "uncertain", lastErrorCode: "JIRA_NETWORK_ERROR" },
    { status: "failed", lastErrorCode: "JIRA_SERVER_ERROR" },
    { status: "failed", lastErrorCode: "TASK_NOT_APPROVED" },
    { status: "failed", lastErrorCode: "APPROVAL_RECHECK_FAILED" },
  ]) {
    const harness = makeHarness();

    harness.records.set(trackingKey, {
      ...tracking,
      marker: "case-1-draft-1-task-1",
      attemptId: "attempt-1",
    });

    const result = await harness.service.recoverFailedTaskCreation(
      refs,
      identity,
    );

    assert.equal(result.success, false);
    assert.equal(harness.records.has(trackingKey), true);
    assert.equal(harness.requests.length, 0);
  }
});

test("reconciles an existing Jira issue instead of deleting its tracking", async () => {
  const marker = "HANDOVER-CREATION:case-1-draft-1-task-1";
  const harness = makeHarness({
    status: 200,
    jiraBody: {
      issues: [{
        key: "HDO-77",
        fields: {
          description: {
            content: [{
              content: [{ text: marker }],
            }],
          },
        },
      }],
    },
  });

  harness.records.set(trackingKey, {
    status: "failed",
    lastErrorCode: "JIRA_PERMISSION_DENIED",
    marker: "case-1-draft-1-task-1",
    attemptId: "attempt-1",
  });

  const result = await harness.service.recoverFailedTaskCreation(
    refs,
    identity,
  );

  assert.equal(result.success, true);
  assert.equal(result.status, "created");
  assert.equal(result.issueKey, "HDO-77");
  assert.equal(harness.records.get(trackingKey).status, "created");
});

test("does not delete tracking when Jira search is unavailable", async () => {
  const harness = makeHarness({
    status: 503,
    jiraBody: {},
  });

  harness.records.set(trackingKey, {
    status: "failed",
    lastErrorCode: "JIRA_PERMISSION_DENIED",
    marker: "case-1-draft-1-task-1",
    attemptId: "attempt-1",
  });

  const result = await harness.service.recoverFailedTaskCreation(
    refs,
    identity,
  );

  assert.equal(result.success, false);
  assert.equal(result.code, "RECOVERY_BLOCKED");
  assert.equal(harness.records.has(trackingKey), true);
})};
