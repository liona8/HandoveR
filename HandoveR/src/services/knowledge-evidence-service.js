
/**
 * HandoveR Knowledge Evidence Service
 *
 * Converts retrieved evidence into structured risk inputs.
 * This service does not call APIs or modify external data.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Validate a calendar date in YYYY-MM-DD format.
 */
function parseCalendarDate(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return null;
  }

  const timestamp = Date.parse(`${value}T00:00:00Z`);

  if (!Number.isFinite(timestamp)) {
    return null;
  }

  if (
    new Date(timestamp).toISOString().slice(0, 10) !== value
  ) {
    return null;
  }

  return timestamp;
}

/**
 * Calculate calendar days until the employee leaves.
 * Invalid or missing dates remain unknown.
 */
export function calculateDaysUntilDeparture(
  lastWorkingDay,
  assessmentDate
) {
  const departure = parseCalendarDate(lastWorkingDay);
  const assessment = parseCalendarDate(assessmentDate);

  if (departure === null || assessment === null) {
    return null;
  }

  return (departure - assessment) / DAY_MS;
}

/**
 * Assess Jira work linked to a knowledge document.
 * Missing references and incomplete searches remain unknown.
 */
export function normaliseWorkStatus(
  relatedIssueKeys,
  jiraEvidence
) {
  if (
    jiraEvidence?.success !== true ||
    jiraEvidence?.searchComplete !== true ||
    !Array.isArray(jiraEvidence.issues) ||
    !Array.isArray(relatedIssueKeys) ||
    relatedIssueKeys.length === 0
  ) {
    return 'unknown';
  }

  const keys = [...new Set(relatedIssueKeys)];

  const relatedIssues = keys.map((key) =>
    jiraEvidence.issues.filter(
      (issue) => issue?.key === key
    )
  );

  // Reject missing or duplicate issue records.
  if (relatedIssues.some((matches) => matches.length !== 1)) {
    return 'unknown';
  }

  const issues = relatedIssues.flat();

  // Only recognise workflow statuses verified in our demo.
  const openStatuses = ['to do', 'in progress'];
  const closedStatuses = ['done'];

  const validStatuses = [
    ...openStatuses,
    ...closedStatuses,
  ];

  const normalisedIssues = issues.map((issue) => ({
    status:
      typeof issue.status === 'string'
        ? issue.status.trim().toLowerCase()
        : null,
    priority:
      typeof issue.priority === 'string'
        ? issue.priority.trim().toLowerCase()
        : null,
  }));

  if (
    normalisedIssues.some(
      (issue) => !validStatuses.includes(issue.status)
    )
  ) {
    return 'unknown';
  }

  const openIssues = normalisedIssues.filter(
    (issue) => openStatuses.includes(issue.status)
  );

  if (openIssues.length === 0) {
    return 'no_open_issues';
  }

  if (
    openIssues.some(
      (issue) => issue.priority === 'highest'
    )
  ) {
    return 'highest_priority_open';
  }

  const knownPriorities = [
    'high',
    'medium',
    'low',
    'lowest',
  ];

  if (
    openIssues.some(
      (issue) => !knownPriorities.includes(issue.priority)
    )
  ) {
    return 'unknown';
  }

  return 'open_issues';
}


/**
 * Extract an explicit field from normalised document text.
 * Duplicate or conflicting fields remain unknown.
 */
function readDocumentField(content, label) {
  const values = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) =>
      line.toLowerCase().startsWith(
        `${label.toLowerCase()}:`
      )
    )
    .map((line) =>
      line.slice(label.length + 1).trim().toLowerCase()
    );

  if (values.length !== 1 || !values[0]) {
    return null;
  }

  return values[0];
}

/**
 * Normalise documentation quality using explicit evidence.
 */
export function normaliseDocumentationStatus(page) {
  if (
    typeof page?.content !== 'string' ||
    page.contentTruncated !== false
  ) {
    return 'unknown';
  }

  const status = readDocumentField(
    page.content,
    'Document status'
  );

  const supportedStatuses = [
    'current',
    'outdated',
    'incomplete',
    'undocumented',
  ];

  return supportedStatuses.includes(status)
    ? status
    : 'unknown';
}

/**
 * Normalise backup coverage without assuming ownership.
 */
export function normaliseBackupStatus(page) {
  if (
    typeof page?.content !== 'string' ||
    page.contentTruncated !== false
  ) {
    return 'unknown';
  }

  const owner = readDocumentField(
    page.content,
    'Backup owner'
  );

  const status = readDocumentField(
    page.content,
    'Backup status'
  );

  // Distinguish an absent status from an invalid or
  // duplicated status field.
  const hasStatusField = page.content
    .split(/\r?\n/)
    .some((line) =>
      line.trim().toLowerCase().startsWith('backup status:')
    );

  if (hasStatusField && status === null) {
    return 'unknown';
  }

  // Unconfirmed does not mean that no backup exists.
  if (owner === 'not confirmed') {
    return status === null || status === 'not confirmed'
      ? 'not_confirmed'
      : 'unknown';
  }

  // Require explicit evidence before confirming a backup.
  if (
    status === 'confirmed' &&
    owner &&
    /^[a-z][a-z .'-]+ \(fictional employee\)$/.test(owner)
  ) {
    return 'confirmed';
  }

  // Require consistent evidence that no backup exists.
  if (
    status === 'no backup' &&
    owner === 'none'
  ) {
    return 'no_backup';
  }

  return 'unknown';
}
