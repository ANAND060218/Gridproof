# Hold Point

Hold Point is a Jira/Confluence Forge app for construction RFI workflows: every sentence of a draft answer is verified against a cited spec version, a named engineer approves, and the contract clock keeps time.

## Current development status

Version 6.5.0 has been deployed to the `development` environment. Forge reports the
existing Jira and Confluence installations on `one-atlas-cnyu.atlassian.net` as
up-to-date. Local verification passed: 20 Jest suites / 72 tests, `forge lint`, and
`forge build`.

The live MCP check could not read CLSD-17: Jira returned the same not-found-or-no-
permission result in the browser, and the MCP integration reported that the connected
user cannot access the issue. This is an access limitation, not evidence that the RFI
analysis flow works or fails. Keep the existing per-user Jira permission checks; verify
the connected account has access to the project and any issue security level before
repeating the end-to-end check.

## Phase 1 sample

The Jira global page provides **Load Sample Project** and **Remove Sample** actions.
The loader uses the current user's first accessible service-desk Jira project (or first
accessible project) and first accessible Confluence space. It creates a fictional
specification page, answered sample RFIs, an approved change order, and an open RFI
with intentionally missing location details. It records the created issue keys and page
ID so removal only targets resources created by Plumbline.

The app's first use of Forge SQL requires the SQL module to be enabled and its schema
migrations to complete. Adding SQL and the Jira/Confluence scopes requires an app
major-version upgrade and installation consent.

## RFI review workflow

The issue panel can queue analysis for an RFI, hold it when location or drawing details
are missing, and accept a clarification before retrying evidence retrieval. For complete
RFIs, Plumbline reads an accessible Confluence specification page, pins the citation to
the page version, and only considers a completed/approved Jira change order when its
stated Grid matches the RFI location. Numeric and section references are verified before
a draft is shown for human review. Only the assigned reviewer can approve and publish an
official response; interrupted publishing can be resumed without duplicating comments.

Confluence page retrieval requires `read:page:confluence`. Review and approve the scope
upgrade during installation; the issue panel and Rovo tools use the current user's
permissions and do not bypass Jira or Confluence access controls.

## Local checks

```powershell
npm test
forge lint
forge build
```
