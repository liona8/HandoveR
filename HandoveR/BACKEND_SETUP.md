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

The backend always queries project `HDO` and caps results at 50. Deploy the
development environment after changing runtime variables so the new values are
available to the Forge function:

```bash
forge deploy --non-interactive --e development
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
frontend-supplied fields, including account IDs.


## Temporary Jira admin diagnostics page

The temporary `jira:adminPage` module (`handover-temporary-admin-diagnostics`) is available from Jira administration as **HandoveR Diagnostics (temporary)**. It calls `getAvailableOffboardingCases` and `retrieveEmployeeJiraIssues` through Forge Bridge `invoke`, displays each complete JSON response, and offers retrieval buttons only for case IDs returned by the list resolver. It does not accept Jira account IDs or expose a REST endpoint. Both calls continue to use the resolver's existing requester allowlist and Jira permission checks.

### Remove after testing

After diagnostics are complete, remove the temporary `jira:adminPage` entry from `modules` and the `diagnostics` resource entry from `resources` in `manifest.yml`, then delete `src/frontend/diagnostics.jsx` and this temporary diagnostics section. Keep the shared resolver function and both resolver definitions; the existing issue panel still uses them. Run `forge lint` and the project's tests, then deploy the updated manifest with `forge deploy --non-interactive --e development`.
