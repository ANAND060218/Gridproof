# gridproof

![gridproof Banner](docs/screenshots/gridproof-banner.png)

[![CI](https://github.com/ANAND060218/Gridproof/actions/workflows/ci.yml/badge.svg)](https://github.com/ANAND060218/Gridproof/actions/workflows/ci.yml)
![Runs on Atlassian](https://img.shields.io/badge/Forge-Runs%20on%20Atlassian-0052CC)
![Tests](https://img.shields.io/badge/Jest-32%20suites%20%7C%20142%20tests-2ea44f)
![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)

**Category:** Apps for Specialized Industries (Construction / AEC)  
**Bonus Prizes Targeted:** Best App with Atlassian MCP *(Primary)* & Best Agents (Rovo) *(also integrates Teamwork Graph for cross-project contributor context)*

**Every measurement, fire rating, standard code, and spec section reference in a construction RFI draft is verified against a pinned Confluence specification version or approved change order, the contract clock keeps business-day time, and a named engineer signs off before any official reply is published.**

## Why Forge (Main Technology Requirement)
`gridproof` runs **100% on Atlassian** (`Runs on Atlassian`, `nodejs24.x` on `arm64`, zero `permissions.external` egress). Jira Service Management / Jira Cloud (`jira:issuePanel`, `jira:globalPage`) handles RFI intake, human sign-off, and governance; Confluence (`confluence:contentBylineItem` and `avi:confluence:updated:page`) provides version-pinned specification sections and live stale-ruling detection; **Forge SQL** persists spec chunks, citations, contract clocks, and approved rulings; **`@forge/events`** runs asynchronous analysis and verification as the invoking user (`allowImpersonation`); **Teamwork Graph** surfaces cross-project contributor active work and reviewer workload; and **Rovo Agent + Skill + MCP** expose 11 permission-filtered tools inside Atlassian and to external MCP clients.

---

## Problem
On construction projects, Requests for Information (RFIs) stall concrete pours, MEP rough-ins, and firestopping inspections when answers are scattered across Confluence specs, approved change orders, addenda, and drawings. Standard AI tools can generate a plausible paragraph—but engineers cannot stamp a guess if a change order was missed or a dimension (`25 mm` vs `225 mm`) was hallucinated.

## How It Works

```mermaid
flowchart LR
  J["Jira Issue Panel<br/>(jira:issuePanel)"] -->|Analyze / Clarify| Q["@forge/events Queue<br/>(rfiAnalysisConsumer)"]
  C["Confluence Spec Byline<br/>(confluence:contentBylineItem)"] -->|Citing RFIs & Stale Rulings| SQL["Forge SQL<br/>(spec_chunks, citations, rulings)"]
  Q --> E["Pure-JS Engines<br/>(Chunker, Precedence, Verifier, Discrepancy, Clock, PDF/DOCX)"]
  E --> SQL
  Q -->|Workload & Related Work| TWG["Teamwork Graph API<br/>(with JQL fallback)"]
  R["Rovo Agent & MCP<br/>(rovo:agent, rovo:skill, rovo:mcp)"] -->|11 Permission-Filtered Tools| SQL
  J -->|Verify-on-Publish + Assigned Engineer| PUB["Public Reply + Audit Comment"]
```

---

## Key Capabilities & Code Map

| Capability | Implementation |
|---|---|
| **Missing-Info Gate & Auto-Clarification** | Pauses SLA clock when grid/location or drawing sheet is missing, posts an automatic clarification request comment, and re-queues analysis when the reporter replies (`avi:jira:commented:issue`); optional opt-in Jira `duedate` & `Priority` sync (`src/services/rfiAnalysisEngine.js`, `src/services/rfiAnalysisConsumer.js`, `src/services/rfiAnalysisQueue.js`, `src/services/contractClock.js`) |
| **Verify-on-Analyze & Verify-on-Publish** | Whole-token numeric/unit verification (`25 mm` rejected against `225 mm`) runs at draft creation **and again on edited replies before publishing**, requiring an audited override reason if unverified (`src/services/citationVerifier.js`, `src/resolvers/jira-issue-panel.js`) |
| **Grid-Strict Change Order Precedence** | Ranks *Approved Change Order > Addendum > Specification Section > Drawing Note* using status-based CO approval and strict grid matching (`Level 3 Grid B4` never matches `Level 3 Grid C2`) (`src/services/precedenceEngine.js`, `src/services/rfiEvidence.js`) |
| **Attribute-Aware Discrepancies** | Compares measurements only within matching engineering attributes (`slab thickness` never mixes with `lap splice`), normalizes units (`25.4 mm == 1 inch`), and renders a native `HorizontalBarChart` (`src/services/discrepancyEngine.js`) |
| **Vector PDF & DOCX Spec Parsing** | Pure-Node.js `zlib` text/measurement extraction for attached vector `.pdf` and `.docx` specs; encrypted or scanned/raster PDFs are flagged explicitly (`src/services/pdfExtractor.js`, `src/services/docxExtractor.js`) |
| **Zero-Leak Issue Properties & Read-Time Redaction** | Issue properties mirror metadata only (no Confluence excerpts, staying well below 32 KB); every panel/Rovo/MCP read re-checks `api.asUser().requestConfluence` (`src/services/rfiProperty.js`, `src/services/confluenceAccess.js`) |
| **Confluence-Native Spec Byline** | Displays citing Jira RFIs and stale-ruling alerts directly on Confluence spec pages (`src/frontend/main-ui-kit/confluence-byline.jsx`) |
| **Teamwork Graph Provenance & Expertise Routing** | Queries cross-project contributor active work and open reviewer workload via Teamwork Graph (`atlassianUserAssignedJiraWorkItems`, with transparent JQL fallback), checks cited Confluence spec page editors, and renders a multi-hop **Provenance & Decision Chain** alongside Jira REST linked issues and remote Confluence links (`reviewerRouter.js`, `teamworkGraphContext.js`) |

---

## Bonus Prize Alignment

| Bonus Category | Manifest Module(s) | File Path(s) | How to Verify |
|---|---|---|---|
| **Best Agents** | `rovo:agent`, `rovo:skill`, 11 `action` modules | `manifest.yml`, `src/rovo-rfi.js`, `skills/rfi-desk/SKILL.md` | Open **Ask Rovo → gridproof RFI Desk** and ask for RFI status, evidence, `verify-rfi-draft`, or safe `analyze-rfi` queueing |
| **Best App with Atlassian MCP** | `rovo:mcp` (11 tools) | `manifest.yml`, `src/rovo-rfi.js`, `skill.md` | Enable tools in Atlassian Admin → Connected apps → gridproof → Tools; connect Claude Desktop/Cursor (see `skill.md`) |
| **Best Teamwork Graph Integration** | `read:graph:issue:jira`, `read:graph:user:atlassian` | `src/services/reviewerRouter.js`, `src/services/teamworkGraphContext.js` | View **Suggested Reviewer** workload and **Contributor Active Work (Teamwork Graph)** on an RFI or call `get-related-work` |

---

## Screenshots

| Construction RFI Control Tower (`RFI Log` + KPIs) | 4-Chart Analytics (`Spec Hotspots`) |
|---|---|
| ![Control Tower](docs/screenshots/control-tower.png) | ![Spec Hotspots Charts](docs/screenshots/spec-hotspots-charts.png) |

| Issue Panel: Teamwork Graph Provenance | Issue Panel: Sign-Off, Decision Register & PDF |
|---|---|
| ![Teamwork Graph](docs/screenshots/issue-panel-twg.png) | ![Sign-Off and PDF](docs/screenshots/issue-panel-signoff.png) |

| Settings Cards + Rovo Agent (`gridproof RFI Desk`) | Confluence `gridproof RFI Decision Register` |
|---|---|
| ![Rovo and Settings](docs/screenshots/rovo-and-settings.png) | ![Confluence Decision Register](docs/screenshots/confluence-decision-register.png) |

---

## Judge Quickstart (5 Steps)
1. **Install** `gridproof` via the [Forge Sharing Link](https://developer.atlassian.com/console/install/d2247687-40a4-4e48-aed6-b73d2453d374?signature=AYABeIKZ0jhY%2BzKi9GX8rTDSyYQAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJxF7Gikt1DCl0Pa9dNch9wAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDMfMu6x6CYEDtkKEUgIBEIA7xneBgD61AEhUz3NfwudXgIQmL9TwtfpCroM%2Fa7TgZXn5Jcy0WUUov%2FF7dOULrV68Ftz%2FySYWvc2atsEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGrH91%2Fu%2FaoU22M8wDwNME9AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMFatGPvksHCOMbFJyAgEQgDslGGBdlIC3EifmtzyB%2Fb7iutUIvZvmfT8P7k0GZpE%2F2hi%2F6Ta5VHnYOeUVSpfziyAKEH7QqA7yny6dywAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEASrtXzLVDF7FSMnYT0Ix2ecAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy3NwHHarc47YUFaA8CARCAO6V7KqY9g25hFfHW%2B0JjfbMtT3MG4ukW8ks%2FrY7R%2BULFzEUYYPkwtpePzy0qN%2FUbxRDWP0KSayOMG0%2BcAgAAAAAMAAAQAAAAAAAAAAAAAAAAAEd187e1m%2Fc6g8N6dahzwWr%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJRquL8XRteR4WKtGFIOWCcBPKJcLdha1Fx9KhoOTsOy9wC1QGKw3HLrPuy1vsp1v5tj1btEw3IKlFvCveB7bhFGWE%3D&product=jira&product=confluence) onto a Jira + Confluence (or JSM) site and approve all **10** scopes.
2. Open **Apps → gridproof RFI Desk → `Target Project & Sample`**.
3. Select your **Target Jira Project** and **Target Confluence Spec Space**, then click **Load Sample Project** (or **Save Configuration → Re-index Specs** for your own project).
4. Open the seeded **RFI-7** issue:
   - Submit `Level 3 Server Room, Grid B4` if clarification is requested (watch the Contract Clock resume).
   - Inspect **Detected Value Discrepancy** + `HorizontalBarChart`, **Evidence Stack**, **Related Work**, and **Suggested Reviewer**.
   - Assign the issue to yourself, test editing `250 mm` to `225 mm` and click **Verify Edit Now** to see the live verifier block the superseded value, then revert to `250 mm`, click **Approve & Publish Official Reply**, **Log Ruling to Confluence**, and **Download Audit Report (.pdf)**.
5. Check **RFI Log**, **Spec Hotspots** (**Create Design Task**), a Confluence spec page (**gridproof Spec Citations** byline), and **Ask Rovo → gridproof RFI Desk**. Click **Remove Sample** when finished.

---

## Evaluation Benchmark & Tests
- **Unit & Integration Tests:** `npm test` → **32 suites, 142 tests passing** (CI runs on Node 24 via `.github/workflows/ci.yml`).
- **Deterministic Verification Test Suite (27 labelled cases):** **27 / 27 (100.0%)** accuracy; Citation Verifier confusion matrix (12 positive/negative cases): **TP=5, TN=7, FP=0, FN=0 (100.0% precision, 100.0% recall)** (see [docs/BENCHMARK.md](docs/BENCHMARK.md)).
- **Lint:** `forge lint` passes with 0 errors.

---

## Known Limitations & Scope
- **No external egress / `Runs on Atlassian`:** Uses `rovo:agent`, `rovo:skill`, and `rovo:mcp` without an external A2A `rovo:agentConnector` server.
- **Verifier Scope:** `citationVerifier.js` checks whole-token numbers, units, section codes, and standards (`25 mm` vs `225 mm`)—not semantic prose misstatements that contain no digits.
- **Drawings & Scanned PDFs:** Vector `.pdf` and `.docx` attachments are parsed (`pdfExtractor.js`, `docxExtractor.js`), and the sample includes bundled site photo + measured drawing pairs (`src/assets/scenarios/scenarioMediaData.js`); scanned/raster PDFs, encrypted PDFs, and binary CAD/DWG files are flagged rather than guessed.
- **Optional Forge LLM:** `llmEnabled` defaults to `false` (deterministic cited drafting + Rovo AI) so sites without Forge LLM billing work at zero cost; admins can opt in under **Target Project & Sample → Automation & AI**.
- **Exact-Unit Citation Gate:** By design, `citationVerifier.js` requires exact matching units/numbers from the cited source (unlike `discrepancyEngine.js`, which normalizes `1 inch == 25.4 mm` when comparing cross-document values).
- **Scheduled Reminders (`asApp()`):** `dueSoonReminder.js` intentionally runs with `api.asApp()` because scheduled triggers have no user session, and scans the latest 100 stored RFIs.
- **Backward-Compatible Internal Keys:** Internal `plumbline*` storage, property, resolver, and label identifiers (`plumbline-analysis`, `plumbline_config`, `plumbline.approval`, `plumbline-rfi`, `plumbline-sample`, `savePlumblineSettings`) are intentionally retained so existing site records are never orphaned.
- **Confluence Write & Seeder Scopes:** `write:page:confluence` (`allowImpersonation: true`) powers **Log Ruling to Confluence** (`gridproof RFI Decision Register`) and **Load Sample Project**; `delete:page:confluence` is used **only** by **Remove Sample**.

---

## Privacy & Support
- **Privacy Policy:** [docs/PRIVACY.md](docs/PRIVACY.md)
- **Quickstart & Judge Guide:** [docs/QUICKSTART.md](docs/QUICKSTART.md) | [docs/JUDGE_INSTRUCTIONS.md](docs/JUDGE_INSTRUCTIONS.md)
- **Issues / Support:** [GitHub Issues](https://github.com/ANAND060218/Gridproof/issues)

---

## License
[MIT](LICENSE)
