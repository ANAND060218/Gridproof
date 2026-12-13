# gridproof — Judge Setup & Verification Instructions

## 1. Prerequisites
- Use a Jira + Confluence + Rovo-enabled site (e.g., created with `forge site provision`, which includes Jira, JSM, Confluence, and Rovo).

## 2. Install & Approve Scopes
1. Open the gridproof installation link for **Jira**, then install the same link for **Confluence**.
2. An organization admin must approve the requested scopes:
   - `read:graph:issue:jira` — Read Jira work item nodes in Teamwork Graph for reviewer workload scoring.
   - `read:graph:user:atlassian` — Query Atlassian user context in Teamwork Graph.
   - `read:jira-user` (`allowImpersonation: true`) — Search assignable human reviewers in Jira projects.
   - `read:jira-work` (`allowImpersonation: true`) — Read Jira RFI issues, comments, projects, issue types, transitions, and `plumbline-analysis` entity properties.
   - `write:jira-work` (`allowImpersonation: true`) — Write `plumbline-analysis` entity properties, assign reviewers, post official/audit comments, and transition sample issues.
   - `read:page:confluence` (`allowImpersonation: true`) — Read Confluence specification pages and pin citations to exact page versions.
   - `read:space:confluence` — List accessible Confluence spaces for target setup and spec indexing.
   - `write:page:confluence` — Create/update sample Confluence specification pages during **Load Sample Project**.
   - `delete:page:confluence` — Delete sample Confluence specification pages during **Remove Sample**.

## 3. Load Sample Project & Run the Hero Flow
1. In Jira, open **Apps** > **gridproof** (**Global page**).
2. Open the **Target Project & Sample** tab and click **Load Sample Project**.
   - This creates a fictional v2 Confluence specification page, 15 answered historical RFIs across 3 disciplines, approved change order `CO-04`, an overdue `awaiting_review` sample RFI, and open test RFI `[RFI-7]`.
3. Open `[RFI-7]` in Jira and expand **gridproof RFI Desk** in the issue panel.
4. Enter a clarification (e.g., `Level 3 Server Room, Grid B4`) and click **Submit Clarification**.
   - The contract clock resumes and background analysis retrieves Spec `03 30 00` + `CO-04`, checks precedence, verifies numeric citations, and displays the **Evidence Stack**, **Detected Value Discrepancy** table (`200 mm` vs `225 mm` vs `250 mm`), and **Suggested Reviewer**.
5. Click **Assign Reviewer**, review/edit the draft, and click **Approve & Publish Official Reply**.
   - Note: Server-side checks enforce that only the assigned reviewer can approve and publish.
   - gridproof posts the public official reply, adds an internal audit comment with citations, closes the contract clock, and saves the ruling as precedent.
6. Return to **Apps** > **gridproof** (**Global page**) to inspect the updated **RFI Log** and **Spec Hotspots**.

## 4. Optional: Rovo Chat & External MCP
1. In **Rovo Chat**, select **RFI Desk** and ask: `"What is the status and governing source for <RFI-7 key>?"`
2. For external MCP clients (Claude Desktop, Cursor, VS Code Copilot):
   - Go to **Atlassian Administration** > **Apps** > **Sites** > your site > **Connected apps** > **gridproof** > **Tools** and enable the gridproof tools (`search-rfis`, `get-rfi-context`, `draft-rfi-answer`, `rfi-log-status`).
   - Add `https://mcp.atlassian.com/forge/d2247687-40a4-4e48-aed6-b73d2453d374` to your MCP client and complete OAuth consent.

## 5. Clean Up
- In **Apps** > **gridproof** > **Target Project & Sample**, click **Remove Sample** to delete all Jira issues and Confluence pages created by the seeder.

## 6. Second-Account Fresh-Site Verification Checklist (Owner)
1. In Atlassian Developer Console > **Distribution** > **Sharing**, generate the public installation link (do not restrict to organization).
2. Sign into a **second Atlassian account** (non-contributor) and provision a fresh site (`forge site provision`).
3. Install gridproof on Jira and Confluence using the sharing link and approve all 9 scopes.
4. Run **Load Sample Project** -> clarify `[RFI-7]` -> verify **Evidence Stack**, **Discrepancy Table**, **Suggested Reviewer**, **Assign Reviewer**, and **Approve & Publish Official Reply**.
5. Test non-reviewer approval rejection (confirm error when another user clicks **Approve & Publish Official Reply**).
6. Verify **RFI Log**, **Export Audit CSV**, **Spec Hotspots > Create Design Task**, **Rovo Chat**, and external **MCP** tool call.
7. Click **Remove Sample** and confirm all seeded Jira issues and Confluence pages are deleted.
