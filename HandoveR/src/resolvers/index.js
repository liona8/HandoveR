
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

// Export all registered resolver functions.
export const handler = resolver.getDefinitions();
