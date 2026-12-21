# gridproof Architecture

All code runs **100% on Atlassian** (`nodejs24.x`, `arm64`, UI Kit `render: native`, Forge SQL, `@forge/events`, zero `permissions.external` egress).

```mermaid
flowchart TB
  subgraph AtlassianUI["Atlassian Surfaces (UI Kit render: native)"]
    Panel["jira:issuePanel<br/>gridproof Sign-Off Desk"]
    Global["jira:globalPage<br/>RFI Log, Spec Hotspots & Setup Wizard"]
    Byline["confluence:contentBylineItem<br/>Spec Citations & Stale Ruling Alert"]
  end

  subgraph AsyncPipeline["Event Queue & Scheduled Jobs (@forge/events)"]
    Trigger["avi:jira:created:issue"] --> Queue["rfi-analysis-queue"]
    Queue --> Consumer["rfiAnalysisConsumer.js<br/>(asUser impersonation)"]
    Cron["scheduledTrigger (daily)"] --> Reminder["dueSoonReminder.js"]
  end

  subgraph PureEngines["Pure-JS Engines (No Forge Imports)"]
    Analysis["rfiAnalysisEngine.js"]
    Chunker["specChunker.js"]
    Precedence["precedenceEngine.js"]
    Verifier["citationVerifier.js"]
    Discrepancy["discrepancyEngine.js"]
    Clock["contractClock.js"]
    Docs["pdfExtractor.js & docxExtractor.js"]
  end

  subgraph StorageAndGraph["Storage, Access Control & Context"]
    SQL["Forge SQL (main)<br/>rfi_records, citations, clock_events, spec_chunks, approved_rulings, app_settings, llm_usage"]
    Prop["Jira Issue Property (plumbline-analysis)<br/>Compact metadata only (no excerpts)"]
    Access["confluenceAccess.js<br/>Read-time asUser() redaction"]
    TWG["Teamwork Graph API<br/>reviewerRouter.js & teamworkGraphContext.js (JQL fallback)"]
  end

> **Backward compatibility:** Internal storage and resolver identifiers (`plumbline-analysis`, `plumbline_config`, `plumbline.approval`, `plumbline-rfi`/`plumbline-sample` labels, and `savePlumblineSettings`) are intentionally preserved so existing site records are never orphaned.

  subgraph RovoMCP["Rovo Agent & External MCP (11 Tools)"]
    Rovo["rovo:agent + rovo:skill + rovo:mcp"]
    Handler["src/rovo-rfi.js"]
  end

  Panel --> Consumer
  Global --> SQL
  Byline --> SQL
  Consumer --> PureEngines
  Consumer --> Docs
  Consumer --> TWG
  Consumer --> SQL
  Consumer --> Prop
  Panel --> Access
  Handler --> Access
  Rovo --> Handler
```

## Manifest Modules
- **UI Kit:** `jira:globalPage`, `jira:issuePanel`, `confluence:contentBylineItem`
- **Storage & AI:** `sql` (`engine: mysql`), `llm` (`model: [claude]`, opt-in)
- **Automation:** `trigger` (`avi:jira:created:issue`, `avi:confluence:updated:page`, `avi:forge:installed:app`, `avi:forge:upgraded:app`), `consumer` (`rfi-analysis-queue`, `schema-migration-queue`), `scheduledTrigger` (`interval: day`)
- **Rovo & MCP:** `rovo:agent`, `rovo:skill`, `rovo:mcp`, 11 `action` modules

## Verification and publication

Jira preview, the Rovo and MCP draft check, and first-time publication call `verifyReply` with accessible citations. The verifier checks explicit markers, supported facts, replacement direction and location. A configured unit list extends the built-in set. The preview identifies the measurements checked. Missing or unreadable evidence requires review.

The approval claim stores the reviewer account, exact reply, publication mode, original outcome, reasons and any human override before Jira receives a comment. A retry checks that identity, mode and text, then reconciles comment properties using the saved publication ID. Legacy claims missing reviewer identity require administrator review.

The Confluence byline compares each accessible older ruling against its pinned section snapshot when available. When a snapshot is unavailable or no unique current section exists, the byline requests manual review. An unchanged section can still be affected by a change elsewhere in the project.
