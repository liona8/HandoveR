# Backend Jira retrieval setup

The backend creates the Alex Tan demo case in Forge KVS the first time an
authorized user lists available cases. The Jira account mapping is stored in
the KVS Secret Store and is refreshed from encrypted Forge environment
configuration when retrieval is requested. The frontend receives neither the
mapped Jira account ID nor requester account IDs.

## Configure the development environment

Run these commands from the `HandoveR/` Forge app directory. Forge prompts for
the values; enter the teammate's Jira account ID and a comma-separated list of
authorized requester account IDs. Keep both settings encrypted.

```bash
forge variables set --encrypt DEMO_JIRA_ACCOUNT_ID
forge variables set --encrypt AUTHORIZED_REQUESTER_ACCOUNT_IDS
```

If the requester allowlist is empty, malformed, or does not contain the current
user's Forge resolver account ID, both case listing and retrieval are denied.
No Jira account mapping is used until `DEMO_JIRA_ACCOUNT_ID` is a valid value.

The retrieval lookback defaults to 365 days. To configure another value from 1
to 3650 days, set the optional runtime variable:

```bash
forge variables set JIRA_LOOKBACK_DAYS 365
```

The backend queries Jira project `HDO`, caps Jira retrieval at 50 issues, and
caps Confluence retrieval at 50 unique documents. Confluence content search
uses the `search:confluence` scope; document bodies are not fetched. Deploy the
development environment after changing runtime variables or scopes so the new
values are available to the Forge function:

```bash
forge deploy --non-interactive --e development
```

After adding the Confluence scope, upgrade the existing Jira installation so
the new permission is granted:

```bash
forge install --non-interactive --upgrade --site https://YOUR-SITE.atlassian.net --product jira --environment development
```

No Jira account IDs or sample issue keys are stored in source code. Jira
requests run in the invoking user's context, so Jira's own Browse Projects and
issue security permissions still apply.

## Resolver responses

`getAvailableOffboardingCases` returns `status`, `cases`, and `errors`. Each
case contains a `caseId` and employee profile (`name`, `role`, `department`,
`lastWorkingDay`, and `isDemoMapping`). Jira account IDs are omitted.

`retrieveEmployeeJiraIssues` accepts `{ caseId }` only. It returns `status`
(`success`, `empty`, `partial`, or `error`), retrieval metadata, normalized
issues (`key`, `summary`, `issueType`, `status`, `priority`, assignee display
name, `updated`, and `url`), and safe error codes. It ignores any additional
frontend-supplied fields, including account IDs. The response also contains a
separate `confluence` block with `status` (`success`, `empty`, `partial`,
`error`, or `not_run`), retrieval metadata, document metadata, related Jira
issue keys, and safe Confluence error codes. Jira and Confluence statuses are
independent.

Confluence documents are searched by the retrieved Jira issue keys in page and
blog-post text. Results contain content ID, title, type, status, space key and
name, last-updated date, URL, and the Jira issue keys that matched. Bodies,
excerpts, and account IDs are not returned.


## Temporary Jira admin diagnostics page

The temporary `jira:adminPage` module (`handover-temporary-admin-diagnostics`) is available from Jira administration as **HandoveR Diagnostics (temporary)**. It calls `getAvailableOffboardingCases` and `retrieveEmployeeJiraIssues` through Forge Bridge `invoke`, displays each complete JSON response, and offers retrieval buttons only for case IDs returned by the list resolver. The issue-retrieval response includes the Confluence result block. The page does not accept Jira account IDs or expose a REST endpoint. Calls continue to use the resolver's requester allowlist and the current user's Jira and Confluence permissions.

### Remove after testing

After diagnostics are complete, remove the temporary `jira:adminPage` entry from `modules` and the `diagnostics` resource entry from `resources` in `manifest.yml`, then delete `src/frontend/diagnostics.jsx` and this temporary diagnostics section. Keep the shared resolver function and both resolver definitions; the existing issue panel still uses them. Run `forge lint` and the project's tests, then deploy the updated manifest with `forge deploy --non-interactive --e development`.
