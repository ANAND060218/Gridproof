# Hold Point — Administrator Guide

## 1. Installation & Scopes
1. Install Hold Point on both **Jira** and **Confluence**.
2. Approve the 9 requested scopes in Atlassian Administration.

## 2. Setup Wizard (`Apps > Hold Point RFI Desk > Setup Wizard & Sample`)
Only Jira administrators can save settings, index specs, or load/remove sample data.
1. **Target Jira Project & RFI Issue Types**: Select the Jira project and comma-separated issue type names treated as RFIs (e.g., `rfi, request for information`).
2. **Target Confluence Spec Space**: Select the Confluence space containing your project specification pages.
3. **Reply Mode & SLA**: Choose `auto` (JSM public comment or Jira comment), `jsm_public`, or `jira_comment`, and set the default contract response window in business days.
4. **Re-index Specs**: Click **Step 4: Re-index Specs** to chunk and index specification headings into Forge SQL.
5. **Run Health Check**: Verify all 5 checks (**Jira Project Access**, **Confluence Spec Space**, **Indexed Spec Chunks**, **Teamwork Graph API**, **Reply Mode**) report `OK`.

## 3. Rovo & External MCP Setup
- Enable tools under **Atlassian Administration > Apps > Sites > your site > Connected apps > Hold Point > Tools**.
- MCP endpoint: `https://mcp.atlassian.com/forge/d2247687-40a4-4e48-aed6-b73d2453d374`.
