# gridproof — Judge Testing Instructions

## 1. Provision or Open an Atlassian Site
Use any Atlassian Cloud site with **Jira** (or Jira Service Management), **Confluence**, and **Rovo** enabled. **Organization Admin** permissions are required on the target site to consent to the Teamwork Graph scopes (`read:graph:issue:jira`, `read:graph:user:atlassian`).

## 2. Install & Approve All 10 Scopes
1. Install **gridproof** into Jira (and optionally Confluence) using the [Developer Console Sharing Link](https://developer.atlassian.com/console/install/d2247687-40a4-4e48-aed6-b73d2453d374?signature=AYABeIKZ0jhY%2BzKi9GX8rTDSyYQAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJxF7Gikt1DCl0Pa9dNch9wAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDMfMu6x6CYEDtkKEUgIBEIA7xneBgD61AEhUz3NfwudXgIQmL9TwtfpCroM%2Fa7TgZXn5Jcy0WUUov%2FF7dOULrV68Ftz%2FySYWvc2atsEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGrH91%2Fu%2FaoU22M8wDwNME9AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMFatGPvksHCOMbFJyAgEQgDslGGBdlIC3EifmtzyB%2Fb7iutUIvZvmfT8P7k0GZpE%2F2hi%2F6Ta5VHnYOeUVSpfziyAKEH7QqA7yny6dywAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEASrtXzLVDF7FSMnYT0Ix2ecAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy3NwHHarc47YUFaA8CARCAO6V7KqY9g25hFfHW%2B0JjfbMtT3MG4ukW8ks%2FrY7R%2BULFzEUYYPkwtpePzy0qN%2FUbxRDWP0KSayOMG0%2BcAgAAAAAMAAAQAAAAAAAAAAAAAAAAAEd187e1m%2Fc6g8N6dahzwWr%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJRquL8XRteR4WKtGFIOWCcBPKJcLdha1Fx9KhoOTsOy9wC1QGKw3HLrPuy1vsp1v5tj1btEw3IKlFvCveB7bhFGWE%3D&product=jira&product=confluence) (`app.compatibility` unifies Jira as required and Confluence as optional).
2. Approve the 10 requested scopes:
   - `read:graph:issue:jira` — Read contributor active work & workload via Teamwork Graph (`atlassianUserAssignedJiraWorkItems`, `asUser`); linked Jira issues and remote Confluence pages come from Jira REST.
   - `read:graph:user:atlassian` — Resolve reviewer account identities for Teamwork Graph queries.
   - `read:jira-user` (`allowImpersonation: true`) — Resolve project team members and exclude bot/app accounts.
   - `read:jira-work` (`allowImpersonation: true`) — Read Jira RFI issues, comments, attachments, projects, and compact `plumbline-analysis` metadata (internal `plumbline*` keys/labels are preserved for backward compatibility with existing site records).
   - `write:jira-work` (`allowImpersonation: true`) — Assign reviewers, post official/audit comments, transition sample issues, and write opt-in `duedate`/`Priority`.
   - `read:page:confluence` (`allowImpersonation: true`) — Read specification pages and enforce per-user page access checks on read.
   - `read:confluence-content.summary` — Required by `avi:confluence:updated:page` trigger to detect when tracked specification pages are updated.
   - `read:space:confluence` (`allowImpersonation: true`) — List Confluence specification spaces in Setup Wizard.
   - `write:page:confluence` (`allowImpersonation: true`) — Used by **Log Ruling to Confluence** (appends approved rulings to the `gridproof RFI Decision Register` page) and **Load Sample Project** (seeds v2 sample spec pages).
   - `delete:page:confluence` (`allowImpersonation: true`) — Used **only** by **Remove Sample** to delete seeded sample pages.

## 3. Configure & Load Sample Data
1. Open **Apps → gridproof RFI Desk → `Target Project & Sample`**.
2. Explicitly choose your **Target Jira Project** (Step 1) and **Target Confluence Spec Space** (Step 2).
3. In **Automation & AI**, confirm that Approved or Done is reachable on a new issue, directly or via In Progress, In Review or Pending. If your workflow uses a different approval status, enter its exact name and save. Never map a cancellation to approval. Click **Load Sample Project** (creates v2 Confluence specs, approved change order `CO-04`, 10 sample RFIs across 4 disciplines including answered RFIs, overdue `[RFI-17]`, and open `[RFI-7]`).
4. Click **Run Health Check** to verify green `OK` status across Jira, Confluence, Indexed Spec Chunks, and Teamwork Graph.

## 4. Reproduce the decision

1. Open the issue whose summary begins with `[RFI-7]`. Record its **actual Jira key** and the separate change order key. CO-04 is a title. Use the bracketed marker from the generated draft in every verification request.
2. Confirm the clarification pause. Submit `Level 3 Server Room, Grid B4`. Expect **250 mm** as the only governing slab value. Check the order status, scope and linked sources if the answer differs. Existing cancelled samples remain cancelled. Use a fresh sample in a sandbox or correct the sample workflow before testing.
3. Use **Verify Edit Now** with each sentence below. Replace `KEY` with the order marker, keeping one pair of brackets.

| Candidate | Expected |
|---|---|
| Use 250 mm instead of 225 mm at Grid B4 [KEY]. | Verified |
| Use 225 mm instead of 250 mm at Grid B4 [KEY]. | Conflict |
| Use 250 mm at Grid C2 [KEY]. | Conflict |
| Use 250 mm at Grid B4 [KEY] [FAKE-99]. | Conflict |
| Use 25 mm at Grid B4 [KEY]. | Conflict |

4. Before signing, update the clarification to `Level 3 Grid C2` and re-analyze. With no other change order, the **225 mm** specification governs. Restore B4 and wait for the 250 mm draft. Verify the full draft, assign yourself, then approve in the test project. Check the posted answer, audit comment, closed clock and PDF. Log the ruling to Confluence.
5. For revision impact, approve a sample firestopping RFI that cites section 07 84 00. Edit that section in the sample book from 2 hr to 3 hr and publish. Open the Gridproof byline. Inspect version links and affected decisions. A missing snapshot requires manual comparison. No approved reply changes automatically.

## 5. Check integrations

1. Ask the Gridproof Rovo agent to identify overdue RFIs, retrieve the evidence for the actual issue key, explain the governing order and suggest a reviewer. Confirm that publishing requires a human in Jira.
2. In **Atlassian Administration → Apps → Connected apps**, enable external MCP tool access for **gridproof** (Atlassian disables third-party Forge `rovo:mcp` tools by default per installation). Then connect an [external MCP client](../skill.md) (Claude, Cursor, or VS Code) using the MCP endpoint in `skill.md`, authorize the site, and run `get-rfi-context`, `get-rfi-evidence` (using the actual seeded Jira issue key to inspect returned citations and document versions), and `verify-rfi-draft` (copying the order marker from the draft and passing the reversed candidate above as `candidateText` to inspect the conflict). Generic Jira search alone does not demonstrate these tools.
3. Open **Context & Routing**. Compare Jira history, the Confluence editor and Teamwork Graph workload. If Graph is unavailable, look for the Jira fallback notice.
4. Click **Remove Sample** in `Target Project & Sample` to delete all seeded records.
