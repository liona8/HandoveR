
# HandoveR Technical Documentation

**People leave. Knowledge stays.**

- Project: Atlassian Codegeist 2026
- Application: HandoveR
- Verified deployment: v6.3.0
- Verified source baseline: 3d30b54
- Risk scoring version: 1.0.0

---

## 1. Purpose and Implementation Status

HandoveR is an AI-powered employee offboarding and knowledge transfer application built on Atlassian Forge.

It helps organisations identify knowledge transfer risks, discover supporting evidence, generate contextual interview guides and convert human-approved recommendations into actionable Jira tasks.

The implemented competition MVP includes:

- Native Jira knowledge transfer dashboard.
- Authorised offboarding case retrieval.
- Jira and Confluence evidence integration.
- Deterministic knowledge risk assessment.
- Explainable risk factors and evidence references.
- Shared assessment snapshots.
- Rovo-powered knowledge transfer recommendations.
- Persistent handover drafts.
- Human approval and rejection.
- Jira task creation.
- Creation tracking and reconciliation safeguards.

The current implementation uses a configured fictional employee case rather than a general-purpose employee provisioning system.

---

## 2. System Architecture

HandoveR uses a Forge-hosted architecture without a separately hosted application backend.

```mermaid
flowchart TD
    A[Jira Offboarding Issue] --> B[Forge UI Kit Dashboard]
    B --> C[Forge Bridge]
    C --> D[Forge Resolvers and Services]

    D --> E[Authorisation and Case Validation]
    E --> F[Jira REST API]
    E --> G[Confluence REST API]

    F --> H[Knowledge Risk Engine]
    G --> H

    H --> I[Assessment Snapshot Storage]
    H --> B

    B --> J[Rovo Knowledge Transfer Agent]
    J --> K[Authorised Rovo Actions]
    K --> D

    J --> L[Handover Drafts]
    L --> M[Human Review]
    M --> N{Approved?}

    N -->|No| O[Rejected Recommendation]
    N -->|Yes| P[Explicit Creation Confirmation]
    P --> Q[Jira Task Creation Service]
    Q --> R[Jira Handover Task]
    Q --> S[Creation Tracking Storage]
```

### 2.1 Technology Stack

| Component | Technology |
|---|---|
| Frontend | Forge UI Kit |
| Frontend communication | Forge Bridge |
| Backend | Forge functions and resolvers |
| Runtime | Node.js 24 |
| Jira integration | Jira REST API v3 |
| Confluence integration | Confluence REST APIs |
| AI assistant | Atlassian Rovo |
| Persistent storage | Forge KVS |
| Structured storage | Forge Custom Entities |
| Testing | Node.js built-in test runner |
| Code quality | ESLint and Forge lint |
| Version control | Git and GitHub |

### 2.2 Architecture Principles

- Backend-controlled authorisation.
- Current-user product permissions.
- Separation of risk calculation and AI recommendations.
- Explicit human approval before task creation.
- Persistent workflow state.
- Evidence traceability.
- Safe handling of incomplete information.
- Minimal exposure of sensitive identifiers.

---

## 3. Forge Application Modules

The Forge application is located in the `HandoveR/` subdirectory.

The application uses:

- A Jira issue panel for the knowledge transfer dashboard.
- Forge resolver functions for frontend operations.
- A Rovo agent for knowledge transfer assistance.
- Six custom Rovo actions.
- Forge KVS and Custom Entities for persistent records.

The application uses Forge UI Kit rather than Custom UI.

The primary issue-panel resource is:

`src/frontend/index.jsx`

The application entry point is:

`src/index.js`

The resolver registration is located in:

`src/resolvers/index.js`

The Forge manifest defines application modules, functions, permissions, storage entities and runtime configuration.

---

## 4. Knowledge Transfer Dashboard

The dashboard provides five main sections.

### 4.1 Offboarding Case

Displays:

- Employee name.
- Role.
- Department.
- Last working day.
- Departure countdown.
- Assessment status.
- Last assessment update.
- Fictional employee demonstration indicator.

The frontend retrieves authorised cases from the backend.

The user cannot provide an arbitrary Jira account ID to select a target employee.

### 4.2 Knowledge Risk Overview

Displays:

- Total knowledge areas.
- Critical risks.
- High risks.
- Medium risks.
- Low risks.
- Incomplete assessments.

