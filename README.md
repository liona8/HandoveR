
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

### Environment Variable Configuration

HandoveR requires environment variables to configure requester authorisation, the fictional employee mapping and Jira retrieval settings.

| Variable | Required | Purpose | Example |
|---|---|---|---|
| `AUTHORIZED_REQUESTER_ACCOUNT_IDS` | Yes | Atlassian account IDs permitted to use authorised HandoveR operations. | `<account-id-1>,<account-id-2>` |
| `DEMO_JIRA_ACCOUNT_ID` | Yes | Jira account ID mapped to the fictional demonstration employee. | `<demo-account-id>` |
| `JIRA_LOOKBACK_DAYS` | No | Jira issue updated-date lookback period. Defaults to `365` when missing or invalid. Accepted range: 1–3650 days. | `365` |
| `AUTHORIZED_RECOVERY_ACCOUNT_IDS` | For recovery | Separate allowlist of operators permitted to recover eligible failed Jira creation attempts. | `<recovery-account-id>` |

**Configure variables using Forge CLI**

Run these commands from the Forge application directory:

```bash
forge variables set --encrypt -e development AUTHORIZED_REQUESTER_ACCOUNT_IDS

forge variables set --encrypt -e development DEMO_JIRA_ACCOUNT_ID

forge variables set -e development JIRA_LOOKBACK_DAYS 365

forge variables set --encrypt -e development AUTHORIZED_RECOVERY_ACCOUNT_IDS
```

Forge CLI will prompt for values when they are not supplied in the command.

**Configuration notes:**

- Replace `development` with the intended Forge environment.
- The requester and recovery allowlists accept comma-separated or newline-separated Atlassian account IDs.
- Configure `AUTHORIZED_RECOVERY_ACCOUNT_IDS` only for authorised recovery operators.
- Configure the required variables separately for each Forge environment.
- Encrypted variables should be used for account IDs and other sensitive configuration.
- Never commit actual account IDs, secrets or configured environment values to GitHub.
- The Jira lookback period is optional and defaults to 365 days