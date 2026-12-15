# gridproof Codebase & Manifest Audit (Phase 0)

**Branch:** `judge-polish`  
**Verified commands:**
- `npm test`: **PASS** — `Test Suites: 25 passed, 25 total`, `Tests: 100 passed, 100 total`
- `forge lint`: **PASS** — `No issues found.`
- `forge build`: Not run separately (no custom UI build step; `package.json` `"build": "forge build"` is UI Kit bundled at deploy).

---

## Audit Findings (Items 1–9)

| # | Check | Status | Evidence & File Paths |
|---|---|---|---|
| 1 | **Exact Jest suite/test count** | **FAIL (stale docs)** | Live `npm test` runs **25 suites / 100 tests**. `README.md` still states **20 Jest suites / 72 tests** (line 9) and `v6.5.0` (line 7). |
| 2 | **`citationVerifier` precision (`25 mm` vs `225 mm`; `3 in` vs `in the server room`)** | **PASS** | `src/services/citationVerifier.js` parses whole-token numeric + unit facts (`DEFAULT_UNITS` excludes bare `in` and `n`; inches require `"`, `″`, `inch`, `inches`). Verified by `src/__tests__/citationVerifier.test.js`. |
| 3 | **Per-user Confluence access re-check at read time** | **FAIL (permission gap)** | Background `rfiAnalysisConsumer.js` stores Confluence excerpts in Forge SQL (`spec_chunks`, `citations`, `rfi_records.analysis_json`). At read time, `src/resolvers/jira-issue-panel.js` (`getRfiPanelData`) and `src/rovo-rfi.js` (`getRfiContext`, `draftRfiAnswer`) do **not** re-check `api.asUser().requestConfluence(...)` before returning stored Confluence excerpts. |
| 4 | **`avi:jira:created:issue` trigger scoping** | **PASS (minor perf note)** | `src/services/rfiAnalysisQueue.js` (`enqueueCreatedIssue`, lines 40–65) ignores `selfGenerated` and `plumbline-sample`, loads config, and checks `isRfiIssue(issue, config)` before calling `enqueueIssueAnalysis`. Runs `ensureRfiSchema()` + `getAppSettings()` before early project/type exit. |
| 5 | **Approve & Publish server-side lock & resume** | **PASS** | `src/resolvers/jira-issue-panel.js` (`approveAndPublishOfficialReply`, lines 430–485) verifies caller `accountId` against assigned reviewer server-side, uses atomic `claimRfiApproval` (`WHERE status = 'awaiting_review'`), and supports `publishing` resume only with matching `pendingOfficialReply`. |
| 6 | **`pdfExtractor` bounds at `memoryMB: 256`** | **PASS (harden timeout)** | `src/services/jiraIssue.js` caps at `MAX_PDF_BYTES = 2 * 1024 * 1024` (2 MB) and `MAX_PDF_ATTACHMENTS = 3`; `src/services/pdfExtractor.js` caps output at `MAX_PDF_TEXT_CHARS = 12000`. Needs an explicit fetch timeout guard (`AbortSignal.timeout`) in Phase 1. |
| 7 | **3D CAD cutaway & `HorizontalBarChart` in UI Kit** | **PASS (with nuance)** | `HorizontalBarChart` is native `@forge/react` UI Kit (`src/frontend/main-ui-kit/jira-issue-panel.jsx`, line 502) driven by real extracted discrepancy values. The "3D isometric CAD cutaway" is a static bundled SVG asset (`s204-slab-schematic.svg`, line 24) shown on the sample scenario, alongside real `Image` previews for user-attached PNG/JPG/SVG files (`<= 512 KB`). |
| 8 | **`skill.md` and `skills/rfi-desk/SKILL.md` accuracy** | **PASS (minor polish)** | Both list all 8 MCP/Rovo tools (`search-rfis`, `get-rfi-context`, `draft-rfi-answer`, `rfi-log-status`, `rfi-stats`, `get-spec-hotspots`, `check-ruling-freshness`, `analyze-rfi`). `manifest.yml` action examples still mix `CLSD-17` / `CLSD-62` / `RFI-7`. |
| 9 | **Secrets, personal emails, site URLs** | **FAIL (site URL in README)** | No API keys, tokens, or personal emails found. `README.md` line 8 contains `one-atlas-cnyu.atlassian.net` and `CLSD-17` dev-log text. |

---

## Priority Fixes for Phase 1
1. Re-check Confluence page access (`api.asUser().requestConfluence`) in `jira-issue-panel.js` and `rovo-rfi.js` before returning stored excerpts; redact to `"restricted source"` when `403`/`404`.
2. Add `allowImpersonation: true` to `read:space:confluence`, `write:page:confluence`, `delete:page:confluence` (if supported by Forge lint) and enforce explicit project/space selection in Sample Loader (never silently pick "first accessible project").
3. Rename `draft-rfi-answer` display title/description to **"Get verified RFI draft"** (keeping key `draft-rfi-answer`), unify example keys to `RFI-7`, and add GitHub Actions CI.