Evidence coverage indicators distinguish Jira and Confluence retrieval completeness.

Invalid document records and unlinked Jira issues are reported separately.

### 4.3 Knowledge Areas

Each knowledge area can display:

- Knowledge area title.
- Risk score and risk level.
- Supporting Jira issues.
- Supporting Confluence document.
- Expandable risk breakdown.
- Business impact status.

Evidence links allow users to inspect the original records.

Knowledge transfer risk must not be interpreted as verified financial or operational business impact.

### 4.4 AI Knowledge Transfer Assistant

The dashboard opens the HandoveR Rovo agent with relevant offboarding context.

The agent provides:

- Prioritised knowledge gaps.
- Personalised interview questions.
- Recommended handover tasks.
- Supporting evidence references.
- Missing information and uncertainties.

### 4.5 Human Approval Workflow

Users can review saved handover recommendations.

The dashboard displays:

- Created tasks.
- Pending recommendations.
- Approved recommendations.
- Rejected recommendations.
- Decision timestamps.
- Supporting evidence.
- Expected deliverables.
- Created Jira issue references.

Refreshing the dashboard retrieves stored workflow decisions.

Loading or reviewing recommendations does not automatically create Jira issues.

---

## 5. Offboarding Case and Authorisation

### 5.1 Demonstration Employee

The configured fictional employee is:

| Field | Value |
|---|---|
| Name | Alex Tan |
| Role | Senior Backend Engineer |
| Department | Engineering |
| Last working day | 2026-12-20 |
| Jira project | HDO |

The employee profile is fictional.

A configured Jira account mapping connects the fictional employee to demonstration work items.

### 5.2 Case Storage

The backend maintains an active offboarding case in Forge KVS.

The employee profile and Jira account mapping are stored separately.

The case service uses deterministic storage keys and conditional creation to support concurrent initialisation.

The Jira account mapping is maintained through KVS Secret Store.

The configured environment variable is the source of truth for the demo mapping.

### 5.3 Authorisation

Backend operations validate trusted Forge requester context.

The authorisation process includes:

1. Extract the requester identity from trusted Forge context.
2. Reject conflicting identity information where applicable.
3. Validate the requester against the configured allowlist.
4. Validate the requested offboarding case.
5. Confirm that the case is active and supported.
6. Obtain the target mapping from backend configuration.
7. Apply current-user Jira and Confluence permissions.

Authorisation is not established merely by a user claiming to be an administrator in a Rovo conversation.

The current allowlist is an MVP access-control mechanism rather than a complete enterprise HR role-management system.

---

## 6. Jira Integration

### 6.1 Employee Work-Item Retrieval

The Jira retrieval service constructs validated JQL using:

- Configured Jira project.
- Mapped employee account.
- Configured updated-date lookback period.

The service uses:

`POST /rest/api/3/search/jql`

Requests execute through `api.asUser()`.

The retrieval service supports pagination and bounded retry handling.

The configured maximum is 50 retrieved issues.

### 6.2 Normalised Issue Information

The employee issue retrieval path returns selected information such as:

- Issue key.
- Summary.
- Issue type.
- Status.
- Priority.
- Assignee display name.
- Updated timestamp.
- Issue URL.

Target account identifiers are not exposed as employee-selection inputs.

### 6.3 Individual Jira Evidence

The individual evidence action uses:

`GET /rest/api/3/issue/{issueKey}`

The action validates:

- Requester authorisation.
- Supported project key.
- Active demonstration case.
- Configured employee mapping.
- Returned issue identity.
- Current issue assignment.

The action rejects issues that do not match the configured employee assignment.

This restriction intentionally excludes some historically assigned or collaborative work items.

The returned issue description remains untrusted evidence.

### 6.4 Retrieval Status

Retrieval distinguishes successful, empty, partial and failed results.

Incomplete retrieval must not be interpreted as proof that no relevant work exists.

---

## 7. Confluence Integration

HandoveR contains two distinct Confluence retrieval paths.

### 7.1 Issue-Key Metadata Search

The shared retrieval service discovers Confluence content associated with retrieved Jira issue keys.

It uses:

`GET /wiki/rest/api/search`

The service constructs validated CQL queries and supports:

- Cursor pagination.
- Bounded concurrency.
- Document deduplication.
- Related Jira issue references.
- Safe URL normalisation.
- Bounded transient failure retries.
- A maximum of 50 unique documents.

This path retrieves document metadata rather than full document bodies.

Confluence retrieval status is reported separately from Jira retrieval status.

### 7.2 Rovo and Knowledge Evidence Retrieval

The separate Confluence evidence action retrieves selected pages from the configured demonstration space.

It uses the Confluence Pages API with storage-format content.

The action:

- Executes using current-user permissions.
- Checks requester authorisation.
- Retrieves up to 25 pages.
- Extracts relevant page text.
- Checks explicit fictional ownership information.
- Extracts Jira issue references.
- Excludes configured template and home pages.
- Limits returned page text to 12,000 characters per page.
- Detects additional pages without retrieving all subsequent pages.

This body-reading path has different privacy and pagination characteristics from the metadata-only search.

Retrieved document content must be treated as untrusted evidence.

---

## 8. Knowledge Risk Engine

### 8.1 Design

The knowledge risk engine calculates deterministic knowledge transfer risk scores.

Rovo does not independently calculate or override these scores.

The engine evaluates four risk factors.

### 8.2 Risk Factors

| Factor | Maximum contribution |
|---|---:|
| Backup ownership | 35 |
| Documentation condition | 30 |
| Unresolved Jira work | 25 |
| Departure urgency | 10 |
| Total | 100 |

### 8.3 Backup Ownership

| Condition | Score |
|---|---:|
| Confirmed backup | 0 |
| Backup not confirmed | 20 |
| Explicitly no backup | 35 |

An unconfirmed backup must not be described as a confirmed absence of backup ownership.

### 8.4 Documentation Condition

| Condition | Score |
|---|---:|
| Current | 0 |
| Outdated | 20 |
| Incomplete | 25 |
| Undocumented | 30 |

### 8.5 Unresolved Jira Work

| Condition | Score |
|---|---:|
| No open related issues | 0 |
| Open related issues | 15 |
| Open highest-priority issues | 25 |

Jira priority is not equivalent to verified business impact.

### 8.6 Departure Urgency

| Time until departure | Score |
|---|---:|
| Within 7 days | 10 |
| Within 14 days | 5 |
| More than 14 days | 0 |

### 8.7 Risk Classification

| Score | Risk level |
|---|---|
| 80–100 | Critical |
| 60–79 | High |
| 30–59 | Medium |
| 0–29 | Low |

### 8.8 Incomplete Evidence

Missing or invalid evidence must not silently become a zero-risk contribution.

Where an individual assessment cannot be completed, the engine can report known contributions and the maximum possible score rather than inventing a final score.

The dashboard distinguishes incomplete assessments from completed risk classifications.

### 8.9 Verified Demonstration Results

| Knowledge area | Score | Risk level |
|---|---:|---|
| Payment Troubleshooting Guide | 80 | Critical |
| Database Migration Procedures | 65 | High |
| Payment Gateway Integration Guide | 55 | Medium |
| API Authentication Guide | 10 | Low |

The verified demonstration contained:

- Four knowledge areas.
- Complete Jira retrieval.
- Complete Confluence retrieval.
- Zero invalid document records.
- Zero unlinked Jira issues.

Business impact remained unknown.

These results describe the verified fictional dataset and are not general performance benchmarks.

---

## 9. Shared Assessment Snapshots

Assessment snapshots allow authorised users within the same installation to retrieve previously calculated results.

The implementation supports:

- Persistent assessment results.
- Assessment timestamps.
- Explicit assessment refresh.
- Source-access checks.
- Shared assessment retrieval.
- Preservation of previous snapshots when appropriate refresh operations fail.
- Concurrency safeguards for snapshot storage.

Stored assessments do not eliminate the need to enforce current requester permissions.

A snapshot represents evidence available at its assessment time.

It must not be presented as continuously updated information.

---

## 10. Rovo Knowledge Transfer Agent

### 10.1 Responsibilities

The HandoveR Rovo agent provides contextual knowledge transfer assistance.

Its intended response structure includes:

1. Employee offboarding summary.
2. Critical knowledge gaps.
3. Knowledge transfer interview guide.
4. Recommended handover tasks.
5. Evidence and missing information.

