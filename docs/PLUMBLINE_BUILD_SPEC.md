# Plumbline: complete build spec (UI to backend)

Version 6.5.0 is deployed to development. Do not deploy to production without explicit approval.

---

## 0. Rules for every coding agent (paste at the top of each agent's instructions)

1. Source of truth is this file. Do not build `rovo:agentConnector`, Forge Container services, A2A or streaming.
2. All logic runs in plain Forge functions. Long work runs in an `@forge/events` queue. The UI polls for status.
3. Before writing any manifest key, scope, module or API call, check it against current Forge docs (use the Forge docs MCP). Do not write these from memory.
4. Engines are pure JS/TS with no Forge imports, so Jest can test them. Forge glue lives only in resolver, service and queue files.
5. Never commit secrets, tokens or real standards text. Spec content is fictional.
6. Read-only Rovo actions only. `draft_rfi_answer` returns a cached draft or a job id and never waits for the LLM.
7. Every read that can fail silently (Teamwork Graph, Confluence, JQL) must report "may be incomplete" instead of "none found".
8. After every change: `npm test`, `forge lint`, `forge deploy`, `forge install --upgrade` if scopes or modules changed, then run the smoke test in section 8.
9. Adding scopes or modules forces an install upgrade and admin consent. Keep a running list of scopes for the judge instructions.

---

## 1. Status

| Area | State |
|---|---|
| Forge app, Jira + Confluence installs, issue panel | Deployed (6.5.0, development); installs report up-to-date |
| GitHub repo, `node_modules` ignored | Done |
| Async RFI analysis | Implemented; automated tests pass; live end-to-end check remains blocked on issue access |
| Clarification submission and clock status in panel | Implemented; automated tests pass; live end-to-end check remains blocked on issue access |
| Version-pinned Confluence evidence retrieval (`rfiEvidence.js`) | Implemented; covered by Jest |
| Change-order precedence (approved + grid-matched) | Implemented; covered by Jest |
| Citation checks, human-review-only draft | Implemented; covered by Jest |
| Rovo/MCP tools and RFI Desk skill | Implemented; deployment succeeds; CLSD-17 live check blocked because the connected account cannot access the issue |
| Development validation | 20 Jest suites / 72 tests, `forge lint`, and `forge build` pass |
| `read:page:confluence` scope | Existing development install reports up-to-date |
| Teamwork Graph query | Implemented; real reviewer-routing retest remains outstanding |
| MCP spike agent (log + find assigned work) | Works in Studio and from Copilot |
| Sample seeder | Implemented; a fresh live seed/removal cycle remains unverified |
| Live end-to-end test of CLSD-17 | Blocked: Jira browser and MCP both report not found or no permission for the connected user |
| Reviewer routing | Implemented; live Teamwork Graph/fallback behavior needs retest |
| RFI Log page | Implemented; live content verification remains outstanding |
| Approved public reply | Implemented with reviewer gating and retry recovery; do not claim live-verified |
| Real Rovo actions + `rovo:mcp` tools + `skill.md` | Implemented; live CLSD-17 check blocked on issue access |
| LLM drafting and cost measurement | LLM drafting remains disabled by default; confirm any future activation separately |
| Production deploy, sharing link, second-account install | Remaining; requires explicit approval |
| Interviews, video, write-up, judge steps | Remaining |

---

## 2. Unblock first (do today)

1. **Create Issues permission.** Use a project where you are admin. Easiest: create a new company-managed software project `RFI` on the demo site (Projects > Create project). You own it, so you have permission. If you must use an existing project, go to Project settings > Permissions and grant yourself Create Issues.
2. **Workflow transition.** Open the project's workflow. Make sure a "Done"-category status exists and is reachable from the first status. The seeder must not hardcode transition ids. It should call the transitions API for each issue, pick the first transition whose target status category is "done", and apply it.
3. **Test RFI-7 live** as soon as the seeder runs once. Do not build more features until this path works.
4. **Retest Teamwork Graph** after the seeder assigns issues to your account. Empty rows can mean a missing scope or a rate limit, not just "no data".

---

## 3. Data model

