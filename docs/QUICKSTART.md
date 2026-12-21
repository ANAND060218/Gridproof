# gridproof — Team Quickstart

1. **Raise an RFI**: Create a Jira/JSM issue matching your configured RFI issue type/label or `[RFI-##]` summary prefix. gridproof queues analysis automatically.
2. **Clarify Missing Info**: If location (grid/room/level) or drawing sheet is missing, gridproof pauses the contract clock and asks in the **gridproof** issue panel. Submit the clarification to resume the clock.
3. **Review Evidence & Discrepancies**: Inspect the **Evidence Stack** (governing source vs superseded sources with strikethrough), **Detected Value Discrepancy** table, and **Similar Approved Rulings** (marked stale if the spec version changed).
4. **Assign & Approve**: Coordinators assign a suggested human reviewer (bot accounts are excluded). Only the assigned reviewer can edit the draft and click **Approve & Publish Official Reply**, which posts a public reply, logs an internal citation audit comment, closes the clock, and saves the ruling.
5. **Track & Audit**: Use **gridproof RFI Desk** (**RFI Log**, **Spec Hotspots** 4-chart analytics & **Create Design Task**), download the signed **Audit Report (.pdf)** from the issue panel, or ask **gridproof RFI Desk** in Rovo Chat.

Use the actual Jira issue and citation keys in [the verification walkthrough](JUDGE_INSTRUCTIONS.md). Resolve missing evidence, unreadable drawings and scope conflicts before signing. A human override requires a reason of at least ten characters. The original verification result stays in the audit record. Resume an interrupted publication as the same assigned reviewer with the saved text.
