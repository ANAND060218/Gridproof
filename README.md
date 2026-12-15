# gridproof

[![CI](https://github.com/ANAND060218/Gridproof/actions/workflows/ci.yml/badge.svg)](https://github.com/ANAND060218/Gridproof/actions/workflows/ci.yml)
![Runs on Atlassian](https://img.shields.io/badge/Forge-Runs%20on%20Atlassian-0052CC)
![Tests](https://img.shields.io/badge/Jest-27%20suites%20%7C%20108%20tests-2ea44f)

**Every sentence of a construction RFI draft is verified against a pinned Confluence specification version or approved change order, the contract clock keeps business-day time, and a named engineer signs off before any official reply is published.**

---

## Problem
On construction projects, Requests for Information (RFIs) stall concrete pours, MEP rough-ins, and firestopping inspections when answers are scattered across Confluence specs, approved change orders, addenda, and drawings. Standard AI tools can generate a plausible paragraph—but engineers cannot stamp a guess if a change order was missed or a dimension (`25 mm` vs `225 mm`) was hallucinated.

## How It Works

```mermaid
flowchart LR
  J["Jira Issue Panel<br/>(jira:issuePanel)"] -->|Analyze / Clarify| Q["@forge/events Queue<br/>(rfiAnalysisConsumer)"]
  C["Confluence Spec Byline<br/>(confluence:contentBylineItem)"] -->|Version & RFI Count| SQL["Forge SQL<br/>(spec_chunks, citations, rulings)"]
  Q --> E["Pure-JS Engines<br/>(Chunker, Precedence, Verifier, Discrepancy, Clock, PDF)"]
  E --> SQL
  Q -->|Reviewer Workload & Related Work| TWG["Teamwork Graph API<br/>(with JQL fallback)"]
  R["Rovo Agent & MCP<br/>(rovo:agent, rovo:skill, rovo:mcp)"] -->|10 Permission-Filtered Tools| SQL
  J -->|Assigned Engineer Only| PUB["Public Reply + Audit Comment"]
```

---

## Key Capabilities & Code Map

| Capability | Implementation |
|---|---|
| **Missing-Info Gate & Contract Clock** | Pauses SLA clock when grid/location or drawing sheet is missing; syncs Jira `duedate` & `Priority` (`src/services/rfiAnalysisEngine.js`, `src/services/contractClock.js`) |
| **Token-Level Citation Verifier** | Rejects near-miss numbers (`25 mm` vs `225 mm`), prose false positives (`3 in the`), and unpinned sources (`src/services/citationVerifier.js`) |
| **Document Precedence & Discrepancies** | Ranks *Approved Change Order > Addendum > Specification Section > Drawing Note*; normalizes units (`25.4 mm == 1 inch`) and renders a native `HorizontalBarChart` (`src/services/precedenceEngine.js`, `src/services/discrepancyEngine.js`) |
| **Vector PDF Attachment Parsing** | Pure-Node.js `zlib` text/measurement extraction for attached vector PDFs; flags scanned/raster PDFs honestly (`src/services/pdfExtractor.js`) |
| **Per-User Confluence Access Redaction** | Re-checks `api.asUser().requestConfluence` at read time across Jira panel & MCP/Rovo; redacts unauthorized excerpts to `Restricted source` (`src/services/confluenceAccess.js`) |
| **Confluence-Native Spec Byline** | Displays citing Jira RFIs and stale-ruling alerts directly on Confluence spec pages (`src/frontend/main-ui-kit/confluence-byline.jsx`) |
| **Teamwork Graph Provenance & Workload** | Queries reviewer open workload (`reviewerRouter.js`) and connected Jira/Confluence work (`teamworkGraphContext.js`) with transparent JQL fallback |
| **Server-Side Human Sign-Off** | Atomic `claimRfiApproval` lock enforces assigned-reviewer-only publishing (`src/resolvers/jira-issue-panel.js`) |

---

## Bonus Prize Alignment

| Bonus Category | Manifest Module(s) | File Path(s) | How to Verify |
|---|---|---|---|
| **Best Agents** | `rovo:agent`, `rovo:skill`, 10 `action` modules | `manifest.yml`, `src/rovo-rfi.js`, `skills/rfi-desk/SKILL.md` | Open **Ask Rovo → gridproof RFI Desk** and ask for RFI status, evidence, or safe `analyze-rfi` queueing |
| **Best App with Atlassian MCP** | `rovo:mcp` (10 tools) | `manifest.yml`, `src/rovo-rfi.js`, `skill.md` | Enable tools in Atlassian Admin → Connected apps → gridproof → Tools; connect Claude Desktop/Cursor (see `skill.md`) |
| **Best Teamwork Graph Integration** | `read:graph:issue:jira`, `read:graph:page:confluence`, `read:graph:user:atlassian` | `src/services/reviewerRouter.js`, `src/services/teamworkGraphContext.js` | View **Suggested Reviewer** workload and **Related Work (Teamwork Graph Provenance)** on an RFI or call `get-related-work` |

---

## Judge Quickstart (5 Steps)
1. **Install** `gridproof` via the Forge sharing link onto a Jira + Confluence (or JSM) site and approve the requested scopes.
2. Open **Apps → gridproof RFI Desk → `Target Project & Sample`**.
3. Select your **Target Jira Project** (Step 1) and **Target Confluence Spec Space** (Step 2), then click **Load Sample Project** (or **Save Configuration → Step 4: Re-index Specs** for your own project).
4. Open the seeded **RFI-7** issue:
   - Enter `Level 3 Server Room, Grid B4` if clarification is requested (watch the Contract Clock resume).
   - Inspect the **Detected Value Discrepancy** table + `HorizontalBarChart`, **Evidence Stack**, **Related Work**, and **Suggested Reviewer**.
   - Assign the issue to yourself and click **Approve & Publish Official Reply** (non-assigned users are blocked server-side).
5. Open **RFI Log** (**Export Audit CSV**), **Spec Hotspots** (**Create Design Task**), a Confluence spec page (**gridproof Spec Citations** byline), and **Ask Rovo → gridproof RFI Desk**. Click **Remove Sample** when finished.

---

## Benchmark & Tests
- **Unit & Integration Tests:** `npm test` → **27 suites, 108 tests passing** (CI runs on Node 24 via `.github/workflows/ci.yml`).
- **30-Case Synthetic RFI Benchmark:** `30 / 30 (100.0%)` passing, **0 hallucinated or near-miss citations accepted** (see [docs/BENCHMARK.md](docs/BENCHMARK.md)).
- **Lint:** `forge lint` passes with 0 errors.

---

## Honest Limitations & Scope Justification
- **No external egress / `Runs on Atlassian`:** Uses `rovo:agent`, `rovo:skill`, and `rovo:mcp` without an external A2A `rovo:agentConnector` server.
- **Drawings & Scanned PDFs:** Vector PDFs are parsed for text and measurements (`pdfExtractor.js`); scanned/raster PDFs and binary CAD/DWG files are not OCR'd and are flagged in **Verification Scope**.
- **Optional Forge LLM:** `llmEnabled` defaults to `false` (zero-cost deterministic cited drafting + Rovo AI) so sites without Forge LLM billing work out of the box; admins can enable Claude drafting in **Setup Wizard (Step 3c)**.
- **Seeder Write/Delete Scopes:** `write:page:confluence` and `delete:page:confluence` (`allowImpersonation: true`) are used **only** for the admin **Load Sample Project / Remove Sample** workflow.

---

## Local Development
```bash
npm install
npm test
forge lint
```

## License
[MIT](LICENSE)
