
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildKnowledgeAssessment,
} from '../src/services/knowledge-assessment-service.js';

// Fictional employee profile matching our KVS record.
const profile = {
  success: true,
  isFictional: true,
  employee: {
    name: 'Alex Tan',
    role: 'Senior Backend Engineer',
    department: 'Engineering',
    lastWorkingDay: '2026-12-20',
  },
};

// Fictional Jira evidence matching our demo issues.
const jiraEvidence = {
  success: true,
  searchComplete: true,
  employee: { name: 'Alex Tan' },
  issues: [
    { key: 'HDO-2', status: 'In Progress', priority: 'Highest' },
    { key: 'HDO-3', status: 'In Progress', priority: 'High' },
    { key: 'HDO-4', status: 'Done', priority: 'High' },
    { key: 'HDO-5', status: 'In Progress', priority: 'Highest' },
    { key: 'HDO-6', status: 'To Do', priority: 'Highest' },
    { key: 'HDO-7', status: 'In Progress', priority: 'High' },
    { key: 'HDO-8', status: 'To Do', priority: 'High' },
    { key: 'HDO-9', status: 'In Progress', priority: 'High' },
  ],
};

// Fictional Confluence evidence.
const confluenceEvidence = {
  success: true,
  searchComplete: true,
  employeeName: 'Alex Tan',
  pages: [
    {
      pageId: '3375106',
      title: 'Payment Gateway Integration',
      content:
        'Document status: Current\n' +
        'Backup owner: Not confirmed',
      contentTruncated: false,
      relatedJiraIssues: ['HDO-2', 'HDO-3'],
    },
    {
      pageId: '3440641',
      title: 'Database Migration',
      content:
        'Document status: Outdated\n' +
        'Backup owner: Not confirmed',
      contentTruncated: false,
      relatedJiraIssues: ['HDO-7', 'HDO-8'],
    },
    {
      pageId: '3277094',
      title: 'Payment Troubleshooting',
      content:
        'Document status: Incomplete\n' +
        'Backup owner: Not confirmed',
      contentTruncated: false,
      relatedJiraIssues: ['HDO-5', 'HDO-6', 'HDO-9'],
    },
    {
      pageId: '3113298',
      title: 'API Authentication',
      content:
        'Document status: Current\n' +
        'Backup owner: Jamie Lim (fictional employee)\n' +
        'Backup status: Confirmed',
      contentTruncated: false,
      relatedJiraIssues: ['HDO-4'],
    },
  ],
};

// Use fresh evidence for every test.
function createInput() {
  return structuredClone({
    profile,
    jiraEvidence,
    confluenceEvidence,
    assessmentDate: '2026-12-17',
  });
}

test('builds complete employee assessment', () => {
  const result = buildKnowledgeAssessment(createInput());

  assert.equal(result.success, true);
  assert.equal(result.assessmentComplete, true);
  assert.equal(result.employee.name, 'Alex Tan');
  assert.equal(result.daysUntilDeparture, 3);
  assert.equal(result.assessments.length, 4);
});

test('calculates correct scores for all knowledge areas', () => {
  const result = buildKnowledgeAssessment(createInput());

  const scores = Object.fromEntries(
    result.assessments.map((area) => [
      area.knowledgeArea,
      area.risk.score,
    ])
  );

  assert.deepEqual(scores, {
    'Payment Troubleshooting': 80,
    'Database Migration': 65,
    'Payment Gateway Integration': 55,
    'API Authentication': 10,
  });
});

test('returns correct risk summary', () => {
  const result = buildKnowledgeAssessment(createInput());

  assert.deepEqual(result.summary, {
    totalAreas: 4,
    critical: 1,
    high: 1,
    medium: 1,
    low: 1,
    incomplete: 0,
  });
});

test('sorts knowledge areas by risk points', () => {
  const result = buildKnowledgeAssessment(createInput());

  assert.deepEqual(
    result.assessments.map((area) => area.risk.score),
    [80, 65, 55, 10]
  );
});

test('rejects missing employee profile', () => {
  const input = createInput();
  input.profile = null;

  const result = buildKnowledgeAssessment(input);

  assert.equal(result.success, false);
  assert.equal(result.code, 'INVALID_PROFILE');
});

test('rejects mismatched Jira employee', () => {
  const input = createInput();
  input.jiraEvidence.employee.name = 'Sarah Lim';

  const result = buildKnowledgeAssessment(input);

  assert.equal(result.success, false);
  assert.equal(result.code, 'EMPLOYEE_MISMATCH');
});

test('rejects mismatched Confluence employee', () => {
  const input = createInput();
  input.confluenceEvidence.employeeName = 'Sarah Lim';

  const result = buildKnowledgeAssessment(input);

  assert.equal(result.success, false);
  assert.equal(result.code, 'EMPLOYEE_MISMATCH');
});

test('handles incomplete Jira retrieval', () => {
  const input = createInput();
  input.jiraEvidence.searchComplete = false;

  const result = buildKnowledgeAssessment(input);

  assert.equal(result.assessmentComplete, false);
  assert.equal(result.summary.incomplete, 4);
});

test('handles incomplete Confluence retrieval', () => {
  const input = createInput();
  input.confluenceEvidence.searchComplete = false;

  const result = buildKnowledgeAssessment(input);

  assert.equal(result.assessmentComplete, false);
  assert.equal(
    result.evidenceCompleteness.confluenceComplete,
    false
  );
});

test('identifies unlinked Jira issues', () => {
  const input = createInput();

  input.jiraEvidence.issues.push({
    key: 'HDO-10',
    status: 'To Do',
    priority: 'High',
  });

  const result = buildKnowledgeAssessment(input);

  assert.equal(result.assessmentComplete, false);

  assert.deepEqual(
    result.evidenceCompleteness.unlinkedJiraIssues,
    ['HDO-10']
  );
});

test('rejects duplicate Confluence page records', () => {
  const input = createInput();

  input.confluenceEvidence.pages.push(
    input.confluenceEvidence.pages[0]
  );

  const result = buildKnowledgeAssessment(input);

  assert.equal(result.assessmentComplete, false);
  assert.equal(
    result.evidenceCompleteness.invalidPageCount,
    2
  );
});

test('handles missing departure date', () => {
  const input = createInput();
  input.profile.employee.lastWorkingDay = null;

  const result = buildKnowledgeAssessment(input);

  assert.equal(result.daysUntilDeparture, null);
  assert.equal(result.assessmentComplete, false);
  assert.equal(result.summary.incomplete, 4);
});

test('handles unavailable Confluence evidence', () => {
  const input = createInput();
  input.confluenceEvidence = { success: false };

  const result = buildKnowledgeAssessment(input);

  assert.equal(result.assessmentComplete, false);
  assert.equal(result.assessments.length, 0);
});

test('does not claim verified business impact', () => {
  const result = buildKnowledgeAssessment(createInput());

  assert.equal(result.businessImpact, 'Unknown');

  for (const area of result.assessments) {
    assert.equal(area.businessImpact, 'Unknown');
  }
});

test('preserves mandatory human approval flag', () => {
  const result = buildKnowledgeAssessment(createInput());

  assert.equal(result.requiresHumanApproval, true);

  for (const area of result.assessments) {
    assert.equal(area.requiresHumanApproval, true);
  }
});
