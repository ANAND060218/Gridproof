# gridproof Admin & Configuration Guide

## 1. Installation & Scopes
1. Install **gridproof** via the Forge sharing link (unified `app.compatibility`: Jira required, Confluence optional).
2. Approve all **10** requested scopes in Atlassian Administration.

## 2. Setup Wizard (`Apps → gridproof RFI Desk → Target Project & Sample`)
1. **Step 1 — Target Jira Project:** Select your RFI project.
2. **Step 1b — RFI Issue Type Names:** Comma-separated issue types treated as RFIs (e.g., `rfi, request for information`).
3. **Step 2 — Target Confluence Spec Space:** Select the Confluence space containing your specification pages.
4. **Step 3 — Official Reply Mode:** `auto` (JSM public comment on Service Desk projects, standard Jira comment elsewhere), `jsm_public`, or `jira_comment`.
5. **Step 3b — Response Window:** Business days for the contract SLA clock (default `5`).
6. **Step 3c — Forge LLM Drafting:** Defaults to `Disabled` (zero-cost deterministic cited drafting + Rovo AI). Enable only if Forge LLM billing is active on your developer account (capped at 50/day in Forge SQL).
7. **Step 3d — Native Jira Due Date & Priority Sync:** Opt-in toggle (defaults to `Disabled` so native Jira fields are never overwritten silently).
8. Under Automation & AI, list the exact Jira status names that indicate change order approval in priority order. The sample loader needs a matching transition from the initial status.
9. Click **Save Configuration → Step 4: Re-index Specs → Run Health Check**.

## 3. Enabling External MCP Tools
1. Go to **Atlassian Administration → Apps → Sites → your site → Connected apps → gridproof → Tools** and enable the **11** `gridproof` tools (`rovo:mcp`).
2. Connect Claude Desktop, Cursor, or VS Code Copilot using the MCP URL and OAuth instructions in [skill.md](../skill.md).
