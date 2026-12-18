# gridproof — 4:00 Demo Video Script

Target runtime: **4 minutes** (record at 125% browser zoom so numbers and badges are crisp).

## 0:00 – 0:20 | The RFI-7 Crisis (*in media res*)
- **Show**: Open `[RFI-7] Drawing S-204 slab thickness discrepancy` in Jira (`Site RFIs`).
- **Voiceover**: A crew is waiting on a concrete pour—Drawing S-204 says `200 mm`, Spec `03 30 00` says `225 mm`, and the location was omitted. gridproof runs 100% on Atlassian (`Runs on Atlassian`, zero external egress).
- **Highlight**: **Awaiting Clarification** and paused **Contract Clock** in the **Decision Summary** header.

## 0:20 – 1:05 | Clarify, Precedence & Discrepancy Chart
- **Click**: Enter `Level 3 Server Room, Grid B4` -> **Submit Clarification**.
- **Show**: Contract clock resumes; **Decision Summary** updates to `CO-04` (`250 mm`) governing.
- **Click**: **Evidence & Chart** tab:
  1. **Evidence Stack**: `CO-04` (**Governing**) vs `03 30 00 gridproof Sample Spec Book` (`v2`, **Superseded** with strikethrough and direct Confluence link).
  2. **Detected Value Discrepancy + `HorizontalBarChart`**: `200 mm` (RFI), `225 mm` (Spec v2), `250 mm` (`CO-04`, **Governing**).

## 1:05 – 2:00 | Live Hallucination Catch, Sign-Off, Decision Register & PDF
- **Click**: **Context & Routing** tab -> **Contributor Active Work (Teamwork Graph)** + **Suggested Reviewer** -> **Assign Reviewer**.
- **Click**: **Sign-Off & Draft** tab -> edit `250 mm` to `225 mm` (the superseded spec value) and click **Verify Edit Now** -> **red `Blocked` alert fires live** (`"225 mm" is superseded by governing "250 mm"`).
- **Click**: Revert to `250 mm` -> **Verify Edit Now** (`Verified`) -> **Approve & Publish Official Reply**.
- **Click**: **Log Ruling to Confluence** -> flash the green `APPROVED` panel & table in **`gridproof RFI Decision Register`** -> click **Download Audit Report (.pdf)** and show the PDF Discrepancy & Sign-Off sections.

## 2:00 – 2:20 | 2nd Scenario: `[RFI-17]` Firestop (`2 hr` / `UL 1479`, No Drawing Needed)
- **Show**: Open `[RFI-17] Firestop sealant at Level 2 Shaft B2`.
- **Voiceover**: gridproof isn't a single slab-thickness workflow—on fire-life-safety RFIs it verifies `2 hr` fire ratings and `UL 1479` / `ASTM E814` standard codes against Section `07 84 00`, without forcing a drawing sheet when none is needed.

## 2:20 – 2:40 | Confluence Spec Byline & Stale-Ruling Trigger
- **Show**: Open **gridproof Sample Spec Book** in Confluence -> **gridproof Spec Citations** byline -> click **Re-check Affected RFIs**.
- **Show**: Edit & publish a minor spec update -> `avi:confluence:updated:page` automatically posts the internal JSM **`gridproof Spec Update Alert`** comment on affected RFIs.

## 2:40 – 3:05 | Rovo Agent & External MCP (`verify-rfi-draft`)
- **Show**: Open **Ask Rovo -> gridproof RFI Desk** beside an RFI and run: *"Check RFI-7 for conflicting slab dimensions and verify if 'Use a 25 mm slab [CO-04].' is valid."*
- **Highlight**: Rovo chains `get-rfi-context` + `verify-rfi-draft` to explain the `200 / 225 / 250 mm` conflict and reject `25 mm` without ever publishing.

## 3:05 – 3:40 | Executive KPI Desk & Spec Hotspots
- **Click**: Open **Apps > gridproof RFI Desk** -> show the 4 KPI cards (**Open RFIs**, **Overdue / Due Soon**, **Stale Rulings Flagged**, **Verification Pass Rate**), **RFI Log** search/clock filters, and **Spec Hotspots** (4-chart analytics dashboard + **Create Design Task**).

## 3:40 – 4:00 | One-Click Setup & Honest Scope
- **Show**: Briefly flash **Target Project & Sample -> Load Sample Project / Run Health Check** (all green `OK`).
- **Voiceover**: Per-user permissions enforced on every read, zero external egress, and scanned/CAD drawings are flagged honestly rather than guessed.
