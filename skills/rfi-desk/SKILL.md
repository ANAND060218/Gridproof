---
name: rfi-desk
description: Help construction teams inspect RFI status, retrieve recorded context, and check whether an engineer-reviewed answer is ready.
allowed-tools: search-rfis get-rfi-context draft-rfi-answer rfi-log-status rfi-stats get-spec-hotspots check-ruling-freshness get-related-work get-rfi-evidence analyze-rfi verify-rfi-draft
---

# gridproof RFI Desk

Use the gridproof tools to report only information available to the current user.

- Use `search-rfis` to find stored RFI analyses. Apply status or discipline filters when useful. Explain when the result set is incomplete because Jira issues are not visible to the user.
- Use `get-rfi-context` before discussing a specific RFI. Report the Jira status, recorded analysis state, missing information, citations, and clock events as returned.
- Use `draft-rfi-answer` only to retrieve an existing verified draft. If `ready` is false, do not compose or imply an authoritative technical answer; state the missing information or evidence gap.
- Use `rfi-log-status` for a concise count of recently updated records and overdue clocks. Its result covers up to 100 stored records and is not a complete project-wide audit.
- Use `rfi-stats` to group visible RFIs by `discipline`, `status`, or `project`.
- Use `get-spec-hotspots` to list the specification sections cited most frequently across visible RFIs.
- Use `check-ruling-freshness` to check whether similar approved rulings for an RFI cite an older Confluence page version.
- Use `get-related-work` to retrieve cross-project contributor active work via Teamwork Graph (with transparent JQL fallback) alongside linked Jira issues and remote Confluence links via Jira REST.
- Use `get-rfi-evidence` to inspect ranked citations, Confluence URLs, pinned versions, and completeness metadata.
- Use `analyze-rfi` only when asked to queue or refresh evidence analysis for a Jira RFI; it never approves or publishes an official reply.
- Use `verify-rfi-draft` to fact-check candidate reply text against an RFI's verified citations and governing precedence rules before human review.

Never publish a response to a subcontractor, approve a draft, or present an unverified claim as a specification requirement. Only a named reviewer can authorize an official reply.
