# Next phases: rename, fix existing code, new features

Drop this file into the repo as `docs/NEXT_PHASES.md`. Paste ONE phase into the coding agent per session. Quota is limited, so every phase is small, has its own "Done when", and ends with a commit.

Today is 13 Dec 2026. Submission closes 23 Dec 01:30 IST. Plan to submit on the evening of 22 Dec.

---

## 0. Rules to paste at the top of every session

1. Check every manifest key, scope, module, SDK call and limit against the current Forge docs before you write it. Do not write them from memory.
2. No secrets in the repo. No invented numbers. Say "verified" only with evidence (a command output or a description of what you saw on screen).
3. Never auto-post an official answer. Human approval is enforced on the server.
4. No hardcoded project keys, issue keys, field names, status names, space keys or account ids. Everything comes from config.
5. Pure engines stay free of Forge imports so Jest can test them.
6. After every change run: `npm test -- --coverage`, `forge lint`, `forge deploy` (development). Report files changed, commands run, results, what you need from me, known issues.
7. Do not deploy to production without my approval.
8. Keep internal identifiers stable (issue property key `plumbline-analysis`, labels, settings keys) so existing data is not orphaned. Rename only user-visible text.

---

## 1. Where we stand (facts from the code and the last run)

- Core is built: precedence, citation verifier, discrepancy table, business-day clock, server-side approval, public reply plus audit comment, reviewer routing with a Jira fallback, RFI Log, spec hotspots, CSV export, setup wizard, health check, seeder, Rovo agent with 4 read-only actions, MCP, skill.md.
- NOT built: assignable agent (`rovo:agentConnector`).
- `llmDrafter.js` exists but nothing calls it. `rfiEvidence.js` builds the draft with `createDraft()`, which copies sentences from the governing source. So there is no LLM step today, and the "draft" is a quote of the source.
- Test counts and versions disagree across README, NOTES.md and the last report (60, 72 and 82 tests; 6.3.0, 6.5.0 and 6.6.0). The write-up must use one number from one fresh run.
- Unverified live: the requester seeing the public reply on the JSM portal, Rovo chat, an external MCP client, the second-account install, a second project.

---

## 2. Decisions

| Topic | Decision |
|---|---|
| Domain | Keep construction RFIs. Do not restart. |
| Name | Rename now (another Codegeist entry is also called Plumbline). See section 3. |
| Headline | "Every sentence of the answer is verified against a cited spec version, a named engineer approves, and the contract clock keeps time." Precedence and discrepancy are supporting detail. |
| Assignable agent | Build it, gated by a half-day spike (Phase 14). The Forge docs show the connector endpoint points at a `remote` with a `baseUrl` that you host. Forge Containers are unproven for this, so plan on an external host. Say honestly in the write-up that the agent adapter runs outside Atlassian (not "Runs on Atlassian"). |
| AI drafting | Wire Forge LLM into the pipeline with the verification gate (Phase 13), capped and measured. |
| Real product | Phases 17 and 18: works on any project, scales past 25 records, privacy and support pages, admin guide. |
| Marketplace | Skip the listing. |

---

## 3. Rename

Pick a name that says what it does. Avoid "Pit", "Plumb", "Context", and avoid names already used by other entries (Holdfast, Precedent, Baton and Relay exist).

Shortlist (search Devpost, GitHub and the Atlassian Marketplace before you commit; I could not check availability):

1. **Hold Point**: a construction term for a stage where work cannot continue until an engineer signs off. Matches our approval gate.
2. **Gridline**: our RFIs are tied to grid locations.
3. **Readback**: repeating something back to confirm it. Matches the verification step.

Rename checklist (user-visible text only):

- `manifest.yml`: module `title` values, `rovo:agent` name and description, `rovo:mcp` name, and the leftover `app.rovo` description and keywords (they still say "testing Rovo integrations", "logging").
- UI headings in `jira-global-page.jsx` and `jira-issue-panel.jsx`.
- Audit comment text ("Plumbline Audit Record"), reminder comment text, the sample SVG banner, the sample page title.
- README, skill.md, `skills/rfi-desk/SKILL.md`, all docs, package name, GitHub repo name.
- Developer Console: app name and description (check in the console where the display name is edited; the app id does not change).
- DO NOT rename: `plumbline-analysis` property key, `plumbline.approval` comment property, `plumbline-sample` and `plumbline-rfi` labels, `plumbline_config` settings key. Add a code comment saying why.

