# Plumbline agent briefs

Context for every agent: read `docs/PLUMBLINE_BUILD_SPEC.md` first. It overrides the older research doc (no assignable agent, no containers). Check every manifest key, scope and API call against current Forge docs before writing it. Change only the files named in your brief. Run `npm test`, `forge lint` and `forge deploy` after each change, and report exactly what you ran and what you saw. Do not report "verified" without evidence (a screenshot description or a command output).

## Brief 1: Fix the verification gaps (do first)

Goal: remove the problems found in the last browser report.

1. **Bot filtering.** Reviewer candidates must exclude automation and app accounts (account type not "atlassian", or names/ids matching a configurable ignore list). If no human candidate exists, show "no eligible reviewer found" and let the coordinator pick manually. Never auto-assign a bot.
2. **Honest labels.** The routing button must say which source produced the result: "Teamwork Graph" only when a graph read actually returned data, otherwise "Jira history (graph returned no data)". Show the source on screen.
3. **Server-side approval.** In the resolver, check that the calling account id equals the assigned reviewer's account id. Return a clear error otherwise. Add a Jest test with a non-reviewer id.
4. **Public reply.** Post the official answer so the requester can see it. For a JSM project use the Service Desk request-comment API with `public: true` (verify in docs). For a plain Jira project use the documented public-comment mechanism or the "Official answer" field. Add an internal audit comment with citations. Report which mode was used.
5. **Spec-less failure.** When no accessible spec page exists, show a clear panel: what was searched (spaces), why nothing was found, and a link to Settings. Do not produce a confident draft.
6. **Seed realism.** The seeder assigns answered historical RFIs to at least two real accounts when available, otherwise to the installing user, with a note. Create at least 15 historical RFIs across 3 disciplines, with spread-out dates, some overdue and some awaiting review, so the log is not thin.

Done when: Jest tests cover items 1 and 3; the log shows a realistic history; the routing label reflects the real source.

## Brief 2: Evidence stack view (panel)

Goal: a 10-second visual that shows which source governs.

- In the issue panel, add an Evidence section listing every source found for the question: type (change order, addendum, spec, drawing note, earlier RFI), reference (e.g. CO-04, spec 03 30 00-2.4), version or date, and the extracted value.
- Highlight the governing source with a lozenge. Show overridden sources with strikethrough and a muted style.
- Under the list, one line from the precedence engine: "CO-04 (approved change order) overrides spec 03 30 00 because it is higher in the configured order."
- Each row links to the exact page version or issue.
- Sources the user cannot read appear as "restricted source" with no text.

Files: UI component plus a small selector that maps the existing evidence/precedence output to rows. Do not change the precedence engine's signature.

Done when: the seeded RFI shows at least three sources with one governing, one overridden and one restricted example (use a restricted page in the seeder only if easy; otherwise unit-test the rendering).

## Brief 3: Discrepancy panel

Goal: show conflicting values side by side.

- Extract numeric values with units from each source in the evidence list (use the same unit rules as the verifier). Group by what they describe (same section or same drawing/grid reference).
- If two or more different values exist for the same item, show a compact table: source, value, version/date, governing? A one-line explanation says which value governs and why.
- If values cannot be matched with confidence, show nothing rather than guessing.
- Unit conversions only between configured units; show both the original and the converted value.

Done when: the seeded slab question shows three values (spec, drawing note, change order) with the right one marked governing, and Jest covers matching, no-match and unit-conversion cases.

## Brief 4: Similar RFI reuse

Goal: learn from human-approved rulings only.

- When an answer is approved, store the question text, discipline, governing source and final text as an approved ruling (this already exists as `approved_clarifications`; confirm its fields).
- On a new RFI, find similar approved rulings by section number, drawing/grid reference and keyword overlap. Show up to 3 with date, approver and a "review before reusing" note.
- Never reuse a ruling automatically in a draft. It is a suggestion the reviewer can open or dismiss.
- Exclude rulings whose cited source version has since changed, or mark them "source updated since this ruling".

Done when: approving CLSD-17 then creating a similar RFI shows the earlier ruling with the right warnings, and tests cover the stale-source case.

## Brief 5: Real Rovo actions, MCP tools and skill.md

Goal: replace the spike tools and prove the bonuses.

- Actions (read-only, fast, small output): `search_rfis(query)`, `get_rfi_context(issueKey)`, `rfi_log_status(filter)`, `draft_rfi_answer(issueKey)` (cached draft or `{jobId, status}`; never waits for the LLM).
- Expose the same actions through `rovo:mcp`. Keep the tool names within platform limits.
- Rovo agent prompt: answer only from tool results; cite RFI keys; say when data may be incomplete; never claim to have sent an official answer.
- Add `skill.md` in the repo root with tool names, example prompts, and the admin enable steps (Atlassian Administration > Apps > Sites > your site > Connected apps > Plumbline > Tools).
- Handle the platform's consent behavior: if a tool returns an authentication or consent error from an external client, return a clear message.

Done when: one question works in Rovo chat and one external MCP client returns the same data; response time per tool is logged and under about 10 seconds.

## Brief 6: Genuine Teamwork Graph read

Goal: at least one real graph read visible in the product.

- Use the curated assigned-work query for reviewer workload. Make sure the required scopes are in the manifest and listed for the judge instructions.
- Show a small "Workload (Teamwork Graph)" line per candidate with the count.
- On an empty or failed result, show "may be incomplete" and fall back to Jira with the label from Brief 1.
- Log whether each call used the graph or the fallback.

Done when: with at least one assigned open item for a human candidate, the panel shows a count labeled as coming from the graph.

## Brief 7: Release, fresh install and recording

Goal: what judges will actually use.

- `forge deploy -e production`, then `forge install -e production` (and `--upgrade` for Confluence) on the dev site.
- Create the sharing link (Developer console > Distribution > Sharing, not "within organization").
- Install from a **second Atlassian account** on a fresh site. Run: Load sample, analyze, route, approve, public reply, log, Rovo chat, MCP.
- Test with a non-contributor account.
- Write the scopes list with a one-line reason each.
- Report every failure with the exact error text.

### Human verification checklist (you do this, with screen recording)
- Sign in as the requester on the portal and confirm the official reply is visible.
- Try to approve as a non-reviewer and confirm it is refused.
- Confirm the routing label matches the real source.
- Open the log and confirm it looks realistic.
- Ask Rovo about an RFI; ask again from an external MCP client.
- Watch the draft: every sentence has a citation; flagged items are visible.
- Fresh-site install from the sharing link works without extra steps beyond the judge instructions.
- Note tokens per RFI from the logs; write the real number down.

### Order

Brief 1 and Brief 7 steps 1 to 3 first (today). Then 5 and 6. Then 2, then 3, then 4. Cut Brief 4 before Brief 2.
