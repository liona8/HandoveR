import Resolver from '@forge/resolver';
import { getRuntimeConfig } from '../config.js';
import { offboardingCaseService } from '../services/offboarding-case-service.js';
import { jiraService } from '../services/jira-service.js';
import { confluenceService } from '../services/confluence-service.js';
import { createOffboardingRetrievalService } from '../services/offboarding-retrieval-service.js';
import { logger } from '../utils/logger.js';

const resolver = new Resolver();
const retrievalService = createOffboardingRetrievalService({
  caseService: offboardingCaseService,
  jiraService,
  confluenceService,
  getConfig: getRuntimeConfig,
});

resolver.define('getAvailableOffboardingCases', async ({ context }) => {
  logger.info('RESOLVER_INVOKED', { action: 'listCases' });
  return retrievalService.getAvailableCases(context?.accountId);
});

resolver.define('retrieveEmployeeJiraIssues', async ({ payload, context }) => {
  logger.info('RESOLVER_INVOKED', { action: 'retrieveJiraIssues' });
  return retrievalService.retrieveEmployeeJiraIssues(context?.accountId, payload);
});

export const handler = resolver.getDefinitions();