---

## 4. Issues in the existing code

IDs are used by the phases below. "Evidence" means I reproduced it from the pasted code or from your last test run.

### Correctness (these affect the "verified" claim)

| ID | File | Problem | Evidence | Fix |
|---|---|---|---|---|
| B1 | `citationVerifier.js` | Facts are checked with `source.includes(fact)`. A claim of `25 mm` or `5 mm` passes against a source that says `225 mm`. | Your test run: `25 mm`, `5 mm`, `5 MPa` all accepted. | Parse each fact into number plus unit and compare against the numbers parsed from the source with the same parser, using whole-token equality and unit normalisation. Same for section numbers. |
| B1b | `citationVerifier.js`, `discrepancyEngine.js`, `configService.js` | Bare units `in` and `n` are treated as measurements. `Level 3 in the server room` becomes `3 in`. This can create a false discrepancy row of 76.2 mm. | Test run: `['3 in', '2 n']` found in ordinary text. | Remove bare `in` and `n` from defaults. Accept inches only as `"`, `″`, `inch`, `inches`. |
| B1c | same | `1,200 mm` is read as 1.2 mm (comma treated as decimal). | Code: `replace(',', '.')`. | Add config `decimalSeparator` (default `.`). Treat `,` as a thousands separator unless the config says otherwise. Add tests for `1,200 mm` and `12,5 mm`. |
| B2 | `rfiAnalysisEngine.js` | Drawing-sheet regex uses the `i` flag, so `is 225`, `at 35`, `to 250` look like sheets. The "missing drawing sheet" check never fires, and `getUnverifiedDrawings` reports fake drawings. | Test run: `['is 225','at 35','to 250']`. | Case-sensitive uppercase letters. Require a hyphen or a prefix word (`Drawing`, `Dwg`, `Sheet`). Exclude prefixes from config `nonDrawingPrefixes` (default `RFI`, `CO`, `ASI`). |
| R | `rfiAnalysisEngine.js` | Location regex is case-insensitive, so `room to 5` or `bay is 4` counts as a location. | Regex `(?:[A-Z]{1,3}[- ]?)?` with `/i`. | Make the letter part case-sensitive. Add tests. |
| B4 | `rfiEvidence.js` | A change order counts as approved when Jira status category is Done and the description contains "approved change order". Done can include Rejected or Declined. The text is author-editable. | `evaluateChangeOrder`. | Config `approvedStatusNames` (default `Approved`, `Done`). Require the status NAME to match. The text check becomes an extra signal, not the proof. |
| B5 | `rfiEvidence.js` | Change-order scope is matched only on `Grid X`. A change order for "Level 3 Server Room" or a project-wide one is ignored, so the draft can say the spec governs when it does not. | `getGrid`. | Match on configurable location tokens (grid, zone, room, level). Allow an explicit `scope: project-wide`. When unsure, say "a change order may apply; review". |
| B6 | `rfiEvidence.js` | `createDraft` copies whole source sentences. Verification is then trivial (the text came from the source). | Code. | Phase 13: LLM drafting with strict JSON, then the verifier. Write in the write-up that verification covers numbers and section references, not full semantic entailment. |
| B7 | `precedenceEngine.js` | Two sources of the same type tie. The winner is simply the first ranked. | `ranked.sort` with index. | Report ties explicitly ("two specification sections apply; review both"). |

### Security and permissions

| ID | File | Problem | Fix |
|---|---|---|---|
| S1 | `jira-global-page.js` | `savePlumblineSettings`, `loadSampleProject`, `removeSampleProject`, `indexConfiguredSpecs` have no admin check. Anyone who can open the global page can change settings or delete sample data. | Check Jira administer permission (use `mypermissions` or the Forge permission check in the docs). Return a clear error. Hide the buttons for non-admins. |
| S2 | `jira-issue-panel.js` | `assignRfiReviewer` lets any viewer assign anyone, including themselves, and then approve. | Add config `coordinatorGroup` and `reviewerGroup` (Jira group names). Only coordinators assign. Only members of the reviewer group can be assigned and approve. Fall back to the current behaviour when the groups are empty, with a visible warning. |
| S3 | `rfiProperty.js`, SQL, MCP | Spec excerpts are stored on the issue and shown to anyone who can see the issue, even if they cannot read the Confluence page. | Before showing an excerpt, re-check access with `asUser` and show "restricted source" when it fails. Say it in the privacy page. |
| S4 | `dueSoonReminder.js` | Comments are posted with `asApp`. If the app user cannot comment, nothing happens and nothing is logged. | Log failures, count them, show them in the health check. |

