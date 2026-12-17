import { buildEmployeeIssuesJql } from './jira-query-builder.js';
import { DEFAULT_DEMO_CASE, MAX_ISSUES } from '../config.js';
import { logger } from '../utils/logger.js';

const CONFLUENCE_RESULT_LIMIT = 50;
const confluenceNotRun = () => ({
  status: 'not_run',
  retrieval: { totalRetrieved: 0, hasMore: false, partial: false, maximum: CONFLUENCE_RESULT_LIMIT },
  documents: [],
  errors: [],
});
const errorResponse = (status, code) => ({
  status,
  retrieval: null,
  issues: [],
  errors: [{ code }],
  confluence: confluenceNotRun(),
});
const caseListError = (code) => ({ status: 'error', cases: [], errors: [{ code }] });
const isUsableActiveDemoCase = (record, caseId) =>
  record
  && record.caseId === caseId
  && record.status === 'active'
  && record.isDemoMapping === true
  && record.employee
  && typeof record.employee.name === 'string'
  && typeof record.employee.role === 'string'
  && typeof record.employee.department === 'string'
  && typeof record.employee.lastWorkingDay === 'string';

export const createOffboardingRetrievalService = ({
  caseService,
  jiraService,
  confluenceService,
  getConfig,
  log = logger,
}) => {
  const isAuthorized = (requesterAccountId, config) =>
    Boolean(requesterAccountId)
    && config.authorizedRequesterAccountIds.length > 0
    && config.authorizedRequesterAccountIds.includes(requesterAccountId);

  const getAvailableCases = async (requesterAccountId) => {
    log.info('OFFBOARDING_CASE_LIST_REQUESTED');
    const config = getConfig();
    if (!isAuthorized(requesterAccountId, config)) {
      log.warn('OFFBOARDING_CASE_ACCESS_DENIED', { action: 'list' });
      return caseListError('UNAUTHORIZED');
    }

    try {
      const record = await caseService.getDemoCase();
      if (!record || record.status !== 'active') {
        return { status: 'success', cases: [], errors: [] };
      }
      log.info('OFFBOARDING_CASES_LISTED', { count: 1 });
      return {
        status: 'success',
        cases: [{
          caseId: record.caseId,
          employee: {
            name: record.employee.name,
            role: record.employee.role,
            department: record.employee.department,
            lastWorkingDay: record.employee.lastWorkingDay,
            isDemoMapping: record.isDemoMapping === true,
          },
        }],
        errors: [],
      };
    } catch {
      log.error('OFFBOARDING_CASE_LOOKUP_FAILED');
      return caseListError('SERVICE_UNAVAILABLE');
    }
  };

  const retrieveEmployeeJiraIssues = async (
    requesterAccountId,
    payload = {},
    { includeConfluence = true } = {}
  ) => {
    const safePayload = payload && typeof payload === 'object' ? payload : {};
    const caseId = typeof safePayload.caseId === 'string' ? safePayload.caseId : '';
    log.info('JIRA_RETRIEVAL_STARTED', { hasCaseId: Boolean(caseId) });
    const config = getConfig();

    if (!isAuthorized(requesterAccountId, config)) {
      log.warn('OFFBOARDING_CASE_ACCESS_DENIED', { action: 'retrieve' });
      return errorResponse('error', 'UNAUTHORIZED');
    }
    if (caseId !== DEFAULT_DEMO_CASE.caseId) {
      return errorResponse('error', 'INVALID_CASE');
    }

    let record;
    let mapping;
    try {
      record = await caseService.getDemoCase();
      if (!isUsableActiveDemoCase(record, caseId)) {
        return errorResponse('error', 'INVALID_CASE');
      }
      mapping = await caseService.getDemoMapping();
    } catch {
      log.error('OFFBOARDING_CASE_VALIDATION_FAILED');
      return errorResponse('error', 'SERVICE_UNAVAILABLE');
    }

    if (!mapping || mapping.isDemoMapping !== true) {
      return errorResponse('error', 'MAPPING_NOT_CONFIGURED');
    }

    let jql;
    try {
      jql = buildEmployeeIssuesJql({
        projectKey: config.projectKey,
        accountId: mapping.jiraAccountId,
        lookbackDays: config.lookbackDays,
      });
    } catch {
      log.error('JIRA_QUERY_VALIDATION_FAILED', { caseId });
      return errorResponse('error', 'MAPPING_NOT_CONFIGURED');
    }
    log.info('JIRA_QUERY_BUILT', { caseId, projectKey: config.projectKey, lookbackDays: config.lookbackDays });

    let result;
    try {
      result = await jiraService.retrieveIssues(jql);
    } catch {
      log.error('JIRA_RETRIEVAL_FAILED', { caseId });
      return errorResponse('error', 'JIRA_API_FAILED');
    }
    const totalRetrieved = result.issues.length;
    const partial = result.partial || result.hasMore || Boolean(result.errorCode);
    const status = result.errorCode
      ? (totalRetrieved ? 'partial' : 'error')
      : (totalRetrieved ? (partial ? 'partial' : 'success') : 'empty');

    let confluence = confluenceNotRun();
    if (includeConfluence && status === 'empty') {
      confluence = {
        ...confluenceNotRun(),
        status: 'empty',
      };
    } else if (includeConfluence && status !== 'error') {
      let documentResult;
      try {
        documentResult = await confluenceService.retrieveDocuments(
          result.issues.map((issue) => issue.key),
        );
      } catch {
        log.error('CONFLUENCE_RETRIEVAL_FAILED', { caseId });
        documentResult = {
          documents: [],
          hasMore: false,
          partial: false,
          errors: [{ code: 'CONFLUENCE_API_FAILED' }],
        };
      }

      const confluencePartial = documentResult.partial || partial;
      const confluenceStatus = documentResult.errors.length > 0
        ? (documentResult.documents.length > 0 ? 'partial' : 'error')
        : (confluencePartial
          ? 'partial'
          : (documentResult.documents.length > 0 ? 'success' : 'empty'));
      confluence = {
        status: confluenceStatus,
        retrieval: {
          totalRetrieved: documentResult.documents.length,
          hasMore: documentResult.hasMore,
          partial: confluencePartial,
          maximum: CONFLUENCE_RESULT_LIMIT,
        },
        documents: documentResult.documents,
        errors: documentResult.errors,
      };
    }

    log.info('JIRA_RETRIEVAL_COMPLETED', {
      caseId,
      totalRetrieved,
      hasMore: result.hasMore,
      partial,
      status,
      confluenceStatus: confluence.status,
      confluenceTotalRetrieved: confluence.retrieval.totalRetrieved,
    });
    return {
      status,
      employee: {
        name: record.employee.name,
        role: record.employee.role,
        isDemoMapping: true,
      },
      retrieval: { totalRetrieved, hasMore: result.hasMore, partial, maximum: MAX_ISSUES },
      issues: result.issues,
      errors: result.errorCode ? [{ code: result.errorCode }] : [],
      confluence,
    };
  };

  return { getAvailableCases, retrieveEmployeeJiraIssues };
};
