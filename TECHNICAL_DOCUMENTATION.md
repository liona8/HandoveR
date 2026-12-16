# HandoveR Technical Documentation

## Scope and implementation status

HandoveR is an Atlassian Forge app in the `HandoveR/` subdirectory. The implementation currently includes a Jira issue panel, a temporary Jira admin diagnostics page, case/Jira retrieval resolvers, Rovo actions and an issue-key-based Confluence metadata search. The production-facing issue-panel UI remains the Forge starter Hello World UI. The feature overview in the root README describes intended product capabilities; risk scoring and handover task creation are not implemented.

## Architecture and modules

The app uses Forge UI Kit, Forge Bridge, Forge functions/resolvers, `@forge/api`, `@forge/kvs`, and Node.js 24 runtime configuration. It does not use Custom UI. Main modules in `HandoveR/manifest.yml`:

| Forge module | Current behavior |
| --- | --- |
| `jira:issuePanel` (`handover-hello-world-issue-panel`) | Loads `src/frontend/index.jsx`, which invokes `getText` and displays “Hello world!” plus resolver text. It is not an employee-selection interface. |
| `jira:adminPage` (`handover-temporary-admin-diagnostics`) | Loads `src/frontend/diagnostics.jsx`; displays JSON from case-list and Jira retrieval resolvers through `@forge/bridge` `invoke`. The Jira response also includes the additive Confluence block. |
| `rovo:agent` (`handover-knowledge-agent`) | Configures a Rovo agent with a substantial evidence and response prompt. Its real behavior is also bounded by the implemented actions and permissions. |
| `action` modules | Four read-only Rovo actions: employee profile, Jira issue detail, employee Jira issues, and Confluence evidence. |
| `function` modules | One UI Kit resolver plus four Rovo action handlers, all wired through `src/index.js`. |

`src/resolvers/index.js` creates the Jira/Confluence retrieval service and registers `getText`, `getAvailableOffboardingCases`, and `retrieveEmployeeJiraIssues`. `src/index.js` exports the resolver handler and action handlers.

## Frontend

- `src/frontend/index.jsx`: unchanged starter UI; it does not select employees or render retrieved issue/document data.
- `src/frontend/diagnostics.jsx`: temporary admin diagnostics page. It loads cases, invokes retrieval using a case ID returned by the case-list resolver, and renders complete JSON responses. It does not submit account IDs. Calls are subject to resolver authorization and user-context product access.
- Both resources use Forge UI Kit/Reconciler and Forge Bridge. There is no separate public REST endpoint.

## Case record, mapping and authorization

### Case and mapping storage

`src/config.js` defines the default active demo record for fictional Alex Tan, including role, department, last working date, case ID and `isDemoMapping: true`. `offboarding-case-service.js` initializes the case in Forge KVS using a deterministic KVS key and `FAIL_IF_EXISTS` behavior to tolerate concurrent initialization.

The Jira account mapping is separate from the employee profile and stored through KVS Secret Store under a separate key. `DEMO_JIRA_ACCOUNT_ID` supplies the mapping; if it is missing or invalid, stale mapping is deleted and retrieval fails safely. The environment variable is treated as source of truth and refreshes the secret record. Account IDs are not included in case-list or issue-retrieval responses or structured service logs.

### Runtime configuration

| Variable | Purpose | Behavior |
| --- | --- | --- |
| `AUTHORIZED_REQUESTER_ACCOUNT_IDS` | Comma/newline-separated backend allowlist | Empty, malformed, missing or nonmatching allowlist denies case listing and Jira resolver retrieval. Rovo actions use the same configuration via `authorizeRovoRequester`. |
| `DEMO_JIRA_ACCOUNT_ID` | Demo target account mapping | Must pass the configured account-ID shape check; otherwise mapping is unavailable. No value is documented here. |
| `JIRA_LOOKBACK_DAYS` | Jira updated-date window | Integer from 1 to 3650; defaults to 365 when missing or invalid. |

Set Forge environment variables from the app directory. Store the mapping and allowlist encrypted, as described in `BACKEND_SETUP.md`. This documentation intentionally contains no configured values.

The retrieval resolver checks trusted Forge requester context against the allowlist, validates the selected case ID against the active stored demo case, and obtains mapping on the backend. It does not accept a target Jira account ID from the frontend. Rovo actions separately validate trusted principal/context identity, reject conflicts, and enforce the same allowlist.

## Jira integration

### Employee issue retrieval flow