### Reliability and scale

| ID | File | Problem | Fix |
|---|---|---|---|
| R1 | `rfiStore.js` | `ensureRfiSchema()` runs the migration runner on every call. | Cache with a module flag per invocation. |
| R2 | `jira-global-page.js`, `dueSoonReminder.js`, `rovo-rfi.js` | Everything is capped at the latest 25 records. The log does one Jira call plus a property read plus SQL per record (N+1), so a real project will time out or show a partial log. | Paginate. Fetch issues with one JQL `key in (...)` call. Filter and sort in SQL. Show "showing N of M". |
| R3 | `rfiProperty.js` | Analysis, citations with full text, evidence rows, precedents and clock events are mirrored into one 32 KB property. It throws when it grows, and the analysis then fails. | Trim texts to excerpts, drop duplicates, never fail the analysis because of the mirror. |
| R4 | `rovo-rfi.js` | `rfiLogStatus` passes raw SQL timestamps to the clock (other callers convert to ISO). It can throw "current time earlier than clock start". `searchRfis` uses a hardcoded JQL (`summary ~ "RFI"`) and ignores config. | One shared `normalizeClockEvents()` helper. Build the JQL from config. Wrap clock errors so the page shows "clock unavailable". |
| R5 | `llmDrafter.js` | The daily cap lives in module memory, so it resets on every cold start. | Persist the counter in SQL. |
| R6 | `jira-issue-panel.jsx` | After "Analyze RFI" the panel says "click Refresh". It only polls for `analyzing` and `publishing`. `analyzing` has no label. | Poll after enqueue until a terminal status. Add the label. |
| R7 | product trigger | `avi:jira:created:issue` fires for every issue on the site and does a schema call plus a SQL read each time. | Exit early using cached config. Check the docs for trigger filters. |

### Seeder and demo

| ID | Problem | Fix |
|---|---|---|
| D1 | The 15 historical RFIs are not in `approved_rulings`, so "Similar approved rulings" shows nothing until someone approves one. | Seed rulings for them, including one that cites spec v1 so the "source updated since this ruling" warning appears. |
| D2 | `[RFI-12]` is used twice (historical RFI-12 and the overdue sample). | Unique numbers. |
| D3 | The log shows 3 RFIs while 15 historical ones exist. Looks like a bug. | Show "3 tracked, 15 historical" or add a Closed filter. |
| D4 | Workload shows 0 for everyone, so routing looks empty. | Seed a few open site tasks assigned to different reviewers so counts differ. |
| D5 | Reviewer routing guesses discipline from summary keywords. | Put a discipline label on seeded history (`disc-structural` etc., from config) and match on it first. |
| D6 | Spec chunker only understands `dd dd dd` headings. Real specs use `3.2.1`, `SECTION 03 30 00`, `Clause 4.2`. Your last health check indexed 3 chunks from 6 pages. | Phase 17. |

### Hygiene

| ID | Problem | Fix |
|---|---|---|
| H1 | `src/rovo-mcp.js` still has spike code (`messageLogger`, `assignedWorkItems`). `app.rovo` metadata in the manifest is spike text. | Delete and clean. |
| H2 | `write:page:confluence` and `delete:page:confluence` scopes exist only for the sample loader. Admins will see "delete pages". | Keep for the hackathon (judges need the sample). Explain it in the judge notes and the privacy page. Note the trade-off in "what we cut". |
| H3 | `DEMO_SCRIPT.md` contains a local `file:///c:/Users/...` link. NOTES and README mention CLSD-17 and old versions. | Clean up. One source of truth for version and test counts. |
| H4 | Two spec-link formats and unit lists are duplicated across files. | Read from config only. |

---

## 5. Phases

### PHASE 11: Trust fixes (do first, about half a day)