Use Forge SQL for analysis state and KVS for settings. Confirm what the current code already uses and keep it unless it blocks you.

```
spec_chunk(id, page_id, version, section_no, title, text, hash)
rfi_analysis(issue_key PK, status, discipline, urgency, missing_json, draft_json,
             flags_json, reviewer_account_id, reviewer_reason_json,
             verified_count, flagged_count, incomplete_json, updated_at)
citation(analysis_id, sentence_idx, source_type, source_ref, version, quote)
clock_event(issue_key, type, at)          -- start, pause, resume, answered
approval(issue_key, reviewer_account_id, final_text, approved_at, public_comment_id)
```

KVS settings: `responseDays`, `holidays[]`, `precedenceOrder[]` (default: approved change order, addendum, spec, drawing note), `disciplineToTeam{}`, `sampleProjectKey`, `specSpaceKey`.

---

## 4. Components, requirements and acceptance tests

### A. Seeder (Global Page "Settings" tab: Load sample / Remove sample)

Creates, using the installing user's identity:
- Jira project `RFI` (or uses the existing one) with an Epic-less simple setup.
- Confluence space `SPEC` with about 8 fictional spec pages (structural, architectural, MEP, fire). Create each page, then **edit it once** so it has version 2. Number sections ("03 30 00-2.4"). Include deliberate conflicts (slab thickness in spec vs drawing note).
- 15 answered historical RFIs (status Done) with resolutions that cite spec sections, assigned to 3 fictional reviewers' real demo accounts if available, otherwise the installing user.
- One approved change order `CO-04` that supersedes a spec value.
- RFI-7 (open): the hero question, "Drawing S-201 shows a 200 mm slab but the spec says 225 mm. Which governs?"
- Custom fields or labels: discipline, ball-in-court, response due.
- A record of every created id in KVS so Remove deletes exactly those things.

Acceptance: one click creates everything in under 2 minutes; Remove leaves no leftovers; running Load twice does not duplicate.

Fallback if a JSM request type cannot be created via API: use a normal Jira project with an "Official answer" comment. Say so honestly in the write-up.

### B. Evidence engines (mostly done; keep pure and tested)

- `chunker`: split by heading and section number, keep page id and version.
- `retrieve`: keyword plus section-number scoring; return top k with scores.
- `precedence`: given found sources and the configured order, return the governing source, the overridden ones, and a one-line reason.
- `verify`: every number and unit in a sentence must appear in its cited chunk; otherwise flag or remove. Output verified and flagged counts.
- Tests required: wrong number flagged; superseded value not used; missing citation removed; empty retrieval returns "insufficient evidence" and not an invented answer.

### C. Analysis pipeline (queue)

Flow: `Analyze RFI` button > `enqueueAnalysis(issueKey)` > queue consumer:
1. Read the issue as the user. Reject non-RFI issues (done).
2. Classify discipline and urgency. If the LLM is unavailable, fall back to keyword rules.
3. Missing-information check: question, location, drawing sheet. Store as `missing_json` and show a checklist. Clarification request is a draft only, sent after approval.
4. Retrieve chunks, earlier RFIs (JQL) and change orders. Run precedence.
5. Draft: LLM step produces strict JSON (sentences each with chunk ids). If the LLM is unavailable or over the cap, produce a deterministic extractive draft from the governing source and mark it "extractive draft".
6. Verify the draft; store counts and flags.
7. Save `rfi_analysis`, set status `ready_for_review`.

Rules: Haiku-class model for classification, Sonnet-class for drafting (check available model ids in docs). Cap drafts per day and cache by `(issue_key, evidence_hash)`. Log tokens per RFI to Forge logs.

Acceptance: RFI-7 returns a cited draft that states the governing source, shows verified versus flagged counts, and never produces an uncited sentence.

### D. Issue panel (`jira-issue-panel.jsx`, UI Kit)

