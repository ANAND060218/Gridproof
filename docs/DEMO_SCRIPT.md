# gridproof — 4:30 Demo Video Script

Target runtime: **4 minutes 30 seconds**.

## 0:00 – 0:25 | The RFI-7 Crisis (*in media res*)
- **Show**: Open `[RFI-7] Drawing S-204 slab thickness discrepancy` directly in Jira.
- **Voiceover**: A crew is waiting on a concrete pour—Drawing S-204 says `200 mm`, Spec `03 30 00` says `225 mm`, and the location was omitted. gridproof runs natively inside Jira and Confluence—zero external servers.
- **Highlight**: Show **Awaiting Clarification** and the paused **Contract Clock**.

## 0:25 – 1:15 | Clarify, Analyze, Evidence Stack & Chart
- **Click**: Enter `Level 3 Server Room, Grid B4` and click **Submit Clarification**.
- **Show**: Contract clock resumes; panel updates to **Awaiting Human Review** with `Cost Impact`, `Schedule Impact`, and the **Visual Precedence Strip** (`CO-04 (Governing) > Spec 03 30 00 (Superseded)`).
- **Click**: **Evidence & Chart** tab:
  1. **Evidence Stack**: `CO-04` (**Governing**) vs `03 30 00 gridproof Sample Spec Book` (`v2`, **Superseded** with strikethrough and direct Confluence link).
  2. **Detected Value Discrepancy + `HorizontalBarChart`**: Comparing `200 mm` (RFI), `225 mm` (Spec v2), and `250 mm` (`CO-04`, **Governing**).
  3. **Verification Scope**: Honest notice that Drawing S-204 (`200 mm`) was reported in text only.

## 1:15 – 2:15 | Hallucination Catch, Reviewer Sign-Off, Confluence Log & PDF Report
- **Click**: **Context & Routing** tab -> show **Related Work (Teamwork Graph Provenance)** and **Suggested Reviewer** (**Kevin Campbell** via Teamwork Graph workload & domain familiarity) -> click **Assign Reviewer**.
- **Click**: **Sign-Off & Draft** tab -> deliberately edit `250 mm` to `25 mm` (or `225 mm`) and click **Verify Edit Now** (and/or **Approve & Publish Official Reply**) -> **watch the red Hallucination Guard block it live**.
- **Click**: Revert to `250 mm`, click **Verify Edit Now** (green `Verified` pill), then click **Approve & Publish Official Reply**.
- **Click**: Click **Log Ruling to Confluence** (appends to `gridproof RFI Decision Register`) and click **Download Audit Report (.pdf)** to flash the formatted PDF deliverable.

## 2:15 – 2:55 | Confluence Spec Byline & Proactive Stale-Ruling Alert
- **Show**: Open the **gridproof Sample Spec Book** Confluence page and click **gridproof Spec Citations** byline.
- **Highlight**: Shows citing Jira RFIs (permission-filtered per user) and **Re-check Affected RFIs**.
- **Click/Show**: Edit & publish a minor spec change (or show an existing stale ruling alert) -> `avi:confluence:updated:page` automatically flags affected RFIs with an internal JSM alert comment.

## 2:55 – 3:40 | Global KPI Desk, Spec Hotspots & Design Tasks
- **Click**: Open **Apps > gridproof RFI Desk** (Global page).
- **Show**: Top-level KPI cards (**Open RFIs**, **Overdue / Due Soon**, **Stale Rulings Flagged**, **Verification Pass Rate**), RFI Log table, and **Spec Hotspots** tab -> **Create Design Task**.

## 3:40 – 4:15 | Rovo Chat & External MCP Client
- **Show**: Open **Ask Rovo -> gridproof RFI Desk** beside an RFI and use a conversation starter: *"Check RFI-7 for conflicting slab dimensions and stale Confluence rulings."*
- **Show**: Call `get-rfi-context` or `verify-rfi-draft` over `rovo:mcp` to demonstrate deterministic fact-checking from external MCP clients.

## 4:15 – 4:30 | Health Check & Honest Limitations
- **Show**: Briefly flash **Target Project & Sample -> Run Health Check** (all green `OK`) and Architecture diagram (`docs/ARCHITECTURE.md`).
- **Voiceover**: Every read runs as the signed-in user, every citation is pinned to a Confluence version, and deterministic verification runs with zero external APIs. Limitations: raster/CAD drawings are not OCR-parsed and are flagged honestly in Verification Scope.
