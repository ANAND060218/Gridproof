# gridproof Rovo & MCP Skill

gridproof exposes **11** permission-filtered tools through **Rovo** (`rovo:agent`) and **Atlassian MCP** (`rovo:mcp`):

| Tool Key | Purpose | Inputs |
|---|---|---|
| `search-rfis` | Search stored RFI analyses visible to the signed-in user | `status` (optional), `discipline` (optional) |
| `get-rfi-context` | Get Jira details, analysis, verified citations, and contract clock events | `issueKey` (required, e.g. `RFI-7`) |
| `draft-rfi-answer` | Get an existing verified RFI draft if ready (never generates or publishes) | `issueKey` (required, e.g. `RFI-7`) |
| `rfi-log-status` | Summarize open, awaiting, and overdue RFI counts | — |
| `rfi-stats` | Group visible RFIs by `discipline`, `status`, or `project` | `groupBy` (optional) |
| `get-spec-hotspots` | List spec sections generating the most RFIs | — |
| `check-ruling-freshness` | Check whether similar approved rulings cite an older spec version | `issueKey` (required, e.g. `RFI-7`) |
| `get-related-work` | Retrieve contributor active work via Teamwork Graph (`atlassianUserAssignedJiraWorkItems`) plus linked Jira issues and remote Confluence links via Jira REST | `issueKey` (required, e.g. `RFI-7`) |
| `get-rfi-evidence` | Return ranked evidence rows, Confluence URLs, pinned versions, and completeness metadata | `issueKey` (required, e.g. `RFI-7`) |
| `analyze-rfi` | Queue background evidence retrieval and reviewer routing (never approves or publishes) | `issueKey` (required), `force` (optional) |
| `verify-rfi-draft` | Fact-check candidate reply text against verified citations and governing precedence rules (never publishes) | `issueKey` (required), `candidateText` (required) |

## Rules
- Answer only from returned tool data and cite Jira RFI keys.
- If a tool reports missing information, `not_analyzed`, `may_be_incomplete`, or `inaccessibleCount > 0`, state clearly that the record may be incomplete.
- Never claim to have published or sent an official reply; only the assigned human reviewer can approve and publish from the Jira issue panel.

## Example Prompts
1. "Check `get-rfi-context` and `get-rfi-evidence` for RFI-7. Which source governs and what is the contract clock status?"
2. "Which RFIs are currently awaiting clarification or overdue according to `rfi-log-status`?"
3. "Queue `analyze-rfi` on RFI-7, then inspect `get-related-work` for connected issues and pages without publishing anything."

## External MCP Setup (Claude Desktop / Cursor)
1. Open **Atlassian Administration** → **Apps** → **Sites** → your site → **Connected apps** → **gridproof** → **Tools** and enable the tools.
2. Add the remote MCP server URL to your client config (`mcpServers` / `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "gridproof": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://mcp.atlassian.com/forge/d2247687-40a4-4e48-aed6-b73d2453d374"
      ]
    }
  }
}
```

3. Complete the Atlassian OAuth consent prompt when connecting.