States, in order:
1. Not an RFI: short message (done).
2. Not analyzed: **Analyze RFI** button.
3. Running: status with polling every 3 to 5 seconds and a spinner.
4. Needs information: checklist, clarification draft, **Request clarification** (approval required).
5. Ready for review: draft with numbered citations (click opens the exact page version), governing-source banner, flags and verified counts, reviewer suggestion with reasons, due date and clock, cost/schedule flag, "may be incomplete" notices, **Edit**, **Approve and reply** (disabled unless the viewer is the assigned reviewer).
6. Answered: read-only summary with approver and time.
7. Error: plain message and retry.

Acceptance: use design tokens and light and dark mode; no state shows raw JSON.

### E. Reviewer routing

1. Candidates: assignees and answer commenters on earlier Done RFIs of the same discipline (JQL).
2. Workload: open assigned items per candidate from the Teamwork Graph query (`asUser`). If it fails or returns empty because of scopes, fall back to a Jira JQL count and set `incomplete_json`.
3. Score: past answers in discipline minus a workload penalty. Show 1 to 3 candidates with reasons ("answered 4 similar RFIs; 2 open items").
4. Setting: `disciplineToTeam` to restrict candidates.

Acceptance: RFI-7 suggests a reviewer with a stated reason; disabling the graph scope shows "may be incomplete" and still suggests from Jira history.

### F. Contract clock

- Start when the RFI is raised; due = business days + holidays from settings.
- Pause when ball-in-court is the contractor (clarification pending); resume on reply.
- Panel shows due date, elapsed business days and overdue state.
- Tests: weekends, holiday, pause and resume, overdue boundary.

### G. Approval and public reply

- Only the assigned reviewer can approve; check the viewer's account id server-side, not in the UI.
- On approve: save `approval`, post the official answer as a **public** comment to the requester, add an internal audit comment with citations, set ball-in-court and transition the issue.
- For a JSM project use the Service Desk request-comment API with `public: true`, or the Jira comment API with the public-comment property. Check the exact call in the docs. For a plain Jira project use a comment plus the "Official answer" field.
- The agent and the queue must never post the official answer.

Acceptance: a non-reviewer cannot approve; a public reply appears for the requester; the audit comment lists every citation.

### H. RFI Log (Global Page tab)

- `DynamicTable`: key, subject, discipline, ball-in-court, due, age, status with an overdue lozenge.
- Filters: discipline, ball-in-court, overdue.
- Small table: spec sections that generate the most RFIs (count by cited section).
- Empty state with the **Load sample project** button.

Cut first if short on time: the spec-section table.

### I. Rovo agent, actions and MCP

Replace the spike tools with:
- `search_rfis(query)`: top matches, small output.
- `get_rfi_context(issueKey)`: draft summary, governing source, citations, due date.
- `rfi_log_status(filter)`: counts of open, overdue and by ball-in-court.
- `draft_rfi_answer(issueKey)`: cached draft or `{jobId, status}`. Never blocks.

All are read-only GET-style actions that return in a few seconds. Expose the same actions through `rovo:mcp`. Write an agent prompt that says: answer only from tool results, cite RFI keys, say when data may be incomplete, never claim to have sent an answer.

Add `skill.md` to the public repo. List the tool names, example prompts and the admin enable steps below.

Acceptance: the same question works in Rovo chat and from one external MCP client; tools return in under about 10 seconds.

### J. Settings page

Response days, holiday list (date list), precedence order, discipline to team map, Load or Remove sample, and a read-only "scopes and permissions needed" panel.

### K. Tests (Jest)

Chunker, retrieve, precedence, verify, clock, routing scoring, approval permission check. Record the real coverage number for the write-up.

### L. Release

1. `forge deploy -e production`, then `forge install -e production --upgrade` for Jira and Confluence on your site.
2. Create the sharing link (Developer console > Distribution > Sharing; not "within organization").
3. Install from a **second Atlassian account** on a fresh site. Run the whole hero flow there.
4. Test with a non-contributor account.

---

## 5. Agent task briefs (one agent per module, no overlapping files)

