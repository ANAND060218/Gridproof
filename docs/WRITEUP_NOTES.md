# gridproof — Submission Engineering Notes

## Exact Platform & Codebase Inventory
- **Eligibility:** Pure Forge (`Runs on Atlassian` eligible, zero `permissions.external`, unified `app.compatibility` with Jira required & Confluence optional).
- **Modules:** `jira:globalPage`, `jira:issuePanel`, `confluence:contentBylineItem`, `rovo:agent`, `rovo:skill`, `rovo:mcp`, **10** `action` modules, `sql`, `llm` (opt-in), `trigger`, `consumer`, `scheduledTrigger`.
- **Scopes (9):** `read:graph:issue:jira`, `read:graph:user:atlassian`, `read:jira-user` (`allowImpersonation: true`), `read:jira-work` (`allowImpersonation: true`), `write:jira-work` (`allowImpersonation: true`), `read:page:confluence` (`allowImpersonation: true`), `read:space:confluence` (`allowImpersonation: true`), `write:page:confluence` (`allowImpersonation: true`), `delete:page:confluence` (`allowImpersonation: true`).
- **10 MCP / Rovo Tools:** `search-rfis`, `get-rfi-context`, `draft-rfi-answer`, `rfi-log-status`, `rfi-stats`, `get-spec-hotspots`, `check-ruling-freshness`, `get-related-work`, `get-rfi-evidence`, `analyze-rfi`.

## Hard Engineering Solved
1. **Verify-on-Publish + Whole-Token Citation Guard:** Verifies every numeric/unit token and section reference both on analysis and again on edited text before publishing (`25 mm` is rejected against `225 mm`; `"3 in the server room"` is never parsed as `3 inches`).
2. **Grid-Strict Change Order Scoping:** Parses structured location tokens (`grid`, `room`, `level`, `zone`) without swallowing adjacent keywords so a `Level 3 Grid B4` change order never leaks onto `Level 3 Grid C2`.
3. **Attribute-Aware Discrepancy Detection:** Separates measurements by engineering attribute (`slab thickness` vs `lap splice` vs `embedment`) and normalizes units (`25.4 mm == 1 inch`) before flagging conflicts.
4. **Zero-Leak Issue Properties + Read-Time `asUser()` Redaction:** Keeps Confluence excerpts exclusively in Forge SQL and re-checks current-user Confluence page permissions on every Jira panel, Rovo, and MCP read (`Restricted source`).
5. **Pure-Node Vector PDF & DOCX Spec Extraction:** Parses vector PDFs (`pdfExtractor.js`) and `.docx` Word files (`docxExtractor.js`) directly inside Node 24 without external egress or native dependencies.

## Measured Test & Benchmark Data
- **Automated Test Suite:** `npm test` → **28 suites, 115 tests passed**.
- **Independent Benchmark (`docs/BENCHMARK.md`):** **27 / 27 (100.0%)** accuracy; Citation Verifier confusion matrix (12 positive/negative cases): **TP=5, TN=7, FP=0, FN=0 (100.0% precision, 100.0% recall)**.
- **Latency (`rovoRfi.test.js`):** Tool handlers run in `< 5 ms` under mocked Forge APIs.
- **What Did Not Ship / Honest Limits:** No `rovo:agentConnector` (kept 100% `Runs on Atlassian` without an external server); raster/scanned PDFs and binary CAD/DWG files are not OCR'd; `llmEnabled` defaults to `false` (opt-in in Setup Wizard).
