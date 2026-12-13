# gridproof — Devpost Write-up Notes (Measured Facts Only)

## Forge Modules Used
- `sql` (`mysql`): Stores `rfi_records`, `citations`, `clock_events`, `approved_clarifications`, `approved_rulings`, `seeded_resources`, `app_settings`, and `spec_chunks`.
- `jira:globalPage` (`jira-global-page`): 3-tab **RFI Log**, **Spec Hotspots**, and **Setup Wizard & Sample** management UI.
- `jira:issuePanel` (`jira-issue-panel`): Live RFI review desk with contract clock, clarification workflow, Evidence Stack, Discrepancy Table, Similar Approved Rulings, Reviewer Routing, and Human Approve & Publish flow.
- `rovo:agent` (`rfi-desk-agent`) + `rovo:skill` (`rfi-desk-skill`) + `rovo:mcp` (`rovo-mcp`): Read-only Rovo/MCP tools (`search-rfis`, `get-rfi-context`, `draft-rfi-answer`, `rfi-log-status`).
- `trigger` + `consumer` (`avi:jira:created:issue`, `avi:forge:installed:app`, `avi:forge:upgraded:app`): Async schema migrations and auto-analysis queue (`@forge/events`).
- `scheduledTrigger` (`due-soon-reminder-trigger`, `interval: day`): Daily check for open RFIs due within 1 business day (`dueSoonReminder.js`).

## Hard Engineering Implemented
1. **Version-pinned spec chunking (`specChunker.js`)**: Splits Confluence ADF/JSON pages by numbered specification headings and pins every citation to its exact Confluence `pageId` and `versionNumber`.
2. **Configurable authority precedence (`precedenceEngine.js`)**: Ranks Approved Change Orders > Addenda > Specification Sections > Drawing Notes, surfacing superseded sources and a human-readable precedence reason.
3. **Numeric & unit citation verification (`citationVerifier.js`) + Discrepancy Table (`discrepancyEngine.js`)**: Checks every measurement (supporting decimal commas and `mm`/`cm`/`m`/`in`/`ft`/`MPa`/`kPa`/`psi` conversions) and section reference against cited source text; unverified sentences are blocked from review.
4. **Business-day contract clock (`contractClock.js`)**: Calculates deadlines excluding weekends/holidays, pauses on `paused_for_clarification`, resumes on clarification, and closes on human approval.
5. **Server-side human approval gate (`jira-issue-panel.js`)**: Enforces `callerAccountId === assignedReviewerAccountId` on the backend before posting a public official reply and an internal citation audit comment.
6. **Permission-honest Teamwork Graph routing (`reviewerRouter.js`)**: Excludes bot/automation accounts, queries `atlassianUserAssignedJiraWorkItems` via `api.asUser()`, and falls back to Jira JQL workload with an explicit `"may be incomplete"` notice if Teamwork Graph returns no data.

## Measured Test & Verification Data
- **Jest Unit Tests**: 18 test suites, **60 tests passed** (`npm test -- --coverage`).
- **Code Coverage**: **70.67%** statements (**71.16%** lines) overall; pure engines: `configService.js` 100%, `discrepancyEngine.js` 95.00%, `evidencePresenter.js` 93.75%, `citationVerifier.js` 90.24%, `specChunker.js` 87.80%, `dueSoonReminder.js` 86.66%, `contractClock.js` 86.07%, `llmDrafter.js` 84.00%.
- **Forge Lint**: `0 errors, 0 warnings`.
- **LLM / Tokens**: Deterministic extractive drafting (`extractive-fallback`) is active by default (`0` LLM tokens used) with `llmDrafter.js` ready for an optional LLM client (per-day cap + `evidenceHash` caching).

## Honest Limitations / What Was Cut
- **No `rovo:agentConnector` / Forge Containers**: Built on standard Forge functions and `@forge/events` async queues with UI polling instead of external A2A containers.
- **No live LLM billing enabled**: Drafting uses deterministic extractive citations from verified sources by default so judge installations incur zero external LLM costs.
- **Second-account fresh-site install & Distribution sharing link**: Must be executed by the project owner in Developer Console and on a second Atlassian account.