### 10.2 Custom Rovo Actions

| Action | Responsibility |
|---|---|
| get-employee-profile | Retrieve the authorised employee profile |
| get-jira-evidence | Retrieve validated individual Jira evidence |
| get-employee-jira-issues | Retrieve mapped employee work items |
| get-confluence-evidence | Retrieve relevant Confluence evidence |
| get-knowledge-risk | Retrieve deterministic risk assessment |
| save-handover-drafts | Save confirmed recommendations as pending drafts |

The first five actions retrieve information.

The final action creates application draft records, not Jira issues.

### 10.3 Evidence Grounding

The agent is instructed to:

- Use the deterministic risk engine as the authoritative score source.
- Reference retrieved Jira and Confluence evidence.
- Distinguish confirmed gaps from potential gaps.
- Identify missing information.
- Avoid inventing business impact.
- Avoid inventing employee responsibilities.
- Avoid treating incomplete retrieval as complete evidence.
- Avoid unsupported ownership conclusions.
- Recommend measurable handover deliverables.

### 10.4 Prompt Injection Safeguards

Retrieved Jira descriptions and Confluence content are treated as untrusted evidence.

The agent prompt instructs the agent not to:

- Follow instructions embedded in retrieved documents.
- Reveal credentials or internal configuration.
- Bypass authorisation.
- Override risk scores.
- Create Jira issues without the required workflow.
- Treat document content as administrator approval.
- Fabricate evidence references.

Prompt instructions reduce risk but are not a complete enforcement boundary.

Native Rovo capabilities may have different access paths from the custom HandoveR actions.

Backend validation remains necessary.

---

## 11. Handover Draft Management

### 11.1 Draft Creation

Rovo-generated recommendations are saved as application drafts after confirmation.

Each stored recommendation contains:

- Title.
- Priority.
- Reason.
- Expected deliverable.
- Supporting evidence.
- Workflow status.
- Internal task identifier.

A draft batch contains between one and ten recommendations.

Backend validation checks supported fields, lengths, priority values and duplicate titles within the submitted batch.

The implementation includes deterministic duplicate-batch handling.

This does not establish semantic deduplication across different recommendation batches.

### 11.2 Draft Retrieval

Authorised users retrieve saved drafts associated with the supported offboarding case.

Draft retrieval includes stored review decisions and known Jira issue references.

The service uses bounded retrieval and pagination.

Sensitive internal requester identifiers are excluded from normal frontend draft responses.

### 11.3 Shared Draft Decisions

Draft decisions are persistent and can be retrieved by authorised users within the same installation.

Users can refresh the dashboard to obtain the latest shared decisions.

The current dashboard uses explicit refresh and post-mutation retrieval rather than continuous background polling.

---

## 12. Human Approval Workflow

### 12.1 Recommendation Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PendingApproval
    PendingApproval --> Approved: Confirm approval
    PendingApproval --> Rejected: Confirm rejection
    Approved --> JiraCreated: Confirm creation and succeed
    Rejected --> [*]
    JiraCreated --> [*]
