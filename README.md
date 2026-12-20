
# HandoveR

**People leave. Knowledge stays.**

*Identify risks. Preserve knowledge. Enable continuity.*

HandoveR is an AI-powered employee offboarding and knowledge transfer application built on Atlassian Forge for Codegeist 2026.

## The Problem

When employees leave, unfinished work, undocumented procedures and unconfirmed backup ownership can create knowledge gaps. Traditional offboarding checklists do not necessarily reveal these risks.

## Our Solution

HandoveR brings Jira work items, Confluence evidence, explainable risk assessment and Atlassian Rovo into a single Jira issue panel.

It helps teams identify what needs to be transferred, ask contextual interview questions and turn reviewed recommendations into actionable Jira tasks.

## Key Features

- Authorised offboarding case selection and departure countdown.
- Evidence-based knowledge transfer risk assessment.
- Explainable risk scoring and supporting evidence links.
- Rovo-powered personalised interview guides.
- Prioritised knowledge gaps and handover recommendations.
- Persistent draft batches and explicit human approval or rejection.
- Jira task creation from approved stored recommendations.
- Task creation tracking and reconciliation safeguards.
- Shared assessment snapshots and draft decisions within an installation.

## How It Works

1. Open the HandoveR panel on a demo offboarding issue.
2. Load the authorised employee case.
3. Review the knowledge risk assessment.
4. Explore Jira and Confluence evidence and risk breakdowns.
5. Generate recommendations using the Rovo agent.
6. Confirm and save the proposed handover tasks.
7. Review, approve or reject each recommendation.
8. Explicitly confirm Jira task creation for an approved recommendation.

## Technology Stack

| Technology | Purpose |
|---|---|
| Atlassian Forge | Application platform |
| Forge UI Kit | Native Jira user interface |
| Forge Bridge | Frontend and backend communication |
| Jira REST API | Work-item retrieval and task creation |
| Confluence REST API | Knowledge evidence retrieval |
| Atlassian Rovo | AI-powered knowledge transfer assistant |
| Forge KVS | Persistent application storage |
| Forge Custom Entities | Structured assessment and creation tracking |
| JavaScript | Application development |
| Node.js 24 | Runtime and automated testing |

## Architecture and Documentation

- [System Architecture](docs/architecture.md)
- [Technical Documentation](TECHNICAL_DOCUMENTATION.md)
- [API Interface Overview](docs/api-contracts.md)
- [Development Guidelines](docs/developer-guidelines.md)
- [Developer B Development History](docs/developerb.md)

## Development Setup

### Prerequisites

- Node.js 24
- npm
- Atlassian Forge CLI
- Authorised Atlassian development site
- Jira, Confluence and Rovo access

### Installation

From the repository root:

```bash
cd HandoveR
npm ci --ignore-scripts
npm install -g @forge/cli
forge login
```

Configure the demo employee mapping and requester allowlists using encrypted Forge environment variables.

See the technical documentation for configuration requirements. Prepare the fictional HDO project and demo Confluence evidence before running the workflow.

### Testing

```bash
npm test
npm run lint
forge lint
```

### Deployment

```bash
forge deploy --non-interactive -e development
```

### Install the Application

```bash
forge install --non-interactive --site https://YOUR-SITE.atlassian.net --product jira --environment development
```

Use your assigned environment instead of `development` when collaborating.

Upgrade an existing installation when required by manifest permission changes.

Do not deploy over another developer's environment without coordination.

## Security and Responsible AI

HandoveR is designed to support human-led knowledge transfer decisions.

- Backend authorisation and current-user product permissions constrain custom evidence retrieval.
- Employee account mappings are kept separate from displayed profiles.
- Retrieved content is treated as untrusted evidence.
- AI prompt safeguards are not a complete security boundary.
- The deterministic risk engine provides scores.
- Rovo explains evidence and recommends actions.
- Explicit human approval and creation confirmation are required before the dashboard creates Jira tasks.
- Credentials, configured account mappings and confidential source content must never be committed to the repository.

## Testing and Validation

Verified baseline: commit `3d30b54`.

Development deployment: v6.3.0.

| Validation | Result |
|---|---|
| Automated tests | 231 passed |
| ESLint | Passed |
| Forge lint | Passed |
| Forge deployment | Successful |
| Live smoke checks | 9 passed |
| Human approval workflow | Verified |
| Jira task creation | Verified |
| Data persistence after refresh | Verified |
| Runs on Atlassian eligibility | Eligible |

Existing HDO-10 and newly created HDO-12 remained linked after refreshing the dashboard. The rejected recommendation remained rejected.

## Current Limitations

HandoveR is a working competition MVP using a fictional, configured employee case.

- It is not a general HR provisioning system.
- Risk scores represent knowledge transfer risk, not verified business impact.
- Evidence coverage depends on permissions and retrieval limits.
- Task assignees and due dates are not automatically set by the verified creation workflow.
- Duplicate prevention is scoped to tracked recommendations within an installation.
- Cross-installation and semantic deduplication are not established.
- Live multi-user concurrency and unauthorised-user testing are not independently verified.
- Legacy uncertain creation records require administrator review.

## Team and Submission

Built collaboratively for Atlassian Codegeist 2026.

Development history is available in the repository.

Final team credits and demo video link will be added before submission.

---

**HandoveR — People leave. Knowledge stays.**

Evidence-based assessment. Human-led decisions.