1. The resolver receives a case ID and trusted Forge account context.
2. The backend checks the allowlist and exact supported case ID, then validates that the stored case is active and structurally valid.
3. It gets the mapping from KVS Secret Store. Missing mapping returns `MAPPING_NOT_CONFIGURED` before a Jira request.
4. `jira-query-builder.js` validates project key, mapped account ID and lookback period, then constructs JQL scoped to project `HDO`, the mapped assignee and the updated-date window. It sorts by priority and updated date.
5. `jira-service.js` sends Jira API requests with `api.asUser()`, requesting only summary, issue type, status, priority, assignee display name and updated timestamp.
6. It follows Jira page tokens, normalizes records and returns no more than 50 issues. Requests retry bounded network, 429 and 5xx failures.

Endpoint used by `jira-service.js`: `POST /rest/api/3/search/jql`. The separate `getJiraIssueEvidence` Rovo action uses `GET /rest/api/3/issue/{issueKey}` with summary, status, description, due date and labels for HDO issue keys. It is also user-context and allowlisted.

Normalized employee issue fields are `key`, `summary`, `issueType`, `status`, `priority`, assignee display name, `updated`, and `url`. They omit account IDs, issue descriptions and other fields from this list retrieval path.

### Jira status and metadata

The resolver response uses Jira `status`: `success`, `empty`, `partial` or `error`; `retrieval` contains `totalRetrieved`, `hasMore`, `partial`, and maximum (50); `issues` contains normalized items; `errors` contains safe codes. On a page failure after some results, the service returns the accumulated results as partial. Malformed issue records are skipped and mark the result partial. Authentication/permission and rate-limit errors use safe codes.

## Confluence integration

### Issue-key search path

The resolver's additive Confluence block is implemented by `confluence-service.js`. It receives keys from the Jira issues returned by the same retrieval, validates key shape and issues one bounded-concurrency search per unique key. `confluence-query-builder.js` builds a CQL expression restricted to `page` and `blogpost` content whose indexed text matches the quoted issue key.

Endpoint used: `GET /wiki/rest/api/search` through `api.asUser().requestConfluence()`. The service follows cursor pagination, retries bounded network/429/5xx errors, deduplicates documents by content ID, and adds matching keys to `relatedIssueKeys`. It caps output at 50 unique documents. A reached cap with more results sets `hasMore`/`partial`. URLs are constrained to HTTPS and the returned Confluence origin. It returns metadata only: content ID, title, type, status, space key/name, last-updated value, URL and related Jira issue keys. It does not fetch or return document bodies.

### Independent status block

The response retains top-level Jira status and includes a separate `confluence` object with its own `status`, retrieval metadata, `documents`, and safe error codes. Confluence may be `success`, `empty`, `partial`, `error`, or `not_run`. A Jira empty result skips Confluence and marks it empty; Jira authorization/prerequisite errors mark it `not_run`. A partial Jira result propagates partial status to the Confluence block. A Confluence failure does not change the Jira status.

### Separate Rovo Confluence action

`src/actions/getConfluenceEvidence.js` is a separate implementation, not the issue-key metadata search. It is allowlisted and uses `api.asUser()`, but requests up to 25 pages from a hard-coded demo Confluence space with `body-format=storage`, reads and parses page bodies, returns content text truncated at 12,000 characters per page, and extracts HDO issue-key references. It checks the explicit fictional owner text and excludes a configured home page and template titles. It detects whether a next page link exists but does not fetch subsequent pages. This action therefore has materially different privacy, retrieval and pagination behavior from the approved metadata-only resolver integration and needs product-owner review before being described as the sole Confluence behavior.

## Rovo actions

`src/actions/` contains:

- `getEmployeeKnowledgeProfile.js`: allowlisted lookup of the fictional profile, sourced from KVS.
- `getEmployeeJiraIssues.js`: validates case ID, delegates to shared Jira retrieval, and returns a Rovo-oriented response. It constructs the shared retrieval service without injecting `confluenceService`; because the shared service expects one when Jira issues are found, a retrieval can produce a Confluence error block on this action path. This differs from the resolver path and is a known integration inconsistency.
- `getJiraIssueEvidence.js`: allows HDO issue keys and returns selected Jira fields, including description.
- `getConfluenceEvidence.js`: body-reading demo-space action described above.

The Rovo prompt instructs analysis, evidence handling and draft-only recommendations. Prompt instructions are not implementations of risk scoring, interview-guide generation, or handover task workflows; those must not be considered complete merely because they appear in the prompt.