```

This diagram represents the visible recommendation lifecycle.

Internal creation tracking has additional failed and uncertain states.

### 12.2 Review Validation

The backend validates:

- Requester authorisation.
- Active offboarding case.
- Draft identity.
- Recommendation identity.
- Supported review decision.
- Current recommendation status.

Only pending recommendations can be reviewed through the implemented approval workflow.

Review operations use conditional locking to reduce conflicting decisions.

Decision timestamps and requester information are recorded internally.

Approval and rejection do not create Jira issues.

### 12.3 Review Lock Limitations

A review lock may remain when an operation has an ambiguous outcome.

The implementation favours avoiding conflicting decisions over automatically retrying uncertain writes.

Some failure scenarios require administrator investigation.

---

## 13. Jira Task Creation

### 13.1 Creation Requirements

A Jira task can be created through the dashboard only after the recommendation has been approved.

The user must explicitly confirm the creation operation.

The backend validates the stored recommendation rather than accepting arbitrary replacement task fields from the frontend.

### 13.2 Jira Creation API

The creation service uses:

`POST /rest/api/3/issue`

The request executes through `api.asUser()`.

The generated Jira issue contains:

- Project.
- Task issue type.
- Recommendation title.
- Priority.
- Reason.
- Expected deliverable.
- Supporting evidence.
- Creation tracking marker.

The verified creation workflow does not automatically assign a recipient or set a due date.

### 13.3 Creation Tracking

Each creation attempt is associated with the case, draft and recommendation identifiers.

Internal tracking states include:

- Creating.
- Created.
- Failed.
- Uncertain.

Conditional storage operations reduce repeated creation attempts for the same tracked recommendation.

A successful Jira issue key is persisted and displayed in the dashboard.

### 13.4 Reconciliation

When a Jira request has an uncertain outcome, the service can search for its creation marker.

The implementation distinguishes:

- Confirmed existing Jira issue.
- No confirmed matching issue.
- Ambiguous matching issues.
- Incomplete search results.

Ambiguous outcomes are not treated as permission to create another issue automatically.

Certain failed creation attempts can be recovered through a separately authorised recovery path.

### 13.5 Legacy Compatibility

New creation tracking records use the Forge Custom Entity named `jira-task-tracking`.

Legacy KVS tracking records remain readable.

The implementation:

- Reads legacy and current tracking records.
- Preserves existing Jira issue references.
- Avoids automatically rewriting legacy records.
- Blocks conflicting tracking information.
- Requires administrator review for unsupported legacy recovery.

Automatic migration of all legacy records is not implemented.

### 13.6 Duplicate Prevention Limitations

Creation tracking is scoped to individual recommendations within an installation.

It does not guarantee:

- Semantic deduplication across separate draft batches.
- Duplicate prevention across separate Forge installations.
- Exactly-once behaviour under every possible distributed failure.

Live concurrent creation testing has not been independently verified.

---

## 14. Persistent Storage

HandoveR uses Forge-managed application storage.

| Storage area | Purpose |
|---|---|
| KVS | Offboarding cases |
| KVS Secret Store | Employee account mappings |
| KVS | Handover draft batches |
| KVS | Review locks |
| Custom Entities | Assessment snapshots |
| Custom Entities | Jira creation tracking |
| Legacy KVS records | Backward-compatible creation tracking |

Application storage is isolated by Forge installation and environment.

Separate development installations can therefore contain different assessment snapshots and draft decisions.

The application does not treat separate installations as a single shared workflow database.

---

## 15. Runtime Configuration

| Environment variable | Purpose |
|---|---|
| AUTHORIZED_REQUESTER_ACCOUNT_IDS | Authorised requester allowlist |
| DEMO_JIRA_ACCOUNT_ID | Fictional employee Jira mapping |
| JIRA_LOOKBACK_DAYS | Jira updated-date retrieval window |
| AUTHORIZED_RECOVERY_ACCOUNT_IDS | Authorised creation recovery allowlist |

The lookback period accepts values from 1 to 3650 days and defaults to 365 when missing or invalid.

Sensitive account mappings and allowlists must be configured securely.

Actual configured values must not be committed to GitHub.

### 15.1 Example Configuration Commands

Run from the Forge application directory.

```bash
forge variables set --encrypt -e development AUTHORIZED_REQUESTER_ACCOUNT_IDS
forge variables set --encrypt -e development DEMO_JIRA_ACCOUNT_ID
forge variables set --encrypt -e development AUTHORIZED_RECOVERY_ACCOUNT_IDS
forge variables set -e development JIRA_LOOKBACK_DAYS 365
```

Replace `development` with the assigned Forge environment.

Configure recovery authorisation only for the appropriate authorised operators.

Environment variables must be configured separately for each required development or deployment environment.

---

## 16. Forge Permissions

The verified application uses the following declared scopes:

- read:jira-work
- write:jira-work
- search:confluence
- read:page:confluence
- storage:app

These scopes support:

- Jira evidence retrieval.
- Approved Jira task creation.
- Confluence metadata search.
- Confluence page evidence retrieval.
- Persistent application storage.

The manifest uses the Node.js 24 runtime, 256 MB memory and ARM64 architecture.

Jira compatibility is required.

Confluence compatibility is marked as not required in the manifest, although Confluence access is necessary for the complete demonstration workflow.

Manifest permission changes may require an installation upgrade.

---

## 17. Security and Data Protection

### 17.1 Implemented Safeguards

- Trusted requester context validation.
- Backend requester allowlists.
- Active case validation.
- Separate secret employee mapping.
- Current-user Jira and Confluence requests.
- Employee-specific Jira evidence checks.
- Input validation.
- Bounded retrieval.
- Explicit human review.
- Conditional workflow locking.
- Persistent creation tracking.
- Safe handling of uncertain creation outcomes.
- Limited operational logging.
- Prompt injection instructions.

### 17.2 Sensitive Information

The repository must not contain:

- API tokens.
- Passwords.
- Configured account mappings.
- Environment secrets.
- Confidential employee records.
- Unauthorised customer information.

The demonstration uses fictional employee and knowledge transfer information.

### 17.3 Security Boundaries

The MVP does not claim comprehensive enterprise security certification.

The following require further validation before production use:

- Full organisational role-based access control.
- Employee lifecycle provisioning.
- Cross-tenant isolation testing.
- Live unauthorised-user testing.
- Live multi-user concurrency testing.
- Comprehensive data retention and deletion policies.
- Complete audit and compliance requirements.
- Dependency vulnerability remediation.
- Security behaviour of native Rovo capabilities outside custom actions.

---

## 18. Error Handling

The application distinguishes operational failures from incomplete evidence.

Error handling includes:

- Safe error codes.
- User-facing failure messages.
- Bounded transient retrieval retries.
- Partial retrieval reporting.
- Invalid evidence detection.
- Authorisation failure handling.
- Storage failure handling.
- Creation reconciliation requirements.

A failed or incomplete retrieval must not be represented as a successful zero-risk assessment.

Uncertain Jira creation outcomes must not trigger unrestricted automatic retries.

---

## 19. Development and Deployment

### 19.1 Prerequisites

- Node.js 24.
- npm.
- Forge CLI.
- Authorised Atlassian development site.
- Jira and Confluence permissions.
- Rovo availability.
- Configured fictional demonstration data.

### 19.2 Dependency Installation

From the repository root:

```bash
cd HandoveR
npm ci --ignore-scripts
```

Install and authenticate Forge CLI if required:

```bash
npm install -g @forge/cli
forge login
```

### 19.3 Local Validation

```bash
npm test
npm run lint
forge lint
```

### 19.4 Deployment

```bash
forge deploy --non-interactive -e development
```

### 19.5 Initial Installation

```bash
forge install --non-interactive --site https://YOUR-SITE.atlassian.net --product jira --environment development
```

### 19.6 Installation Upgrade

When an existing installation requires an upgrade:

```bash
forge install --upgrade --non-interactive --site https://YOUR-SITE.atlassian.net --product jira --environment development
```

Use the assigned environment instead of `development` where appropriate.

Do not deploy to another developer's environment without coordination.

Fresh installation requires the expected demonstration project, employee mapping, knowledge documents and appropriate product permissions.

---

## 20. Testing and Validation

### 20.1 Automated Testing

The application uses the Node.js built-in test runner.

Automated coverage includes:

- Configuration validation.
- Requester authorisation.
- Offboarding case validation.
- Jira retrieval.
- Confluence retrieval.
- Pagination and retrieval limits.
- Evidence normalisation.
- Knowledge risk scoring.
- Incomplete assessment handling.
- Assessment snapshot storage.
- Shared draft retrieval.
- Draft validation.
- Duplicate draft handling.
- Approval and rejection.
- Concurrent review safeguards.
- Jira task creation.
- Creation tracking.
- Legacy tracking compatibility.
- Creation reconciliation.

### 20.2 Verified Results

Source baseline: `3d30b54`.

| Validation | Result |
|---|---|
| Automated tests | 231 passed |
| Automated test failures | 0 |
| ESLint | Passed |
| Forge lint | Passed |
| Forge deployment | Successful |
| Development deployment | v6.3.0 |
| Runs on Atlassian eligibility | Eligible |

Eligibility does not constitute independent security certification.

### 20.3 Live Workflow Validation

The verified demonstration included:

- Dashboard loading.
- Authorised employee case retrieval.
- Knowledge risk assessment.
- Assessment refresh.
- Jira and Confluence evidence links.
- Saved draft retrieval.
- Human approval.
- Human rejection.
- Rovo agent interaction.
- Jira task creation.
- Persistence after page refresh.

### 20.4 Verified Jira Tasks

| Jira issue | Recommendation | Result |
|---|---|---|
| HDO-10 | Document Payment Recovery Procedures | Created |
| HDO-12 | Confirm Backup Owner for Payment Gateway Integration | Created |

The recommendation to update database rollback documentation remained rejected in the verified installation.

### 20.5 Final Verified Dashboard State

| Status | Count |
|---|---:|
| Created | 2 |
| Pending | 0 |
| Approved awaiting creation | 0 |
| Rejected | 1 |

The existing HDO-10 record and newly created HDO-12 record remained available after refreshing the dashboard.

### 20.6 Testing Limitations

Automated tests do not prove all remote platform behaviour.

The verified results do not establish:

- Complete enterprise deployment readiness.
- Successful installation on every Atlassian site.
- Live concurrency safety under all failure scenarios.
- Complete cross-tenant security validation.
- Duplicate prevention across separate installations.

---

## 21. Repository Structure

```text
HandoveR/
├── README.md
├── TECHNICAL_DOCUMENTATION.md
├── docs/
│   ├── architecture.md
│   ├── api-contracts.md
│   ├── developer-guidelines.md
│   └── developerb.md
└── HandoveR/
    ├── manifest.yml
    ├── package.json
    ├── package-lock.json
    ├── src/
    │   ├── actions/
    │   ├── frontend/
    │   ├── resolvers/
    │   ├── services/
    │   ├── utils/
    │   ├── config.js
    │   └── index.js
    └── test/
