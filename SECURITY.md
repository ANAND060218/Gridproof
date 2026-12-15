# Security & Permissions Model

## Runs on Atlassian (Zero External Egress)
`gridproof` declares no `permissions.external` egress in `manifest.yml` and runs entirely on Atlassian Forge (`nodejs24.x`, `arm64`, UI Kit `render: native`, Forge SQL, `@forge/events`).

## Read-Time Confluence Access Enforcement
- Background spec indexing (`rfiAnalysisConsumer.js`) stores parsed excerpts in Forge SQL (`spec_chunks`, `citations`, `rfi_records`).
- Every read path (`src/resolvers/jira-issue-panel.js` and `src/rovo-rfi.js`) re-checks the **current user's** Confluence page access via `api.asUser().requestConfluence(...)` (`src/services/confluenceAccess.js`) before returning excerpts.
- If the viewer lacks access (`401`/`403`/`404`), excerpts and drafts are redacted to **`Restricted source`**.

## Human-Only Approval Gate
- Official replies can **only** be published from the Jira issue panel by the assigned human reviewer (`accountId` checked server-side in `src/resolvers/jira-issue-panel.js` with an atomic `claimRfiApproval` lock).
- Neither Rovo (`rovo:agent`) nor external MCP (`rovo:mcp`) has a publish/approve action; `analyze-rfi` only queues background analysis as the signed-in user.

## Scope Justification
- `write:page:confluence` and `delete:page:confluence` (with `allowImpersonation: true`) are used **solely** by the admin-only **Load Sample Project / Remove Sample** demo seeder.
