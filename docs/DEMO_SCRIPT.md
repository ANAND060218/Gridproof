# Hold Point — 4:30 Demo Video Script

Target runtime: **4 minutes 30 seconds**.

## 0:00 – 0:25 | Problem & Setup
- **Show**: Open Jira **Apps > Plumbline (Global page) > Target Project & Sample**.
- **Voiceover**: Construction RFIs stall field crews when drawings, specs, and approved change orders disagree. Plumbline runs natively inside Jira and Confluence—no external servers or third-party AI keys.
- **Click**: Show **Sample loaded** (15 historical RFIs, v2 Confluence spec book, approved `CO-04`, overdue `awaiting_review` RFI, and open `[RFI-7]`).

## 0:25 – 0:45 | Raise / Open the RFI
- **Show**: Open `[RFI-7] Drawing S-204 slab thickness discrepancy` in Jira (or submit via JSM portal).
- **Point out**: The question reports a `200 mm` slab on Drawing S-204 vs `225 mm` in Spec `03 30 00`, with location intentionally omitted.
- **Click**: Expand **Plumbline RFI Desk** in the issue panel; show **Awaiting Clarification** and the paused **Contract Clock**.

## 0:45 – 1:45 | Clarify, Analyze, Evidence Stack & Discrepancy
- **Click**: Enter `Level 3 Server Room, Grid B4` in the clarification field and click **Submit Clarification**.
- **Show**: Contract clock resumes; status polls to **Awaiting Human Review** (`structural`, `urgency: medium`, `Cost Impact`, `Schedule Impact`).
- **Highlight**:
  1. **Evidence Stack**: `CLSD-45` (`CO-04`, **Governing**) vs `03 30 00 Plumbline Sample Spec Book` (`v2`, **Superseded** with strikethrough and direct Confluence version link).
  2. **Detected Value Discrepancy**: Side-by-side table comparing `200 mm` (RFI), `225 mm` (Spec v2), and `250 mm` (`CO-04`, **Governing**).
  3. **Verification Scope**: Honest notice that Drawing S-204 (`200 mm`) was reported in text only and not independently verified against a drawing file.

## 1:45 – 2:30 | Reviewer Suggestion, Approval & Public Reply
- **Show**: **Suggested Reviewer** shows **Kevin Campbell** via **Teamwork Graph** (`Handled 2 similar structural RFI(s) in CLSD. Workload (Teamwork Graph): 0 open item(s)`), with bot accounts filtered out.
- **Click**: **Assign Reviewer**, review/edit the cited draft, and click **Approve & Publish Official Reply**.
- **Show**: Status transitions to **Official Reply Published**, Contract Clock updates to **closed**, and reload Jira **Comments** to show the public official reply + internal citation audit comment.

## 2:30 – 3:15 | Global RFI Log, Spec Hotspots & Audit Export
- **Click**: Open **Apps > Plumbline (Global page) > RFI Log**.
- **Show**: `[RFI-7]` now shows **Replied / Closed**, alongside the overdue **8d Overdue** RFI. Click **Export Audit CSV** to show the copyable audit trail.
- **Click**: **Spec Hotspots** tab -> show **Create Design Task** button for sections generating recurring RFIs.

## 3:15 – 4:05 | Rovo Chat & External MCP Client
- **Show**: Open **Rovo Chat**, select **RFI Desk**, and ask: *"What is the status and governing source for `<RFI-7 key>`?"* Show Rovo citing the exact key and governing source without claiming to have sent an answer.
- **Show**: In an external MCP client (Claude Desktop / VS Code Copilot), call `get-rfi-context` for `<RFI-7 key>` and show the same verified citations and closed clock returned over `rovo:mcp`.

## 4:05 – 4:30 | Architecture & Honest Limitations
- **Show**: Architecture slide (`docs/ARCHITECTURE.md`).
- **Voiceover**: Every read runs as the signed-in user, every citation is pinned to a Confluence page version, and deterministic extractive drafting runs with zero external APIs. Limitations: drawing PDFs are not OCR-parsed (flagged honestly in Verification Scope), and live Forge LLM drafting is disabled by default in favor of deterministic citations.
