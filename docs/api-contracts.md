
# HandoveR API Contracts

**People leave. Knowledge stays.**

## 1. Purpose

This document describes the implemented application interfaces between the Forge UI Kit frontend, backend resolvers, application services and Atlassian Rovo actions.

The interfaces support employee offboarding analysis, evidence retrieval, knowledge risk assessment, handover recommendations, human approval and Jira task creation.

This document provides a functional interface overview. The source code and automated tests remain authoritative for exact request and response schemas.

## 2. Communication Architecture

HandoveR uses:

- Forge Bridge for frontend-to-backend communication.
- Forge resolvers for application operations.
- Custom Rovo actions for AI-assisted knowledge transfer.
- Jira REST APIs for work-item retrieval and creation.
- Confluence REST APIs for knowledge evidence retrieval.
- Forge KVS and Custom Entities for persistent application state.

The application does not expose a separately hosted public REST API.

## 3. General Interface Principles

All applicable backend operations must:

- Validate trusted Forge requester context.
- Enforce configured requester authorisation.
- Validate input parameters.
- Validate the supported offboarding case.
- Respect current-user Jira and Confluence permissions.
- Return safe error information.
- Avoid exposing sensitive account mappings.
- Distinguish incomplete evidence from confirmed results.
- Preserve explicit human approval requirements.

Frontend input and AI-generated content must not be treated as trusted authorisation.

## 4. Frontend and Backend Interfaces

### 4.1 Authorised Offboarding Case Retrieval

Resolver: `getAvailableOffboardingCases`

Purpose:

Retrieve offboarding cases available to the authorised requester.

Input:

No employee account ID is required.

Example successful response:

```json
{
  "status": "success",
  "cases": [
    {
      "caseId": "alex-tan-demo-2026",
      "employee": {
        "name": "Alex Tan",
        "role": "Senior Backend Engineer",
        "department": "Engineering",
        "lastWorkingDay": "2026-12-20",
        "isDemoMapping": true
      }
    }
  ],
  "errors": []
}
```

The employee information is fictional demonstration data.

Unauthorised requests return an error response without exposing employee case records.

The Jira account mapping is not included in the response.

### 4.2 Employee Jira Issue Retrieval

Resolver: `retrieveEmployeeJiraIssues`

Purpose:

Retrieve Jira work items associated with the configured employee case.

Input:

- Authorised case ID.

Output:

- Retrieval status.
- Employee information.
- Normalised Jira issues.
- Retrieval completeness information.
- Related Confluence metadata.
- Safe error information.

Supported Jira retrieval statuses include:

- success
- empty
- partial
- error

The Confluence metadata block maintains its own retrieval status.

The frontend must not interpret partial or failed retrieval as evidence that no relevant work exists.

### 4.3 Knowledge Risk Assessment

Purpose:

Retrieve or refresh the deterministic knowledge transfer risk assessment.

Input:

- Supported employee context.
- Refresh indicator where applicable.

Output includes:

- Employee profile.
- Assessment timestamp.
- Knowledge areas.
- Risk scores and classifications.
- Individual risk factors.
- Supporting evidence references.
- Evidence completeness information.
- Invalid document information.
- Unlinked Jira issue information.
- Scoring version.

Assessment snapshots may be retrieved when available and authorised.

The backend remains responsible for risk calculation.

The frontend and Rovo agent must not independently override the returned risk scores.

### 4.4 Handover Draft Retrieval

Resolver: `listHandoverDrafts`

Purpose:

Retrieve saved handover recommendation batches for an authorised case.

Input:

- Case ID.
- Pagination cursor where applicable.

Output includes:

- Draft batches.
- Draft identifiers.
- Saved timestamps.
- Recommendation identifiers.
- Recommendation content.
- Review decisions.
- Decision timestamps.
- Known Jira issue references.
- Pagination information.

Internal requester identifiers are not exposed through normal frontend draft responses.

The dashboard refreshes draft information after relevant workflow operations.

### 4.5 Human Review

Resolver: `reviewHandoverTask`

Purpose:

Approve or reject an existing pending recommendation.

Input:

- Case ID.
- Draft ID.
- Task ID.
- Review decision.

Supported decisions:

- approve
- reject

Backend requirements:

- The requester must be authorised.
- The case must be active and supported.
- The draft and task must exist.
- The task must be pending approval.
- The requested decision must be valid.

The backend records the review decision and timestamp.

Approval and rejection do not create Jira issues.

### 4.6 Approved Jira Task Creation

Resolver: `createApprovedJiraTask`

Purpose:

Create a Jira issue from an existing approved handover recommendation.

Input:

- Case ID.
- Draft ID.
- Task ID.

Backend requirements:

- Valid requester authorisation.
- Valid active case.
- Existing stored recommendation.
- Approved recommendation status.
- Valid stored recommendation fields.
- Existing creation tracking checks.
- Current-user Jira creation permissions.

The backend constructs the Jira creation request from the stored approved recommendation.

The frontend cannot replace the approved task content through arbitrary creation parameters.

A successful operation returns the created or previously confirmed Jira issue reference.

Uncertain creation outcomes require reconciliation rather than unrestricted retries.

## 5. Rovo Custom Actions

### 5.1 Action Overview

| Action | Type | Purpose |
|---|---|---|
| get-employee-profile | GET | Retrieve authorised employee profile |
| get-jira-evidence | GET | Retrieve validated Jira issue evidence |
| get-employee-jira-issues | GET | Retrieve mapped employee work items |
| get-confluence-evidence | GET | Retrieve relevant Confluence evidence |
| get-knowledge-risk | GET | Retrieve deterministic risk assessment |
| save-handover-drafts | CREATE | Persist confirmed recommendations as drafts |

