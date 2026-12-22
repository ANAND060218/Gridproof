# Gridproof

**Apps for Specialized Industries · Construction**

Gridproof checks construction RFI replies against location-specific change orders and versioned specifications in Jira, then records the engineer’s decision in Confluence.

## Inspiration

A crew preparing a slab pour can have three plausible answers in hand. A drawing calls for 200 mm, the specification says 225 mm and a change order requires 250 mm in one room. Finding all three numbers still leaves the engineer with the hard part. Which requirement applies here?

## What we built

Gridproof asks for the missing location, tracks the response deadline and shows the evidence behind the proposed answer. A reviewer can test an edit, inspect the conflict, sign the reply and export an audit report. When a specification changes, the Confluence byline helps engineers find rulings to revisit.

## How it works

Forge UI Kit embeds the decision in Jira and the revision check in Confluence. Forge SQL stores pinned evidence, rulings and clock events. Forge queues run analysis. Jira Service Management supports customer replies and internal audit notes. Teamwork Graph adds workload context to reviewer suggestions. Rovo and MCP expose evidence and verification tools. Official publication stays in Jira with the assigned reviewer.

## What we learned

An order can contain both the old and new requirement. Matching a number to a document misses reversed instructions. We added directional checks and tested the same question at two grids. Another challenge was Jira workflow variation. A cancelled issue can belong to the Done category, so sample setup now selects a configured approval status.

## Next steps

Validate on independently reviewed projects and measure retrieval and drafting time. Scanned drawings and CAD geometry still require manual inspection.

[Demo video](https://youtu.be/M-jWn5LLbLM) · [Install and test](JUDGE_INSTRUCTIONS.md) · [Evaluation](EVALUATION.md) · [Source](https://github.com/ANAND060218/Gridproof)

Forge app ID `d2247687-40a4-4e48-aed6-b73d2453d374`