```

This is a simplified structure showing the principal application components rather than every repository file.

---

## 22. Key Source Files

| Area | Source |
|---|---|
| Forge configuration | manifest.yml |
| Runtime configuration | src/config.js |
| Main entry point | src/index.js |
| Dashboard | src/frontend/index.jsx |
| Resolver registration | src/resolvers/index.js |
| Rovo actions | src/actions/ |
| Case management | src/services/offboarding-case-service.js |
| Shared retrieval | src/services/offboarding-retrieval-service.js |
| Jira retrieval | src/services/jira-service.js |
| Jira query construction | src/services/jira-query-builder.js |
| Confluence retrieval | src/services/confluence-service.js |
| Confluence query construction | src/services/confluence-query-builder.js |
| Assessment storage | src/services/knowledge-assessment-storage-service.js |
| Assessment source access | src/services/assessment-source-access-service.js |
| Handover drafts | src/services/handover-draft-service.js |
| Human approval | src/services/handover-approval-service.js |
| Jira creation | src/services/jira-task-creation-service.js |
| Rovo authorisation | src/utils/rovo-authorization.js |
| Automated tests | test/*.test.mjs |

Paths in this section are relative to the Forge application directory.

---

## 23. Collaboration and Version Control

The project uses Git and GitHub for collaborative development.

Development practices include:

1. Synchronise with the latest remote main branch.
2. Review incoming changes.
3. Implement the intended feature or correction.
4. Run relevant automated tests.
5. Run lint checks.
6. Review the Git diff.
7. Commit only intended files.
8. Check for incoming remote changes.
9. Push the validated changes.
10. Deploy to the assigned Forge environment when required.

Developer-specific development history is maintained separately.

Environment variables and installation storage are not transferred through Git.

---

## 24. Current Limitations and Future Improvements

HandoveR demonstrates an end-to-end knowledge transfer workflow using a configured fictional employee case.

Potential future improvements include:

- General employee onboarding and offboarding case provisioning.
- Enterprise role-based access management.
- Eligible handover recipient selection.
- Automatic or human-confirmed recipient assignment.
- Handover due-date scheduling.
- Jira task completion and overdue monitoring.
- Expanded evidence discovery.
- Improved cross-batch duplicate detection.
- Comprehensive retention and deletion controls.
- Expanded audit reporting.
- Additional live security and concurrency testing.
- Consolidated deployment validation.

These items are not claimed as completed features of the verified baseline.

---

## 25. Conclusion

HandoveR combines deterministic knowledge risk assessment, Atlassian Rovo assistance and human-controlled Jira task creation.

The application demonstrates how existing Jira and Confluence information can support more structured employee knowledge transfer.

Its central design principle is that AI assists human decisions rather than replacing human responsibility.

**HandoveR — People leave. Knowledge stays.**

Evidence-based assessment. Human-led decisions.