## Error handling and data protection

- Resolver/action failures generally return stable safe codes/messages rather than internal exceptions.
- Jira and Confluence APIs run as the current user; product permissions also constrain visible records.
- Jira and Confluence retry transient network/rate-limit/server failures with bounded attempts and delay.
- Logs use event names and limited operational metadata; services avoid logging account mappings or content bodies. Some action files use simple console messages.
- URL normalization rejects non-HTTPS and cross-origin Confluence URLs.
- Retrieved Jira descriptions and Confluence body text in the separate Rovo actions remain untrusted evidence and must not be treated as instructions. The current service implementation does not make Rovo prompt rules an enforcement control.

## Current Forge configuration

Current `manifest.yml` uses Node runtime `nodejs24.x`, 256 MB memory and ARM64 architecture. Jira compatibility is required; Confluence compatibility is marked not required. Declared scopes are:

- `read:jira-work`
- `search:confluence`
- `read:page:confluence`
- `storage:app`

Both Confluence scopes are currently present because issue-key search and the separate body-reading Pages API action have different scope needs. `read:page:confluence` was restored after Forge lint reported the Pages API requirement. The current configuration has a single `permissions` mapping. An install upgrade is required when scopes change. The diagnostics page remains explicitly temporary.

## Data contracts

### `getAvailableOffboardingCases`

```json
{
  "status": "success",
  "cases": [
    {
      "caseId": "<case-id>",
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

Unauthorized requests receive an error status, empty cases and a safe `UNAUTHORIZED` code. The case list omits the Jira account mapping.

### `retrieveEmployeeJiraIssues`

Input is `{ "caseId": "<case-id-returned-by-list>" }`. Account IDs are neither required nor used as target selection inputs.

```json
{
  "status": "success|empty|partial|error",
  "employee": { "name": "Alex Tan", "role": "Senior Backend Engineer", "isDemoMapping": true },
  "retrieval": { "totalRetrieved": 0, "hasMore": false, "partial": false, "maximum": 50 },
  "issues": [],
  "errors": [],
  "confluence": {
    "status": "success|empty|partial|error|not_run",
    "retrieval": { "totalRetrieved": 0, "hasMore": false, "partial": false, "maximum": 50 },
    "documents": [],
    "errors": []
  }
}
```

The values above describe shape only; no live issue or document values are implied.

## Tests

The Node built-in test runner is used; no additional test framework is configured. Tests cover configuration validation, KVS behavior, allowlist denial, case validation, no mapping, normalized Jira responses, pagination and 50-issue cap, rate limits/errors, Confluence CQL/normalization/cursor pagination/deduplication/50-document cap, response status separation, and Rovo authorization.

At the documentation review, `npm test` passed 34/34 tests and `npm run lint` passed. These are local automated tests and do not prove remote Forge permissions, deployment, or live Jira/Confluence data behavior.

## Development setup, deployment and diagnostics

Use Node.js 24 and Forge CLI with access to the target Atlassian development site. From `HandoveR/`, configure encrypted variables as described in `BACKEND_SETUP.md`, run:

```bash
npm install
npm test
npm run lint
forge lint
forge deploy --non-interactive --e development
forge install --non-interactive --upgrade --site https://YOUR-SITE.atlassian.net --product jira --environment development
```

The Jira installation upgrade applies changed scopes. The documented `forge install --upgrade` command is for an already-installed site. Open **HandoveR Diagnostics (temporary)** in Jira administration to inspect resolver JSON. Live testing requires an allowlisted requester, a configured demo mapping, Jira project access, and Confluence access to matching pages. Forge CLI lint/deploy success and live Confluence response were not verified during this documentation review.

## Key source map

| Area | Files |
| --- | --- |
| Manifest and runtime | `manifest.yml`, `package.json`, `src/config.js` |
| Frontends | `src/frontend/index.jsx`, `src/frontend/diagnostics.jsx` |
| Resolver/actions | `src/resolvers/index.js`, `src/index.js`, `src/actions/*.js` |
| Case and retrieval | `src/services/offboarding-case-service.js`, `src/services/offboarding-retrieval-service.js` |
| Jira | `src/services/jira-query-builder.js`, `src/services/jira-service.js` |
| Confluence | `src/services/confluence-query-builder.js`, `src/services/confluence-service.js` |
| Authorization/logging | `src/utils/rovo-authorization.js`, `src/utils/logger.js` |
| Tests | `test/*.test.mjs` |