Fix B1, B1b, B1c, B2, B3, B4, B5, B7, S1, S2, S4, R1, R4 (helper only), H1.
Tests to add: `5 mm` rejected when the source says `225 mm`; `5 MPa` rejected; `3 in` is not a measurement; `1,200 mm` equals `1200 mm`; `is 225` is not a drawing sheet; `room to 5` is not a location; a Rejected change order is not used; non-admin cannot save settings; non-coordinator cannot assign.
Done when: all new tests pass, `npm test -- --coverage` is green, and the verifier test file includes the cases above.

### PHASE 12: Seeder and demo data (D1 to D5, H3, about 3 hours)

Seed approved rulings (one stale), unique RFI numbers, open tasks with different assignees, discipline labels, and the log summary line. Make "Remove sample" delete everything it created, including rulings.
Done when: Load, open the new RFI, and see 1 to 3 similar rulings (one flagged stale); Remove leaves nothing.

### PHASE 13: Forge LLM drafting with the verification gate (about 1 day)

Check the current Forge LLM docs first: manifest module, SDK, model ids, limits, billing. Usage is billed to the developer and Codegeist gives no credits, so cap it.

1. Call `draftWithLlmOrFallback` from `rfiEvidence.js`. It is dead code today.
2. Prompt with only the retrieved passages and the question. Require strict JSON: an array of sentences, each with `chunkIds`. Retry once on invalid JSON, then fall back to the extractive draft and label it "extractive draft".
3. Run the verifier on every sentence. Remove or flag unverified ones. Show verified and flagged counts.
4. Cache by issue key plus evidence hash. Persist the daily cap in SQL (R5). Config: `llmEnabled`, `llmDailyCap`, per-draft token limit.
5. Log tokens and latency per RFI. Report the measured numbers.
6. Draft style: a short answer that states the governing source, the value, where it applies, and what it overrides. Not a pasted source.
Tests: hallucinated number flagged; sentence without citation removed; invalid JSON retried then falls back; cap enforced across cold starts.
Done when: RFI-7 returns a composed, cited answer, with measured tokens per RFI written down.

### PHASE 14: Assignable agent spike (half a day, GATE)

Goal: one full round trip. Nothing more.

1. Read the current docs for `rovo:agentConnector` and "Integrate remote agents with Jira", and Atlassian's reference sample (`atlassian-labs/explore-forge-remote-agent`). Do not guess manifest keys.
2. Run the reference sample unchanged against my dev site (a temporary tunnel is fine for the spike). Assign a Jira issue to the agent. Show the reply inside Jira.
3. List exactly what it needs: hosting, the Forge Invocation Token check (JWKS), required methods (`SendMessage`, `GetTask`, `CancelTask`), scopes, tokens, and what changes for a production install.
4. Check: does it work for a user who is not an app contributor? What happens to the Jira assignee after the task completes?
5. Stop and report. Do not build the adapter until I approve.

Owner decision at the end of the spike (target: end of 14 Dec):
- Pass: continue with Phase 15.
- Fail or too slow: drop it completely. Do not mention it in the write-up. Strengthen Phase 16 instead.

### PHASE 15: Assignable agent adapter (only after the gate passes, about 2 to 3 days)

Design (check against the docs, this is my proposal):

- The remote service is thin and keeps no customer data at rest. It verifies the Forge Invocation Token on every request, then maps a task to an RFI.
- Encode the Jira site and issue key inside `taskId` and `contextId`, so the service can stay stateless. Task state is read from the `plumbline-analysis` issue property using the user token from `x-forge-oauth-user`.
- `SendMessage` (assignment): reject if the issue is not an RFI. Start the existing analysis queue through a Forge web trigger protected by an HMAC secret (stored as a Forge encrypted variable). Take the user identity from the verified token, not from the message body. Return a `task` in `TASK_STATE_WORKING`.
- Map our statuses to A2A states: analyzing means working; `awaiting_clarification` means `TASK_STATE_INPUT_REQUIRED` with the exact missing items; `awaiting_review` means completed, with a message that summarises the governing source, the verified/flagged counts, the due date, the suggested reviewer and a link to the issue panel; `analysis_failed` means failed.
- A follow-up chat message with the same `contextId` submits the clarification and returns a new task if the previous one ended.
- `CancelTask`: stop the analysis if it has not started, otherwise return an error as the docs describe.
- Use streaming or push notifications as the docs recommend for a good experience. Pick one after the spike.
- Never publish an official answer from the agent. The reviewer approves in the issue panel.
- Reviewer model: the agent stays assigned after the task. So stop using the Jira assignee as the reviewer. Store `assignedReviewer` in the analysis and make the approval check use it. When the agent finishes, the app reassigns the issue to the suggested reviewer if the coordinator confirms (or automatically if config allows). Change `getBallInCourt` and the panel accordingly. Add tests.
- Hosting: an always-on or serverless host that stays up through 3 Feb (judging window). Free serverless hosts are fine if the spike shows they handle the JSON-RPC and JWKS calls. Tell me which host you recommend and why.
- Write a short privacy note: the adapter processes the work item title, description and user messages in transit and stores nothing.
Done when: assign an RFI to the agent in Jira, answer its question in chat, see the final summary, open the panel, approve as the reviewer. Cancel works. A non-contributor user can do the same on the production install.

