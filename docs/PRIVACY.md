# gridproof — Privacy Policy & Data Handling

## What Data Is Stored
- **Forge SQL (`mysql`)**: RFI analysis state (`rfi_records`), verified citation references (`citations`), contract clock events (`clock_events`), human-approved rulings (`approved_clarifications`, `approved_rulings`), site configuration (`app_settings`), indexed Confluence specification headings (`spec_chunks`), and sample seeder IDs (`seeded_resources`).
- **Jira Issue Entity Property (`gridproof-analysis`)**: Mirrors RFI analysis summaries so the Jira Issue Panel and Rovo/MCP tools can read status quickly.

## What Leaves Atlassian
- **Nothing leaves Atlassian.** gridproof runs entirely on Atlassian Forge (`Runs on Atlassian` eligible) with no external servers, databases, or third-party AI APIs. Deterministic extractive drafting is enabled by default.

## Permission Enforcement
- Jira and Confluence reads run as the signed-in user (`api.asUser()`). If a user cannot access a Confluence specification page or Jira issue, gridproof reports `"restricted source"` or `"may be incomplete"` without leaking restricted text.
- Only Jira administrators can change settings, re-index specs, or load/remove sample data.
- Only the assigned reviewer (and configured `reviewerGroup`, if set) can approve and publish an official reply.

## Scopes Requested & Why
- `read:graph:issue:jira`, `read:graph:user:atlassian`: Query Teamwork Graph for reviewer open-work counts (`asUser`).
- `read:jira-user`: Search assignable human reviewers in a Jira project.
- `read:jira-work`, `write:jira-work`: Read RFIs/change orders, write `gridproof-analysis` property, assign reviewers, post official/audit comments, and create Spec Gap tasks.
- `read:page:confluence`, `read:space:confluence`: Read and index Confluence specification pages pinned to exact page versions.
- `read:confluence-content.summary`: Detect Confluence specification page updates (`avi:confluence:updated:page`) to flag stale rulings.
- `write:page:confluence`: Used by **Log Ruling to Confluence** (`gridproof RFI Decision Register`) and **Load Sample Project** (seeds sample specification pages).
- `delete:page:confluence`: Used **only** by **Remove Sample** to delete seeded sample pages.
