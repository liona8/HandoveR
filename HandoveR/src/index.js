
// Existing UI Kit resolver.
export { handler } from './resolvers';

// Read-only fictional employee profile action.
export {
  getEmployeeKnowledgeProfile,
} from './actions/getEmployeeKnowledgeProfile';

// Read-only Jira evidence retrieval action.
export {
  getJiraIssueEvidence,
} from './actions/getJiraIssueEvidence';

// Read-only employee-assigned Jira issue retrieval action.
export {
  getEmployeeJiraIssues,
} from './actions/getEmployeeJiraIssues';

// Read-only Confluence evidence retrieval action.
export {
  getConfluenceEvidence,
} from './actions/getConfluenceEvidence';

export { getKnowledgeRiskAssessment } from './actions/getKnowledgeRiskAssessment';

// Save handover recommendations for human approval.
export {
  saveHandoverDrafts,
} from './actions/saveHandoverDrafts';