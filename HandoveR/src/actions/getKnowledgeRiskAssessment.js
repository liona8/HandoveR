import {
  authorizeRovoRequester,
  rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';
import { getEmployeeKnowledgeProfile } from './getEmployeeKnowledgeProfile.js';
import { getEmployeeJiraIssues } from './getEmployeeJiraIssues.js';
import { getConfluenceEvidence } from './getConfluenceEvidence.js';
import { buildKnowledgeAssessment } from '../services/knowledge-assessment-service.js';
import {
  KNOWLEDGE_ASSESSMENT_VERSION,
  knowledgeAssessmentStorageService,
} from '../services/knowledge-assessment-storage-service.js';
import { assessmentSourceAccessService } from '../services/assessment-source-access-service.js';

const safeFailure = (code, error) => ({
  success: false,
  code,
  error,
  requiresHumanApproval: true,
});

const makeEvidenceSnapshot = (jiraEvidence, confluenceEvidence) => ({
  jira: (jiraEvidence.issues || []).map((issue) => ({
    key: issue.key,
    status: issue.status ?? null,
    priority: issue.priority ?? null,
    updated: issue.updated ?? null,
  })),
  confluence: (confluenceEvidence.pages || []).map((page) => ({
    pageId: page.pageId,
    title: page.title,
    version: page.version ?? null,
    relatedJiraIssues: page.relatedJiraIssues || [],
  })),
});

const makeSourceMetadata = (jiraEvidence, confluenceEvidence, jiraRetrievedAt, confluenceRetrievedAt) => {
  const jiraKeys = (jiraEvidence.issues || []).map((issue) => issue.key);
  const linkedKeys = (confluenceEvidence.pages || [])
    .flatMap((page) => page.relatedJiraIssues || []);
  return {
    jira: {
      source: jiraEvidence.source || 'jira-rest-api',
      status: jiraEvidence.status || 'unknown',
      complete: jiraEvidence.searchComplete === true,
      retrievedAt: jiraRetrievedAt,
      identifiers: [...new Set([...jiraKeys, ...linkedKeys])],
    },
    confluence: {
      source: confluenceEvidence.source || 'confluence-rest-api',
      status: confluenceEvidence.success ? 'success' : 'unavailable',
      complete: confluenceEvidence.searchComplete === true,
      retrievedAt: confluenceRetrievedAt,
      identifiers: [...new Set((confluenceEvidence.pages || []).map((page) => page.pageId))],
    },
  };
};

/**
 * Create an assessment action with injectable dependencies for backend tests.
 * Existing assessment scoring remains in buildKnowledgeAssessment.
 */
export const createGetKnowledgeRiskAssessmentAction = ({
  authorize = authorizeRovoRequester,
  getProfile = getEmployeeKnowledgeProfile,
  getJiraEvidence = getEmployeeJiraIssues,
  getConfluenceEvidenceForCase = getConfluenceEvidence,
  buildAssessment = buildKnowledgeAssessment,
  storage = knowledgeAssessmentStorageService,
  sourceAccess = assessmentSourceAccessService,
  now = () => new Date().toISOString(),
} = {}) => {
  const presentSnapshot = async (snapshot, warning) => {
    if (!await sourceAccess.canReadSnapshotSources(snapshot.sourceMetadata)) {
      return safeFailure(
        'ASSESSMENT_ACCESS_DENIED',
        'You cannot access all evidence included in the shared assessment.',
      );
    }
    return {
      ...snapshot.assessment,
      success: true,
      evidenceSnapshot: snapshot.evidenceSnapshot,
      sourceMetadata: snapshot.sourceMetadata,
      assessmentVersion: snapshot.assessmentVersion,
      snapshotRevision: snapshot.revision,
      generatedAt: snapshot.generatedAt,
      ...(warning ? { refreshWarning: warning } : {}),
    };
  };

  const getAssessment = async (payload, context) => {
    const authorization = authorize(context);
    if (!authorization.authorized) return rovoUnauthorizedResponse();

    const employeeName = payload?.employeeName;
    if (
      typeof employeeName !== 'string'
      || employeeName.trim().length === 0
      || employeeName.length > 100
      || (payload?.refresh !== undefined && typeof payload.refresh !== 'boolean')
    ) {
      return safeFailure('INVALID_INPUT', 'A valid employee name and refresh option are required.');
    }

    let profile;
    try {
      profile = await getProfile({ employeeName: employeeName.trim() }, context);
    } catch {
      return safeFailure('PROFILE_UNAVAILABLE', 'Unable to retrieve the employee profile.');
    }
    if (profile?.success !== true || typeof profile.caseId !== 'string') {
      return safeFailure(profile?.code || 'PROFILE_UNAVAILABLE', 'Unable to retrieve the employee profile.');
    }

    let previous;
    try {
      previous = await storage.readSnapshot(profile.caseId, KNOWLEDGE_ASSESSMENT_VERSION);
    } catch {
      return safeFailure('ASSESSMENT_STORAGE_FAILED', 'Unable to retrieve the shared assessment.');
    }

    const refresh = payload.refresh === true;
    if (previous && !refresh) return presentSnapshot(previous);

    const previousResponse = async (warning) => previous
      ? presentSnapshot(previous, warning)
      : safeFailure('ASSESSMENT_UNAVAILABLE', warning);

    let jiraEvidence;
    let confluenceEvidence;
    let jiraRetrievedAt;
    let confluenceRetrievedAt;
    try {
      jiraEvidence = await getJiraEvidence({ caseId: profile.caseId }, context);
      jiraRetrievedAt = now();
      confluenceEvidence = await getConfluenceEvidenceForCase(
        { employeeName: profile.employee.name },
        context,
      );
      confluenceRetrievedAt = now();
    } catch {
      return previousResponse('Refresh failed. The last saved shared assessment is shown.');
    }

    if (
      jiraEvidence?.code === 'UNAUTHORIZED'
      || confluenceEvidence?.code === 'UNAUTHORIZED'
    ) {
      return rovoUnauthorizedResponse();
    }

    // Do not publish a snapshot assembled from partial or unavailable retrievals.
    if (
      jiraEvidence?.success !== true
      || jiraEvidence.searchComplete !== true
      || confluenceEvidence?.success !== true
      || confluenceEvidence.searchComplete !== true
    ) {
      return previousResponse('Evidence retrieval was incomplete. The last saved shared assessment is shown.');
    }

    const generatedAt = now();
    const assessment = buildAssessment({
      profile,
      jiraEvidence,
      confluenceEvidence,
      assessmentDate: generatedAt.slice(0, 10),
    });
    if (assessment?.success !== true) {
      return previousResponse('Assessment generation failed. The last saved shared assessment is shown.');
    }

    const sourceMetadata = makeSourceMetadata(
      jiraEvidence,
      confluenceEvidence,
      jiraRetrievedAt,
      confluenceRetrievedAt,
    );
    const snapshot = {
      assessment,
      evidenceSnapshot: makeEvidenceSnapshot(jiraEvidence, confluenceEvidence),
      sourceMetadata,
      assessmentVersion: KNOWLEDGE_ASSESSMENT_VERSION,
      generatedAt,
    };

    // Confirm access using the same user context before committing shared data.
    if (!await sourceAccess.canReadSnapshotSources(sourceMetadata)) {
      return safeFailure('ASSESSMENT_ACCESS_DENIED', 'Unable to validate access to all assessment evidence.');
    }

    try {
      const result = await storage.writeSnapshot(
        profile.caseId,
        snapshot,
        previous?.revision ?? 0,
        KNOWLEDGE_ASSESSMENT_VERSION,
      );
      if (result.conflict) {
        return presentSnapshot(result.snapshot);
      }
      return presentSnapshot(result.snapshot);
    } catch {
      return previousResponse('Refresh could not be saved. The last saved shared assessment is shown.');
    }
  };

  return getAssessment;
};

export const getKnowledgeRiskAssessment =
  createGetKnowledgeRiskAssessmentAction();
