
# HandoveR System Architecture

**People leave. Knowledge stays.**

## 1. Architecture Overview

HandoveR is a Forge-hosted employee offboarding and knowledge transfer application that integrates Jira, Confluence and Atlassian Rovo.

The architecture separates deterministic risk assessment, AI-generated recommendations and human-controlled task creation.

## 2. System Architecture Diagram

```mermaid
flowchart TD
    U[Authorised User] --> UI[Jira Issue Panel - Forge UI Kit]
    UI --> BR[Forge Bridge]
    BR --> BE[Forge Backend and Resolvers]

    BE --> AUTH[Authorisation and Case Validation]
    AUTH --> CASE[Offboarding Case Service]
    CASE --> KVS[(Forge KVS and Secret Store)]

    AUTH --> JIRA[Jira REST API]
    AUTH --> CONF[Confluence REST API]

    JIRA --> EVID[Evidence Normalisation]
    CONF --> EVID

    EVID --> RISK[Knowledge Risk Engine]
    RISK --> SNAP[(Assessment Snapshots)]
    RISK --> UI

    UI --> ROVO[Atlassian Rovo Agent]
    ROVO --> ACT[Authorised Custom Actions]
    ACT --> BE

    ROVO --> DRAFT[Handover Draft Service]
    DRAFT --> KVS
    DRAFT --> REVIEW[Human Approval Workflow]

    REVIEW --> DECISION{Review Decision}
    DECISION -->|Reject| REJECT[Rejected Recommendation]
    DECISION -->|Approve| CONFIRM[Explicit Creation Confirmation]

    CONFIRM --> CREATE[Jira Task Creation Service]
    CREATE --> TRACK[(Creation Tracking)]
    CREATE --> TASK[Created Jira Handover Task]

    TASK --> UI
```

This diagram represents the logical application architecture rather than individual network requests.

## 3. Architecture Components

| Component | Responsibility |
|---|---|
| Forge UI Kit | Native Jira knowledge transfer dashboard |
| Forge Bridge | Communication between frontend and backend |
| Forge Resolvers | Backend operation entry points |
| Authorisation Service | Requester and case validation |
| Offboarding Case Service | Employee case and mapping management |
| Jira Integration | Employee work-item retrieval and approved task creation |
| Confluence Integration | Document discovery and knowledge evidence retrieval |
| Evidence Normalisation | Validation and preparation of retrieved evidence |
| Knowledge Risk Engine | Deterministic and explainable risk assessment |
| Assessment Storage | Persistent and shared assessment snapshots |
| Rovo Agent | Contextual interview guides and recommendations |
| Handover Draft Service | Validation and persistence of proposed tasks |
| Approval Service | Explicit human approval and rejection |
| Jira Task Creation Service | Validated creation of approved recommendations |
| Creation Tracking | Duplicate-attempt safeguards and reconciliation |

## 4. Application Workflow

### Stage 1: Employee Offboarding

The dashboard retrieves an authorised offboarding case from the backend.

The employee account mapping remains on the backend and is not supplied by the frontend.

### Stage 2: Evidence Retrieval

The backend retrieves relevant Jira work items and Confluence evidence using current-user product permissions.

Incomplete or failed retrieval is reported explicitly.

### Stage 3: Risk Assessment

The deterministic risk engine evaluates:

- Backup ownership.
- Documentation condition.
- Unresolved Jira work.
- Departure urgency.

The resulting scores, risk factors and evidence references are displayed in the dashboard.

Assessment snapshots are stored for subsequent authorised retrieval.

### Stage 4: AI Knowledge Transfer Assistance

The Rovo agent uses authorised custom actions to retrieve relevant evidence and risk assessment results.

It generates contextual interview questions and recommended handover tasks.

The agent must not independently override deterministic risk scores.

### Stage 5: Human Review

Confirmed recommendations are saved as pending handover drafts.

Authorised users review each recommendation and explicitly approve or reject it.

Approval alone does not create a Jira issue.

### Stage 6: Jira Task Creation

An approved recommendation can be converted into a Jira task after explicit creation confirmation.

The backend validates the stored recommendation and checks existing creation tracking records.

Successful Jira issue references are persisted and displayed in the dashboard.

## 5. Data Storage Architecture

| Storage mechanism | Stored information |
|---|---|
| Forge KVS | Offboarding cases and handover draft batches |
| Forge KVS Secret Store | Employee account mappings |
| Forge KVS | Review locks |
| Forge Custom Entities | Assessment snapshots |
| Forge Custom Entities | Jira task creation tracking |
| Legacy KVS records | Existing creation tracking records |

New Jira creation tracking records use the `jira-task-tracking` Custom Entity.

Legacy tracking records remain readable to preserve existing Jira issue references.

Application storage is isolated by Forge installation and environment.

## 6. Security Architecture

HandoveR uses multiple safeguards:

- Trusted Forge requester context.
- Backend requester allowlists.
- Active offboarding case validation.
- Separate secret employee mappings.
- Current-user Jira and Confluence permissions.
- Employee-specific Jira evidence validation.
- Backend input validation.
- Explicit human approval.
- Conditional review and creation operations.
- Persistent creation tracking.
- Prompt injection safeguards.

Retrieved Jira and Confluence content is treated as untrusted evidence.

Rovo prompt instructions support responsible AI behaviour but are not a complete security enforcement boundary.

## 7. Architectural Design Decisions

| Decision | Rationale |
|---|---|
| Forge UI Kit | Native Atlassian integration without a separately hosted frontend |
| Forge-hosted backend | Keep application logic within the Forge platform |
| Current-user API requests | Respect existing product permissions |
| Deterministic risk engine | Provide consistent and explainable risk scores |
| Rovo integration | Generate contextual knowledge transfer assistance |
| Human approval | Prevent automatic Jira task creation from AI recommendations |
| Persistent snapshots | Support shared assessment retrieval |
| Conditional storage operations | Reduce conflicting workflow decisions |
| Creation tracking | Reduce duplicate attempts and support reconciliation |
| Legacy record compatibility | Preserve previously created Jira issue references |

## 8. Architecture Validation

Verified source baseline: `3d30b54`.

Verified development deployment: v6.3.0.

- 231 automated tests passed.
- ESLint passed.
- Forge lint passed.
- Forge deployment succeeded.
- Live knowledge risk assessment verified.
- Rovo agent interaction verified.
- Human approval and rejection verified.
- Jira task creation verified.
- Stored workflow persistence verified after refresh.

The deployed version was reported as eligible for Runs on Atlassian.

## 9. Current Architectural Limitations

The verified implementation is a competition MVP using a configured fictional employee case.

The following areas require further development or validation:

- General employee case provisioning.
- Enterprise role-based access control.
- Recipient assignment and scheduling.
- Comprehensive task completion monitoring.
- Cross-installation duplicate prevention.
- Comprehensive audit and data retention controls.
- Live concurrent operation testing.
- Independent cross-tenant security testing.
- Consolidated final deployment validation.

The architecture does not claim production-ready enterprise security or exactly-once Jira task creation under all distributed failure scenarios.

## 10. Related Documentation

- [Project README](../README.md)
- [Technical Documentation](../TECHNICAL_DOCUMENTATION.md)
- [API Interface Overview](api-contracts.md)
- [Development Guidelines](developer-guidelines.md)

---

**HandoveR — People leave. Knowledge stays.**

Evidence-based assessment. Human-led decisions.