| Agent | Owns | Definition of done |
|---|---|---|
| 1 Seeder | `seed/*`, Settings tab | Section 4.A acceptance |
| 2 Engines | `engines/*` and tests | 4.B and 4.F tests green |
| 3 Pipeline | queue, `services/analysis.*`, LLM calls, routing | 4.C and 4.E acceptance |
| 4 UI | `jira-issue-panel.jsx`, Global Page, Settings UI | 4.D and 4.H acceptance |
| 5 Platform | `manifest.yml`, scopes, Rovo agent, actions, MCP, `skill.md`, approval and reply | 4.G and 4.I acceptance |

Rules: each agent changes only its files; shared function signatures change only by you; you integrate daily.

---

## 6. Schedule (shift if you are ahead)

| Day | Goal |
|---|---|
| Dec 12 | Section 2 unblock; seeder runs once; RFI-7 live test; one LLM call logged |
| Dec 13 | Seeder complete with versions and change order; production deploy and sharing link |
| Dec 14 | Pipeline end to end on RFI-7; cost per RFI measured |
| Dec 15 | Panel states 3 to 7; clock; routing |
| Dec 16 | Approval and public reply; non-reviewer test |
| Dec 17 | RFI Log; settings |
| Dec 18 | Rovo actions, `rovo:mcp`, `skill.md`; external client test |
| Dec 19 | Tests, polish, second-account install, non-contributor test |
| Dec 20 | Feature freeze; record the video |
| Dec 21 | Write-up, judge steps, bonus paragraphs, screenshots |
| Dec 22 | Final install test; submit by the evening IST |

---

## 7. Cut list (in order)

Spec-section table in the log, clarification-request draft, `skill.md` polish, dark-mode polish. Never cut: seeder, verification, approval hold, second-account install test, the video.

---

## 8. Daily smoke test

1. Fresh site or Remove then Load sample.
2. Open RFI-7. Click Analyze.
3. Draft appears with citations; verified count shown.
4. Missing-information checklist behaves.
5. Reviewer suggestion shows reasons.
6. Due date and clock are correct.
7. Non-reviewer cannot approve.
8. Reviewer approves; public reply and audit comment appear.
9. RFI Log shows the item as answered.
10. Rovo chat answers a question about RFI-7.
11. External MCP client calls a tool.
12. Remove sample leaves nothing behind.

---

## 9. Judge instructions (draft)

1. Provision a site with `forge site provision` (includes Jira, Confluence, JSM and Rovo), or use any Jira, Confluence and Rovo-enabled site.
2. Install with the link for Jira, then Confluence. An org admin approves the scopes (list them here from the manifest).
3. Open Apps > Plumbline > Settings > **Load sample project**.
4. Open RFI-7, click **Analyze RFI**.
5. Optional MCP: Atlassian Administration > Apps > Sites > your site > Connected apps > Plumbline > Tools > enable; add the MCP endpoint to your client.
6. **Remove sample** deletes everything the seeder created.

---

## 10. Write-up must include

- The real problem, with 2 or 3 quotes from people you interviewed (attributed by role only).
- Exact modules used and what each does.
- Hard engineering: version-pinned citations, precedence, citation verification, business-day clock, honest incompleteness.
- One honest "what didn't work or was cut" section (no assignable agent; any JSM limitation).
- Real numbers only: test count and coverage, tokens per RFI as measured.
- Bonus paragraphs: Agents (`rovo:agent` + actions), MCP (`rovo:mcp`), Teamwork Graph (curated query for workload).

---

## 11. Make it work for any real project, not only the sample

Principle: the sample is not a special mode. **"Load sample" only writes a configuration preset plus fictional data.** After that, the app runs the same code path a real customer would use. If the app only works on `RFI-7` and `SPEC`, it is a demo, and judges who try their own project will see that.

### 11.1 Remove every hardcode

Run a hardcode audit now. Search the code for: `RFI-7`, `RFI`, `ENGS`, `SPEC`, `CO-04`, fixed field names, fixed status names, fixed issue-type names, fixed account ids, fixed space keys. Each hit becomes a config value.

### 11.2 Per-site configuration object (KVS, one per installation)

