
import {
  authorizeRovoRequester,
  rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';

import {
  getEmployeeKnowledgeProfile,
} from './getEmployeeKnowledgeProfile.js';

import {
  getEmployeeJiraIssues,
} from './getEmployeeJiraIssues.js';

import {
  getConfluenceEvidence,
} from './getConfluenceEvidence.js';

import {
  buildKnowledgeAssessment,
} from '../services/knowledge-assessment-service.js';

/**
 * Retrieve and calculate employee knowledge transfer risk.
 *
 * This action is read-only and does not create Jira tasks
 * or modify Confluence documents.
 */
export async function getKnowledgeRiskAssessment(
  payload,
  context
) {
  // Authorize before accessing employee information.
  const authorization = authorizeRovoRequester(context);

  if (!authorization.authorized) {
    return rovoUnauthorizedResponse();
  }

  const employeeName = payload?.employeeName;

  // Validate the requested employee.
  if (
    typeof employeeName !== 'string' ||
    employeeName.trim().length === 0 ||
    employeeName.length > 100
  ) {
    return {
      success: false,
      code: 'INVALID_INPUT',
      error: 'A valid employee name is required.',
      requiresHumanApproval: true,
    };
  }

  console.log(
    '[HandoveR] Knowledge risk assessment invoked'
  );

  // Retrieve the authorized employee profile first.
  const profile = await getEmployeeKnowledgeProfile(
    { employeeName: employeeName.trim() },
    context
  );

  // Stop if the employee profile cannot be retrieved.
  if (profile?.success !== true) {
    return {
      success: false,
      code: profile?.code ?? 'PROFILE_UNAVAILABLE',
      error: 'Unable to retrieve the employee profile.',
      requiresHumanApproval: true,
    };
  }

  // Use the verified case ID and employee name.
  // Never accept a Jira account ID supplied by AI.
  const jiraEvidence = await getEmployeeJiraIssues(
    { caseId: profile.caseId },
    context
  );

  const confluenceEvidence = await getConfluenceEvidence(
    { employeeName: profile.employee.name },
    context
  );

  // Stop if either source explicitly denies authorization.
  if (
    jiraEvidence?.code === 'UNAUTHORIZED' ||
    confluenceEvidence?.code === 'UNAUTHORIZED'
  ) {
    return rovoUnauthorizedResponse();
  }

  // Use the server's current UTC calendar date.
  const assessmentDate = new Date()
    .toISOString()
    .slice(0, 10);

  // Calculate risk using the tested deterministic service.
  const assessment = buildKnowledgeAssessment({
    profile,
    jiraEvidence,
    confluenceEvidence,
    assessmentDate,
  });

  // Log only non-sensitive execution metadata.
  console.log(
    '[HandoveR] Knowledge risk assessment completed',
    {
      success: assessment.success,
      assessmentComplete:
        assessment.assessmentComplete ?? false,
      totalAreas:
        assessment.summary?.totalAreas ?? 0,
    }
  );

  return assessment;
}