### PHASE 16: Rovo agent and MCP, real tools (about 1 day)

1. Replace read-only limits with config-driven JQL (R4). Keep each action fast (target under a few seconds, hard limit about 20 s in Rovo). Log latency.
2. New actions (same functions exposed through `rovo:mcp`):
   - `rfi-stats(groupBy, from, to)` returns small labelled counts by discipline, status, month, spec section or ball-in-court. Output like `[{label, count}]`.
   - `get-spec-hotspots`
   - `suggest-reviewer(issueKey)`
   - `check-ruling-freshness(issueKey)` (has the cited source changed since an approved ruling)
   - One write action with a confirmation step: `create-spec-gap-task(sectionNumber)`. Check how Forge marks a write action so Rovo asks before running it.
3. Agent prompt: answer only from tool results, cite RFI keys, say "may be incomplete" when a tool says so, never claim an official answer was sent. Add `conversationStarters` and a `followUpPrompt` so the chat shows suggested next questions.
4. Charts: first test whether a Forge agent can render a chart in Rovo chat (Atlassian said in 2025 that the chart action was only for Studio-built agents; check now). If not: (a) build a Studio agent that uses our tools through MCP plus the "Create charts" action, or (b) return the counts plus a link to the chart on the Global Page (UI Kit charts already exist there). Report which works.
5. Test in Rovo chat and with one external MCP client. Record the screen.
Done when: "How many RFIs last quarter by discipline?" returns a correct answer (and a chart or a link to one), and "Create a spec gap task for 03 30 00" asks for confirmation and creates one task once.

### PHASE 17: Works on any project, and at real size (about 1.5 days)

1. Spec headings: configurable patterns (MasterFormat `dd dd dd`, `SECTION ...`, numbered clauses like `3.2.1`, plain headings). Fallback: chunk by heading plus paragraphs. The health check shows chunks per page and warns when a page produced none.
2. Disciplines, discipline terms, reviewer terms and status names all come from config (D5, H4).
3. Pagination and batching (R2), SQL filtering and sorting, "showing N of M". Backfill action to import existing RFIs that were created before install (analysis on demand).
4. Property trimming (R3). Clock helper (R4). Reminder failure reporting (S4). Trigger early exit (R7). Panel polling (R6).
5. Spec index refresh: a manual "Re-index" button plus, if the docs allow, a Confluence page-updated trigger. Show "source updated since this draft" when a cited page version has changed.
6. Generalization test: create Project B with a different key, an issue type called "Request for Information", no custom fields, and Space B with differently structured pages. Point the wizard at them. Do not change code. Run the whole flow.
Done when: Project B passes end to end, and the log pages through more than 25 records.

### PHASE 18: Packaging so other teams can really use it (about half a day)

1. Pages in the repo (enable GitHub Pages or link the raw files): privacy policy (what is stored, where, what leaves Atlassian: the Forge LLM call and, if built, the agent adapter), terms, support contact. State the scopes and why, including the page write and delete scopes used only by the sample loader (H2).
2. `docs/ADMIN_GUIDE.md`: install, approve scopes, run the setup wizard, map fields, set roles, index specs, what the health check rows mean.
3. `docs/QUICKSTART.md`: one page for a project team: how to raise an RFI, what the reviewer sees, how the clock works.
4. Clear error messages everywhere (no raw JSON or stack text).
5. Optional stretch (only if time remains, and only with this privacy rule): duplicate deflection on the JSM portal request-create panel. Show earlier answered questions only if the ruling is marked `shareable` and the setting is on. Never show internal rulings to portal customers by default.

