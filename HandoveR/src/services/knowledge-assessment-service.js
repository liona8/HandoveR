
import {
  calculateDaysUntilDeparture,
  normaliseWorkStatus,
  normaliseDocumentationStatus,
  normaliseBackupStatus,
} from './knowledge-evidence-service.js';

import {
  calculateKnowledgeRisk,
} from './knowledge-risk-service.js';

/**
 * Build a deterministic knowledge risk assessment
 * from previously retrieved employee evidence.
 *
 * This service does not call external APIs,
 * modify records or create Jira tasks.
 */
export function buildKnowledgeAssessment(input = {}) {
  const {
    profile,
    jiraEvidence,
    confluenceEvidence,
    assessmentDate,
  } = input ?? {};

  // A valid employee profile is required.
  if (
    profile?.success !== true ||
    profile?.isFictional !== true ||
    typeof profile.employee?.name !== 'string' ||
    !profile.employee.name.trim()
  ) {
    return {
      success: false,
      code: 'INVALID_PROFILE',
      requiresHumanApproval: true,
    };
  }

  // Reject evidence that does not match the employee.
  if (
    jiraEvidence?.success === true &&
    jiraEvidence.employee?.name !== profile.employee.name
  ) {
    return {
      success: false,
      code: 'EMPLOYEE_MISMATCH',
      requiresHumanApproval: true,
    };
  }

  if (
    confluenceEvidence?.success === true &&
    confluenceEvidence.employeeName !== profile.employee.name
  ) {
    return {
      success: false,
      code: 'EMPLOYEE_MISMATCH',
      requiresHumanApproval: true,
    };
  }

  const daysUntilDeparture =
    calculateDaysUntilDeparture(
      profile.employee.lastWorkingDay,
      assessmentDate
    );

  const jiraComplete =
    jiraEvidence?.success === true &&
    jiraEvidence.searchComplete === true &&
    Array.isArray(jiraEvidence.issues);

  const confluenceComplete =
    confluenceEvidence?.success === true &&
    confluenceEvidence.searchComplete === true &&
    Array.isArray(confluenceEvidence.pages);

  const pages =
    confluenceEvidence?.success === true &&
    Array.isArray(confluenceEvidence.pages)
      ? confluenceEvidence.pages
      : [];

  const assessments = [];
  const seenPageIds = new Set();
  let invalidPageCount = 0;

  // Identify duplicated page records before scoring.
  const duplicatePageIds = new Set();

  for (const page of pages) {
    if (seenPageIds.has(page?.pageId)) {
      duplicatePageIds.add(page?.pageId);
    }

    seenPageIds.add(page?.pageId);
  }

  for (const page of pages) {
    if (
      typeof page?.pageId !== 'string' ||
      !page.pageId.trim() ||
      typeof page.title !== 'string' ||
      !page.title.trim() ||
      duplicatePageIds.has(page.pageId)
    ) {
      invalidPageCount++;
      continue;
    }

    const relatedIssueKeys =
      Array.isArray(page.relatedJiraIssues)
        ? [...new Set(page.relatedJiraIssues)]
        : [];

    const riskInput = {
      backupStatus: normaliseBackupStatus(page),
      documentationStatus:
        normaliseDocumentationStatus(page),
      workStatus: normaliseWorkStatus(
        relatedIssueKeys,
        jiraEvidence
      ),
      daysUntilDeparture,
    };

    const risk = calculateKnowledgeRisk(riskInput);

    assessments.push({
      knowledgeArea: page.title,
      evidence: {
        confluencePageId: page.pageId,
        confluenceWebPath: page.webPath ?? null,
        relatedJiraIssues: relatedIssueKeys,
      },
      risk,
      businessImpact: 'Unknown',
      requiresHumanApproval: true,
    });
  }

  // Sort by known risk points, highest first.
  assessments.sort(
    (a, b) =>
      b.risk.knownScore - a.risk.knownScore
  );

  const summary = {
    totalAreas: assessments.length,
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    incomplete: 0,
  };

  for (const assessment of assessments) {
    const level =
      assessment.risk.riskLevel.toLowerCase();

    summary[level]++;
  }

  // Identify Jira work not linked to any assessed document.
  const linkedIssueKeys = new Set(
    assessments.flatMap(
      (assessment) =>
        assessment.evidence.relatedJiraIssues
    )
  );

  const unlinkedJiraIssues =
    jiraEvidence?.success === true &&
    Array.isArray(jiraEvidence.issues)
      ? jiraEvidence.issues
          .filter(
            (issue) =>
              typeof issue?.key === 'string' &&
              !linkedIssueKeys.has(issue.key)
          )
          .map((issue) => issue.key)
      : [];

  const assessmentComplete =
    jiraComplete &&
    confluenceComplete &&
    invalidPageCount === 0 &&
    assessments.length > 0 &&
    summary.incomplete === 0 &&
    unlinkedJiraIssues.length === 0;

  return {
    success: true,
    source: 'handoveR-risk-engine',
    scoringVersion: '1.0.0',
    scoreType: 'Knowledge transfer risk',
    employee: {
      name: profile.employee.name,
      role: profile.employee.role ?? 'Unknown',
      department:
        profile.employee.department ?? 'Unknown',
      lastWorkingDay:
        profile.employee.lastWorkingDay ?? 'Unknown',
    },
    assessmentDate,
    daysUntilDeparture,
    assessmentComplete,
    evidenceCompleteness: {
      jiraComplete,
      confluenceComplete,
      invalidPageCount,
      unlinkedJiraIssues,
    },
    summary,
    assessments,
    businessImpact: 'Unknown',
    requiresHumanApproval: true,
  };
}
