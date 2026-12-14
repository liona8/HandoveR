# HandoveR

**People leave. Knowledge stays.**

HandoveR is an AI-powered employee offboarding and knowledge transfer application built on Atlassian Forge.

It helps organisations identify potential knowledge-loss risks, generate contextual knowledge transfer interview guides using Rovo, and create actionable Jira handover tasks.

## Core Features

- Employee offboarding analysis through a Jira issue panel.
- Authorised Jira work-item retrieval.
- Authorised Confluence document discovery.
- Explainable knowledge-loss risk scoring.
- Rovo-powered knowledge transfer interview guide.
- Human-reviewed Jira handover task creation.
- Permission-aware data access and minimal data retention.

## Technology Stack

- Atlassian Forge
- Jira REST API
- Confluence REST API
- Forge UI Kit
- Rovo Agent
- Forge KVS
- JavaScript / Node.js

## Project Structure

See the `docs/` directory for architecture, development guidelines and API contracts.

## Development

Node.js version: 24 LTS

```bash
nvm use
```

Forge CLI:

```bash
npm install -g @forge/cli
forge login
```

## Security

- Never commit API tokens, passwords or environment secrets.
- Use fictional data for demonstrations.
- Enforce authorisation on backend operations.
- Require explicit human approval before creating Jira tasks.

## Project Status

MVP development – Atlassian Codegeist 2026.