### PHASE 19: Final hardening (11 hours at most, then freeze)

1. Full regression: `npm test -- --coverage`, `forge lint`, hardcode audit, fresh Load sample, hero flow, Remove sample.
2. Production deploy and `forge install --upgrade` after my approval. List every scope with a one-line reason.
3. Update `docs/JUDGE_INSTRUCTIONS.md`, `docs/WRITEUP_NOTES.md` (real facts only: one version number, one test count and coverage, tokens per RFI, latencies, what did not work, what was cut), `docs/ARCHITECTURE.md` (real modules, including the remote adapter if built).
4. Freeze. After this only bug fixes. Report known issues honestly.

---

## 6. Things only the owner can do

- Pick the name and check clashes.
- 2 to 3 short interviews with people who handle RFIs (civil or site engineers, project coordinators). Ask: how do you track them, how long do answers take, what goes wrong, what would you trust. Quote them by role. Do not invent quotes or numbers.
- Open the other construction entry (Devpost page, GitHub, video, install link) and write a one-page feature diff in `docs/COMPETITOR_DIFF.md`. Paste its "What it does" section into the chat if you want help comparing.
- Approve production deploys, billing and consent prompts.
- Second-account fresh-site install test with a non-contributor, using `forge site provision`. Test as a portal customer to confirm the requester sees the public reply.
- Record the video. Write the Devpost entry. Submit.

---

## 7. Schedule (IST dates)

| Date | Work |
|---|---|
| 13 Dec | Name shortlist and search. Phase 11. Start the A2A spike by hand (run the reference sample) while the agent works. Book interviews. |
| 14 Dec | Phase 12. Phase 13. End of day: decide the A2A gate. |
| 15 to 16 Dec | Phase 15 (if go) or Phase 16 first (if no go). Interviews. |
| 17 Dec | Phase 16 and Phase 17 start. |
| 18 Dec | Phase 17 finish. Phase 18. Second-account install test. |
| 19 Dec | Phase 19. Freeze. |
| 20 Dec | Record the video (several takes). Screenshots. |
| 21 Dec | Write-up, judge steps, bonus paragraphs. |
| 22 Dec | Final install test from the sharing link. Submit in the evening. |

If the coding agent hits its quota, run `forge deploy` and tests by hand, and switch to a different coding assistant for the small phases. The prompts are written to work in any tool.

---

## 8. Hero flow for the video (v2)

1. Setup wizard (10 s): project, space, roles, "Load sample" (or the real project).
2. A subcontractor raises an RFI in the JSM portal with the location missing.
3. The coordinator assigns the RFI to the agent. The agent panel shows progress, then asks for the location (input required). The coordinator answers in chat.
4. The agent finishes. Show the issue panel: a composed answer where each sentence has a numbered citation (spec section and page version), the verified and flagged counts, the contract clock, the suggested reviewer with reasons (Teamwork Graph), and the discrepancy table as supporting detail.
5. The assigned reviewer edits and approves. A non-reviewer is refused (show once, 5 s).
6. Open the portal as the requester: the public reply is there.
7. RFI Log and Spec Hotspots. Create the spec-gap task from a hotspot.
8. Rovo chat: ask for RFIs by discipline (chart or link), then ask it to create a spec-gap task (confirmation step).
9. External MCP client calls the same tool.
10. One honest limitation (for example: drawings are not read, only text reported in the RFI).

Open with one line from a real interview. Say it plainly: "Most tools find an answer. This one proves each sentence of the answer, and a named engineer signs it."

---

## 9. Write-up facts to collect while building

- One version number and one test count with coverage, from a fresh run.
- Tokens per RFI and latency per step, from logs.
- Number of Forge modules and what each does.
- The hard problems you actually hit (for example: substring verification bug, the assignee-vs-reviewer conflict with an assignable agent, the 25-record cap, the 32 KB property limit) and how you fixed them.
- What was cut and why (Marketplace listing, drawing/PDF parsing, semantic verification beyond numbers and section references).
- An honest line about the other construction RFI entry: "We are aware of another RFI entry focused on decision tracking. Ours focuses on verified drafting, a contract clock and an approval gate."
