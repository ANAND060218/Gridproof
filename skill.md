# gridproof Rovo & MCP Skill

gridproof exposes four read-only, permission-filtered tools through **Rovo** (`rovo:agent`) and **Atlassian MCP** (`rovo:mcp`):

| Tool Key | Purpose | Inputs |
|---|---|---|
| `search-rfis` | Search stored RFI analyses visible to the signed-in user | `status` (optional), `discipline` (optional) |
| `get-rfi-context` | Get Jira details, analysis, verified citations, and contract clock events | `issueKey` (required, e.g. `CLSD-17`) |
| `draft-rfi-answer` | Return an existing verified draft ready for human review (never generates or publishes) | `issueKey` (required) |
| `check-ruling-freshness` | Check whether similar approved rulings cite an older spec version | `issueKey` (required) |
| `analyze-rfi` | Queue background evidence retrieval and reviewer routing (never approves or publishes) | `issueKey` (required), `force` (optional) |

## Rules
- Answer only from returned tool data and cite Jira RFI keys.
- If a tool reports missing information, `not_analyzed`, or `inaccessibleCount > 0`, state clearly that the record may be incomplete.
- Never claim to have published or sent an official reply; only the assigned human reviewer can approve and publish from the Jira issue panel.

## Example Prompts
- "What is the status and governing source for CLSD-17?"
- "Which RFIs are currently awaiting clarification or overdue?"
- "Show the verified draft and citations for CLSD-17 without publishing anything."

## Admin Enablement (External MCP Clients)
1. Open **Atlassian Administration** > **Apps** > **Sites** > your site > **Connected apps** > **gridproof** > **Tools**.
2. Enable external MCP tool access for the gridproof tools.
3. Add the MCP server URL in your client (Claude Desktop, Cursor, or VS Code Copilot):
   `https://mcp.atlassian.com/forge/d2247687-40a4-4e48-aed6-b73d2453d374`
4. Complete the Atlassian OAuth consent prompt when connecting.