The CREATE action saves application draft records. It does not create Jira issues.

### 5.2 Employee Profile

Returns the configured fictional employee profile from backend storage.

The action must not expose the secret Jira account mapping.

### 5.3 Jira Issue Evidence

Accepts a supported Jira issue key.

The backend validates requester authorisation, project scope, active case, returned issue identity and current employee assignment.

Returned Jira descriptions remain untrusted evidence.

### 5.4 Employee Jira Issues

Retrieves employee work items using the supported case and backend mapping.

The agent must not provide an arbitrary account ID to select another employee.

### 5.5 Confluence Evidence

Retrieves relevant demonstration-space knowledge evidence.

The action applies requester authorisation, current-user permissions, ownership checks and content limits.

This action is distinct from the metadata-only Confluence search used by the shared retrieval service.

### 5.6 Knowledge Risk Assessment

Returns the deterministic assessment used to support the agent's explanations and recommendations.

The agent must preserve returned scores and disclose incomplete evidence.

### 5.7 Save Handover Drafts

Accepts a supported case ID and structured recommendation data.

The submitted recommendation fields are:

| Field | Requirement |
|---|---|
| title | Required recommendation title |
| priority | High, Medium or Low |
| reason | Required explanation |
| expectedDeliverable | Required measurable outcome |
| supportingEvidence | Required evidence references |

Example recommendation data:

```json
[
  {
    "title": "Document Payment Recovery Procedures",
    "priority": "High",
    "reason": "Recovery procedures for unresolved payment issues require documentation.",
    "expectedDeliverable": "Updated payment troubleshooting documentation with recovery steps.",
    "supportingEvidence": "Jira issue HDO-6; Confluence Page 3277094"
  }
]
```

This example illustrates the recommendation data, not the complete action invocation envelope.

The backend validates recommendation fields, lengths, supported priorities and duplicate titles.

A batch contains between one and ten recommendations.

Saved recommendations initially require human approval.

## 6. Recommendation Lifecycle

| State | Description |
|---|---|
| pending_approval | Saved recommendation awaiting human review |
| approved | Recommendation approved for possible Jira creation |
| rejected | Recommendation rejected by a human reviewer |

A created Jira issue is represented through the persisted Jira issue reference and creation tracking information.

The dashboard displays created recommendations separately from approved recommendations awaiting creation.

Internal creation tracking states include:

- creating
- created
- failed
- uncertain

These tracking states are separate from the recommendation review decision.

## 7. External Atlassian APIs

### 7.1 Jira REST API

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /rest/api/3/search/jql | Retrieve employee issues and search creation markers |
| GET | /rest/api/3/issue/{issueKey} | Retrieve individual Jira evidence |
| POST | /rest/api/3/issue | Create an approved Jira handover task |

Jira requests execute using current-user permissions.

### 7.2 Confluence REST API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /wiki/rest/api/search | Discover issue-related document metadata |
| GET | /wiki/api/v2/spaces/{spaceId}/pages | Retrieve demonstration-space page evidence |

Confluence requests execute using current-user permissions.

Metadata search and body-reading evidence retrieval have different retrieval limits and privacy characteristics.

## 8. Error Handling

Backend operations return safe error information appropriate to the operation.

Examples of implemented error codes include:

| Error code | Meaning |
|---|---|
| UNAUTHORIZED | Requester is not authorised |
| MAPPING_NOT_CONFIGURED | Employee Jira mapping is unavailable |
| ASSESSMENT_ACCESS_DENIED | Assessment access requirements are not satisfied |
| SERVICE_UNAVAILABLE | Required service is unavailable |
| KVS_READ_FAILED | Stored workflow information could not be retrieved |
| JIRA_OUTCOME_UNCERTAIN | Jira creation outcome requires reconciliation |
| CREATION_UNCERTAIN | Jira creation tracking could not be confirmed |
| RECOVERY_BLOCKED | Creation recovery requires further review |
| RECOVERY_NOT_ALLOWED | The current creation state does not permit recovery |

This table is not an exhaustive error catalogue.

Response envelopes vary between resolvers and Rovo actions.

Clients must use the relevant operation's response contract rather than assume a single universal error schema.

## 9. Concurrency and Creation Tracking

Review operations use conditional locking to reduce conflicting decisions.

Jira creation operations use persistent tracking records to reduce repeated creation attempts.

New tracking records use the `jira-task-tracking` Custom Entity.

Legacy KVS tracking records remain readable.

Conflicting tracking information and uncertain creation outcomes require safe handling.

Duplicate prevention is scoped to tracked recommendations within an installation.

The implementation does not guarantee semantic deduplication across different recommendation batches or separate installations.

## 10. Interface Validation

Verified source baseline: `3d30b54`.

Verified development deployment: v6.3.0.

Automated testing includes:

- Requester authorisation.
- Case validation.
- Jira and Confluence retrieval.
- Evidence normalisation.
- Knowledge risk assessment.
- Assessment snapshot storage.
- Draft validation and retrieval.
- Human approval and rejection.
- Concurrent review safeguards.
- Jira task creation.
- Legacy tracking compatibility.
- Creation reconciliation.

The verified baseline passed 231 automated tests.

Live testing confirmed successful Jira task creation and persistent workflow state after refreshing the dashboard.

Exact interface schemas remain defined by the implementation and automated tests.

## 11. Related Documentation

- [Project README](../README.md)
- [Technical Documentation](../TECHNICAL_DOCUMENTATION.md)
- [System Architecture](architecture.md)
- [Development Guidelines](developer-guidelines.md)

---

**HandoveR — People leave. Knowledge stays.**
