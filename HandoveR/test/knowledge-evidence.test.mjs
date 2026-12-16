
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateDaysUntilDeparture,
  normaliseWorkStatus,
  normaliseDocumentationStatus,
  normaliseBackupStatus,
} from '../src/services/knowledge-evidence-service.js';

// Test departure date calculations.
test('calculates days until departure', () => {
  assert.equal(
    calculateDaysUntilDeparture('2026-12-20', '2026-12-17'),
    3
  );
});

test('handles departure on the same day', () => {
  assert.equal(
    calculateDaysUntilDeparture('2026-12-20', '2026-12-20'),
    0
  );
});

test('handles overdue departure', () => {
  assert.equal(
    calculateDaysUntilDeparture('2026-12-20', '2026-12-22'),
    -2
  );
});

test('rejects invalid calendar dates', () => {
  assert.equal(
    calculateDaysUntilDeparture('2026-02-30', '2026-02-20'),
    null
  );
});

test('handles missing departure date', () => {
  assert.equal(
    calculateDaysUntilDeparture(null, '2026-12-17'),
    null
  );
});

// Fictional Jira evidence for deterministic testing.
const jiraEvidence = {
  success: true,
  searchComplete: true,
  issues: [
    {
      key: 'HDO-2',
      status: 'In Progress',
      priority: 'Highest',
    },
    {
      key: 'HDO-3',
      status: 'To Do',
      priority: 'High',
    },
    {
      key: 'HDO-4',
      status: 'Done',
      priority: 'High',
    },
  ],
};

test('identifies highest-priority open work', () => {
  assert.equal(
    normaliseWorkStatus(['HDO-2', 'HDO-3'], jiraEvidence),
    'highest_priority_open'
  );
});

test('identifies ordinary open work', () => {
  assert.equal(
    normaliseWorkStatus(['HDO-3'], jiraEvidence),
    'open_issues'
  );
});

test('identifies completed work', () => {
  assert.equal(
    normaliseWorkStatus(['HDO-4'], jiraEvidence),
    'no_open_issues'
  );
});

test('handles missing Jira references', () => {
  assert.equal(
    normaliseWorkStatus(['HDO-999'], jiraEvidence),
    'unknown'
  );
});

test('handles empty Jira references', () => {
  assert.equal(
    normaliseWorkStatus([], jiraEvidence),
    'unknown'
  );
});

test('handles incomplete Jira retrieval', () => {
  assert.equal(
    normaliseWorkStatus(['HDO-4'], {
      ...jiraEvidence,
      searchComplete: false,
    }),
    'unknown'
  );
});

test('handles failed Jira retrieval', () => {
  assert.equal(
    normaliseWorkStatus(['HDO-2'], {
      success: false,
    }),
    'unknown'
  );
});

test('rejects duplicate Jira records', () => {
  assert.equal(
    normaliseWorkStatus(['HDO-2'], {
      ...jiraEvidence,
      issues: [
        ...jiraEvidence.issues,
        jiraEvidence.issues[0],
      ],
    }),
    'unknown'
  );
});

test('handles unknown workflow status', () => {
  assert.equal(
    normaliseWorkStatus(['HDO-2'], {
      ...jiraEvidence,
      issues: [
        {
          key: 'HDO-2',
          status: 'Unknown Status',
          priority: 'High',
        },
      ],
    }),
    'unknown'
  );
});

test('handles missing priority for open work', () => {
  assert.equal(
    normaliseWorkStatus(['HDO-2'], {
      ...jiraEvidence,
      issues: [
        {
          key: 'HDO-2',
          status: 'In Progress',
          priority: null,
        },
      ],
    }),
    'unknown'
  );
});


// Create fictional Confluence evidence for testing.
function createDocument(content, contentTruncated = false) {
  return {
    content,
    contentTruncated,
  };
}

// Test supported documentation statuses.
for (const [value, expected] of [
  ['Current', 'current'],
  ['Outdated', 'outdated'],
  ['Incomplete', 'incomplete'],
  ['Undocumented', 'undocumented'],
]) {
  test(`normalises ${value} documentation`, () => {
    const page = createDocument(
      `Document status: ${value}`
    );

    assert.equal(
      normaliseDocumentationStatus(page),
      expected
    );
  });
}

// Test the three unconfirmed backup documents.
test('identifies unconfirmed backup owner', () => {
  const page = createDocument(
    'Backup owner: Not confirmed'
  );

  assert.equal(
    normaliseBackupStatus(page),
    'not_confirmed'
  );
});

// Test the API Authentication Guide format.
test('identifies explicitly confirmed backup', () => {
  const page = createDocument(
    'Backup owner: Jamie Lim (fictional employee)\n' +
    'Backup status: Confirmed'
  );

  assert.equal(
    normaliseBackupStatus(page),
    'confirmed'
  );
});

// Test explicit absence of backup coverage.
test('identifies explicitly missing backup', () => {
  const page = createDocument(
    'Backup owner: None\n' +
    'Backup status: No backup'
  );

  assert.equal(
    normaliseBackupStatus(page),
    'no_backup'
  );
});

// A named person alone does not confirm coverage.
test('does not assume a named backup is confirmed', () => {
  const page = createDocument(
    'Backup owner: Jamie Lim (fictional employee)'
  );

  assert.equal(
    normaliseBackupStatus(page),
    'unknown'
  );
});

// Conflicting backup evidence must remain unknown.
test('rejects conflicting backup evidence', () => {
  const page = createDocument(
    'Backup owner: Not confirmed\n' +
    'Backup status: Confirmed'
  );

  assert.equal(
    normaliseBackupStatus(page),
    'unknown'
  );
});

test('rejects duplicate backup status fields', () => {
  const page = createDocument(
    'Backup owner: Jamie Lim (fictional employee)\n' +
    'Backup status: Confirmed\n' +
    'Backup status: Not confirmed'
  );

  assert.equal(
    normaliseBackupStatus(page),
    'unknown'
  );
});

test('rejects duplicate documentation fields', () => {
  const page = createDocument(
    'Document status: Current\n' +
    'Document status: Outdated'
  );

  assert.equal(
    normaliseDocumentationStatus(page),
    'unknown'
  );
});

test('handles missing document fields', () => {
  const page = createDocument(
    'General knowledge transfer notes.'
  );

  assert.equal(
    normaliseDocumentationStatus(page),
    'unknown'
  );

  assert.equal(
    normaliseBackupStatus(page),
    'unknown'
  );
});

test('rejects truncated document evidence', () => {
  const page = createDocument(
    'Document status: Current\n' +
    'Backup owner: Not confirmed',
    true
  );

  assert.equal(
    normaliseDocumentationStatus(page),
    'unknown'
  );

  assert.equal(
    normaliseBackupStatus(page),
    'unknown'
  );
});

test('handles missing document content', () => {
  assert.equal(
    normaliseDocumentationStatus(null),
    'unknown'
  );

  assert.equal(
    normaliseBackupStatus(null),
    'unknown'
  );
});

test('rejects unsupported documentation status', () => {
  const page = createDocument(
    'Document status: Unverified'
  );

  assert.equal(
    normaliseDocumentationStatus(page),
    'unknown'
  );
});