```
config = {
  rfiProjects: ["RFI"],                 // one or more project keys
  rfiIssueTypeIds: ["10002"],           // issue types treated as RFIs (or a label filter)
  rfiLabel: null,
  fieldMap: {                           // where to read each input
    question: "description",            // or a custom field id
    discipline: "plumbline" | "<fieldId>",
    drawingSheet: "<fieldId>|parse",    // "parse" = look in the text
    location: "<fieldId>|parse"
  },
  specSpaces: ["SPEC"], specLabel: null,
  answeredStatusCategory: "done",
  replyMode: "jsm_public" | "jira_comment",
  responseDays: 7, holidays: [],
  precedenceOrder: ["approved_change_order","addendum","spec","drawing_note"],
  disciplines: ["Structural","Architectural","MEP","Fire"],
  disciplineToGroup: {},                // Jira group or team per discipline
  units: ["mm","m","in","ft","psi","MPa"],
  sample: { projectKey, spaceKey, createdIds: [] }
}
```

Store Plumbline's own per-issue data (discipline, ball-in-court, due date) in Forge SQL or issue entity properties, **not** in new custom fields. Creating custom fields needs admin-level scopes and breaks on other sites. Verify the entity-property and indexing options in the docs.

### 11.3 Setup wizard (Settings tab), 6 short steps

1. **Pick the Jira project(s)** and the issue type that means "RFI".
2. **Map fields:** question text, discipline, drawing sheet, location. Offer "read from description" as the default so it works with no custom fields.
3. **Pick Confluence spaces** (and an optional label) that hold the spec book. Show a count of pages found.
4. **Reply mode:** JSM public comment or Jira comment. Auto-detect from the project type and show what was chosen.
5. **Rules:** response days, holidays, precedence order, disciplines, discipline to reviewer group.
6. **Index now:** run the spec ingestion job and show progress.

Then a **Health check** panel with green or red rows: project found, issue type found, space readable, pages indexed, scopes granted, graph query reachable, LLM reachable, reply mode valid. Each red row says how to fix it.

A "Use sample preset" button fills steps 1 to 5 for the demo. A real user fills them in, and nothing else changes.

### 11.4 Spec ingestion for real spaces

- Queue job: page through all pages in the selected spaces; chunk and store with page id and version; handle pagination and rate limits; show progress.
- Re-index on page change (Confluence page created and updated triggers; verify trigger keys in the docs) so citations track the latest version.
- A citation always stores the page version it used. If the page has since changed, the panel shows "source updated since this draft".
- Large spaces: set a page cap and say so in the UI instead of timing out silently.

### 11.5 Permissions and privacy for real data

- Read as the user. If the user cannot read a source, show "restricted source" and exclude it, never leak its text.
- Everything stays on Atlassian: no external APIs. State this in the write-up only if it is true after your final audit.
- Budget caps per site: drafts per day and tokens per draft, configurable.

### 11.6 Robust against messy real RFIs

- Missing fields never crash: the checklist reports what was not found.
- The unit verifier supports the configured units and decimal commas, and flags unknown units rather than ignoring them.
- If retrieval is weak, the draft says "insufficient evidence" and lists what to check.
- The disciplines list is editable, with an "Other" fallback.

### 11.7 Generalization test (acceptance, do before the video)

1. Create **Project B** with a different key, issue type named "Request for Information", and no custom fields.
2. Create **Space B** with differently structured spec pages.
3. Use the wizard to point Plumbline at B. Do not change code.
4. Create an RFI in B and run the full flow: analyze, cite, route, approve, reply.
5. Confirm the RFI Log shows both projects separately and Remove sample leaves B untouched.

If this passes, say so in the write-up. If it fails, list what is still sample-specific.

### 11.8 Effort and cuts

Allow about 1.5 to 2 extra days. If short on time, keep: the config object, a 4-step wizard (project, issue type, space, reply mode), the health check and the generalization test. Cut: multiple projects, custom units, label filters, re-index triggers (use a manual "Re-index" button).

### 11.9 Add to the agent briefs

- Agent 1 (Seeder): make the seeder write config only through the same functions the wizard uses.
- Agent 3 (Pipeline): all lookups read from `config`; no literals.
- Agent 4 (UI): build the wizard, health check and Re-index button.
- Agent 5 (Platform): list every scope with a one-line reason for the judge instructions.
