
import Resolver from '@forge/resolver';
import { getRuntimeConfig } from '../config.js';
import { offboardingCaseService } from '../services/offboarding-case-service.js';
import { jiraService } from '../services/jira-service.js';
import { confluenceService } from '../services/confluence-service.js';
import { createOffboardingRetrievalService } from '../services/offboarding-retrieval-service.js';
import { logger } from '../utils/logger.js';
import {
  getKnowledgeRiskAssessment,
} from '../actions/getKnowledgeRiskAssessment.js';
import {
  handoverDraftService,
} from '../services/handover-draft-service.js';

import {
  authorizeRovoRequester,
  rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';
// Initialise the Forge resolver.
const resolver = new Resolver();

// Initialise the backend retrieval service.
const retrievalService = createOffboardingRetrievalService({
  caseService: offboardingCaseService,
  jiraService,
  confluenceService,
  getConfig: getRuntimeConfig,
});

// Preserve existing UI functionality without logging
// potentially sensitive employee information.
resolver.define('getText', () => {
  return 'Hello, world!';
});

// Retrieve available offboarding cases for the requester.
resolver.define('getAvailableOffboardingCases', async ({ context }) => {
  logger.info('RESOLVER_INVOKED', { action: 'listCases' });
  return retrievalService.getAvailableCases(context?.accountId);
});

// Retrieve Jira issues through the backend service.
resolver.define('retrieveEmployeeJiraIssues', async ({ payload, context }) => {
  logger.info('RESOLVER_INVOKED', { action: 'retrieveJiraIssues' });
  return retrievalService.retrieveEmployeeJiraIssues(context?.accountId, payload);
});

/**
 * Retrieve a deterministic knowledge risk assessment
 * for an authorised requester.
 *
 * Reuses the existing read-only Risk Engine action.
 * Requester identity must come from Forge context,
 * never from the frontend payload.
 */
resolver.define(
  'getKnowledgeRiskAssessment',
  async ({ payload, context }) => {
    logger.info('RESOLVER_INVOKED', {
      action: 'getKnowledgeRiskAssessment',
    });

    return getKnowledgeRiskAssessment(
      {
        employeeName: payload?.employeeName,
      },
      {
        accountId: context?.accountId,
      }
    );
  }
);
/**
 * Retrieve saved handover drafts for an authorised requester.
 *
 * This operation is read-only and does not approve tasks
 * or create Jira issues.
 */
resolver.define(
  'listHandoverDrafts',
  async ({ payload, context }) => {
    logger.info('RESOLVER_INVOKED', {
      action: 'listHandoverDrafts',
    });

    // Verify identity using trusted Forge context.
    const authorization = authorizeRovoRequester({
      accountId: context?.accountId,
    });

    if (!authorization.authorized) {
      return rovoUnauthorizedResponse();
    }

    // Never accept requester identity from the frontend.
    return handoverDraftService.listDrafts({
      caseId: payload?.caseId,
      requesterAccountId:
        authorization.requesterAccountId,
      cursor: payload?.cursor,
    });
  }
);
// Export all registered resolver functions.
export const handler = resolver.getDefinitions();
