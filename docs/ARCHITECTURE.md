# gridproof Architecture

gridproof runs entirely on **Atlassian Forge** (`nodejs24.x`, `Runs on Atlassian` eligible) with zero external servers or third-party APIs.

## Manifest Modules
- **`sql` (`main`, MySQL)**: `rfi_records`, `citations`, `clock_events`, `approved_clarifications`, `approved_rulings`, `seeded_resources`, `app_settings`, `spec_chunks`.
- **`jira:issuePanel` (`jira-issue-panel`)**: Native UI Kit panel (`src/frontend/main-ui-kit/jira-issue-panel.jsx` -> `src/resolvers/jira-issue-panel.js`).
- **`jira:globalPage` (`jira-global-page`)**: Native UI Kit 3-tab RFI Log, Spec Hotspots, and Setup Wizard (`src/frontend/main-ui-kit/jira-global-page.jsx` -> `src/resolvers/jira-global-page.js`).
- **`trigger` + `consumer`**: `avi:jira:created:issue` -> `@forge/events` queue (`rfi-analysis-queue` -> `rfiAnalysisConsumer.js`); `avi:forge:installed:app` / `upgraded` -> `schema-migration-queue`.
- **`scheduledTrigger` (`due-soon-reminder-trigger`)**: Daily check (`interval: day`) for open RFIs due within 1 business day (`dueSoonReminder.js`).
- **`rovo:agent` (`rfi-desk-agent`) + `rovo:skill` (`rfi-desk-skill`) + `rovo:mcp` (`rovo-mcp`)**: Four read-only GET actions (`search-rfis`, `get-rfi-context`, `draft-rfi-answer`, `rfi-log-status`) in `src/rovo-rfi.js`.

## Data Flow

```mermaid
flowchart TD
  JiraCreate["Jira Issue Created (avi:jira:created:issue)"] --> Queue["@forge/events: rfi-analysis-queue"]
  IssuePanel["Jira Issue Panel (UI Kit)"] -->|"Analyze / Clarify"| Queue
  Queue --> Consumer["rfiAnalysisConsumer.js"]
  Consumer -->|"Pure Engine"| Engine["rfiAnalysisEngine.js (Discipline, Urgency, Missing Info)"]
  Engine -->|"Missing Info"| Hold["Pause Contract Clock + Awaiting Clarification"]
  Engine -->|"Complete"| Evidence["rfiEvidence.js (Confluence v2 + Jira CO)"]
  Evidence --> Precedence["precedenceEngine.js & discrepancyEngine.js"]
  Precedence --> Verifier["citationVerifier.js + llmDrafter.js (Extractive Fallback)"]
  Verifier --> Router["reviewerRouter.js (Teamwork Graph + Jira Fallback)"]
  Router --> Storage["Forge SQL + Jira Property (plumbline-analysis)"]
  Storage --> IssuePanel
  IssuePanel -->|"Approve & Publish (Reviewer Only)"| Publish["Public Jira/JSM Comment + Internal Audit Comment + Close Clock"]
  Publish --> Precedents["approved_rulings (Similar RFI Reuse)"]
  Storage --> GlobalPage["Global Page: RFI Log, Spec Hotspots, CSV Export"]
  Storage --> RovoMCP["Rovo Agent & rovo:mcp (Read-Only Tools)"]
  Sched["scheduledTrigger (daily)"] --> Reminder["dueSoonReminder.js"]
```
