import api, { route } from '@forge/api';
import {
  ensureRfiSchema,
  getAppSettings,
  getRfiRecord,
  listAllCitations,
  listApprovedRulings,
  listCitations,
  listClockEvents,
  listRfiRecords,
} from './services/rfiStore';
import { normalizeConfig } from './services/configService';
import { normalizeClockEvents, summarizeContractClock } from './services/contractClock';
import { getRfiProperty } from './services/rfiProperty';
import { enqueueIssueAnalysis } from './services/rfiAnalysisQueue';
import { isRfiIssue } from './services/rfiAnalysisEngine';
import { redactInaccessibleConfluenceData } from './services/confluenceAccess';
import { getRelatedWorkForIssue } from './services/teamworkGraphContext';
import { findSupersededValueConflicts, verifyDraftCitations } from './services/citationVerifier';

const MAX_RESULTS = 25;
const MAX_SEARCH_CANDIDATES = 100;

async function searchRfiIssueCandidates() {
  let rawSettings = {};
  if (typeof getAppSettings === 'function') {
    try {
      rawSettings = (await getAppSettings()) ?? {};
    } catch {
      rawSettings = {};
    }
  }
  const settings = normalizeConfig(rawSettings);
  const projectFilter = settings.rfiProjects?.length
    ? `project in (${settings.rfiProjects.map((p) => `"${p}"`).join(', ')}) AND `
    : '';
  const labels = ['rfi', 'plumbline-rfi', 'plumbline-sample', settings.rfiLabel].filter(Boolean);
  const labelList = [...new Set(labels)].map((l) => `"${l}"`).join(', ');
  const issueTypesClause = settings.rfiIssueTypes?.length
    ? `issuetype in (${settings.rfiIssueTypes.map((t) => `"${t}"`).join(', ')}) OR `
    : '';
  const jql = `${projectFilter}(${issueTypesClause}labels in (${labelList}) OR summary ~ "RFI") ORDER BY updated DESC`;

  const collected = [];
  let nextPageToken = null;
  let truncated = false;
  for (let page = 0; page < 2; page += 1) {
    const tokenParam = nextPageToken ? `&nextPageToken=${encodeURIComponent(nextPageToken)}` : '';
    const response = await api.asUser().requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&maxResults=50${tokenParam}&fields=summary,project,status,assignee`,
    );
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Searching Jira RFI issues failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
    }
    const result = await response.json();
    if (!Array.isArray(result.issues)) {
      throw new Error('Searching Jira RFI issues returned an unexpected response.');
    }
    collected.push(...result.issues);
    nextPageToken = result.nextPageToken ?? null;
    if (!nextPageToken || result.isLast === true || collected.length >= MAX_SEARCH_CANDIDATES) {
      truncated = Boolean(nextPageToken && result.isLast !== true);
      break;
    }
  }
  return { issues: collected.slice(0, MAX_SEARCH_CANDIDATES), truncated };
}

async function getVisibleIssue(issueKey) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,project,status,assignee`,
  );
  if (response.status === 403 || response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Reading Jira issue ${issueKey} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }
  return response.json();
}

function formatRecord(record, issue) {
  return {
    issueKey: record.issue_key,
    summary: issue.fields?.summary ?? '',
    projectKey: issue.fields?.project?.key ?? null,
    jiraStatus: issue.fields?.status?.name ?? null,
    assignee: issue.fields?.assignee?.displayName ?? null,
    analysisStatus: record.status,
    discipline: record.analysis?.discipline ?? null,
    urgency: record.analysis?.urgency ?? null,
    missingInformation: record.analysis?.missingInformation ?? [],
    updatedAt: record.updated_at,
  };
}

async function fetchVisibleIssuesBatched(issueKeys) {
  const map = new Map();
  const uniqueKeys = [...new Set(issueKeys.filter(Boolean))];
  for (let i = 0; i < uniqueKeys.length; i += 50) {
    const batch = uniqueKeys.slice(i, i + 50);
    const jql = `key in (${batch.map((k) => `"${k}"`).join(', ')})`;
    let batchOk = false;
    try {
      const response = await api.asUser().requestJira(
        route`/rest/api/3/search/jql?jql=${jql}&maxResults=${batch.length}&fields=summary,project,status,assignee`,
      );
      if (response?.ok) {
        const result = await response.json();
        if (Array.isArray(result?.issues)) {
          batchOk = true;
          for (const issue of result.issues) {
            if (issue?.key) {
              map.set(issue.key, issue);
            }
          }
        }
      }
    } catch {
      batchOk = false;
    }
    if (!batchOk) {
      const fallback = await Promise.all(batch.map(async (key) => ({
        issueKey: key,
        issue: await getVisibleIssue(key),
      })));
      for (const { issueKey, issue } of fallback) {
        if (issue) {
          map.set(issueKey, issue);
        }
      }
    }
  }
  return map;
}

async function findVisibleRfiRecords() {
  const storedRecords = await listRfiRecords(100);
  const storedByKey = new Map(storedRecords.map((record) => [record.issue_key, record]));
  const issueByKey = await fetchVisibleIssuesBatched(storedRecords.map((record) => record.issue_key));
  const searchResult = await searchRfiIssueCandidates();
  const candidateIssues = Array.isArray(searchResult) ? searchResult : searchResult.issues;
  const searchTruncated = Array.isArray(searchResult) ? false : Boolean(searchResult.truncated);
  for (const issue of candidateIssues) {
    if (issue?.key && issue.fields) {
      issueByKey.set(issue.key, issue);
    }
  }

  const entries = await Promise.all([...issueByKey.entries()].map(async ([issueKey, issue]) => {
    const sqlRecord = storedByKey.get(issueKey) ?? await getRfiRecord(issueKey);
    if (sqlRecord) {
      return { record: sqlRecord, issue, clockEvents: await listClockEvents(issueKey) };
    }
    const property = await getRfiProperty(issueKey);
    const record = property
      ? {
          issue_key: issueKey,
          status: property.status,
          analysis: property.analysis,
          updated_at: property.updatedAt,
        }
      : null;
    return record ? { record, issue, clockEvents: property?.clockEvents ?? await listClockEvents(issueKey) } : null;
  }));
  const visible = entries.filter(Boolean);
  const visibleStoredCount = storedRecords.filter((record) => issueByKey.has(record.issue_key)).length;
  return {
    entries: visible,
    inaccessibleCount: storedRecords.length - visibleStoredCount,
    truncated: searchTruncated || storedRecords.length >= 100,
  };
}

async function getVisibleRfiContext(issueKey) {
  if (typeof issueKey !== 'string' || !/^[A-Z][A-Z0-9_]{1,14}-\d+$/i.test(issueKey)) {
    throw new Error('Provide a valid Jira issue key, such as RFI-7.');
  }

  await ensureRfiSchema();
  const issue = await getVisibleIssue(issueKey);
  if (!issue) {
    throw new Error(`You cannot access Jira issue ${issueKey}; no RFI data was returned.`);
  }

  const property = await getRfiProperty(issueKey);
  const hasFullProperty = Boolean(
    property
    && (typeof property.analysis?.draft === 'string'
      || !['awaiting_review', 'publishing', 'replied'].includes(property.status)),
  );
  const rawStored = hasFullProperty
    ? null
    : await Promise.all([
        getRfiRecord(issueKey),
        listCitations(issueKey),
        listClockEvents(issueKey),
      ]);
  const useSql = Boolean(rawStored?.[0]);
  const rawRecord = useSql
    ? rawStored[0]
    : property
      ? {
          issue_key: issueKey,
          status: property.status,
          analysis: property.analysis,
          updated_at: property.updatedAt,
        }
      : null;
  const rawCitations = useSql ? rawStored[1] : (property?.citations ?? []);
  const clockEvents = useSql ? rawStored[2] : (property?.clockEvents ?? []);
  const filtered = rawRecord?.analysis
    ? await redactInaccessibleConfluenceData({ analysis: rawRecord.analysis, citations: rawCitations })
    : { analysis: rawRecord?.analysis ?? null, citations: rawCitations };
  const record = rawRecord ? { ...rawRecord, analysis: filtered.analysis } : null;
  const citations = filtered.citations;
  return {
    issue: {
      issueKey,
      summary: issue.fields?.summary ?? '',
      projectKey: issue.fields?.project?.key ?? null,
      status: issue.fields?.status?.name ?? null,
      assignee: issue.fields?.assignee?.displayName ?? null,
    },
    record,
    citations,
    clockEvents,
    analysisState: record?.status ?? 'not_analyzed',
    note: record ? null : 'Not yet analyzed — run Analyze RFI.',
  };
}

async function withTelemetry(toolName, fn) {
  const startedAt = Date.now();
  try {
    const result = await fn();
    const durationMs = Date.now() - startedAt;
    console.log(`[gridproof MCP] ${toolName} completed in ${durationMs}ms`);
    return result;
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    console.log(`[gridproof MCP] ${toolName} failed in ${durationMs}ms: ${error.message}`);
    if (/401|403|consent|unauthorized|forbidden/i.test(error.message ?? '')) {
      throw new Error(
        `gridproof tool "${toolName}" requires user consent or Jira/Confluence access. Check Atlassian Administration -> Connected apps -> gridproof -> Tools and re-authorize.`,
      );
    }
    throw error;
  }
}

export async function searchRfis(payload = {}) {
  return withTelemetry('search-rfis', async () => {
    const { status, discipline } = payload;
    if (status !== undefined && typeof status !== 'string') {
      throw new Error('The status filter must be a string.');
    }
    if (discipline !== undefined && typeof discipline !== 'string') {
      throw new Error('The discipline filter must be a string.');
    }

    await ensureRfiSchema();
    const { entries, inaccessibleCount } = await findVisibleRfiRecords();
    const items = entries.filter(({ record }) =>
      (!status || record.status.toLowerCase().includes(status.toLowerCase()))
      && (!discipline || record.analysis?.discipline?.toLowerCase().includes(discipline.toLowerCase())),
    ).slice(0, MAX_RESULTS).map(({ record, issue }) => formatRecord(record, issue));

    return {
      items,
      inaccessibleCount,
      note: [
        inaccessibleCount > 0
          ? 'Some stored records were omitted because the current user cannot access those Jira issues.'
          : null,
        'Search checks up to 100 recent Jira candidates and returns at most 25 visible matches.',
      ].filter(Boolean).join(' '),
    };
  });
}

export async function getRfiContext(payload = {}) {
  return withTelemetry('get-rfi-context', () => getVisibleRfiContext(payload.issueKey));
}

export async function draftRfiAnswer(payload = {}) {
  return withTelemetry('draft-rfi-answer', async () => {
    const context = await getVisibleRfiContext(payload.issueKey);
    const analysis = context.record?.analysis;
    if (
      context.record?.status !== 'awaiting_review'
      || analysis?.evidenceComplete !== true
      || typeof analysis?.draft !== 'string'
      || analysis.draft.length === 0
    ) {
      return {
        issueKey: context.issue.issueKey,
        ready: false,
        status: context.record?.status ?? 'not_analyzed',
        missingInformation: analysis?.missingInformation ?? [],
        note: context.note
          ?? 'No verified draft is available. gridproof will not invent or publish an answer without evidence and reviewer approval.',
      };
    }

    return {
      issueKey: context.issue.issueKey,
      ready: true,
      draft: analysis.draft,
      citations: analysis.verifiedCitations?.length
        ? analysis.verifiedCitations
        : context.citations.filter((citation) => citation.verified),
      status: context.record.status,
    };
  });
}

export async function rfiLogStatus() {
  return withTelemetry('rfi-log-status', async () => {
    await ensureRfiSchema();
    const { entries, inaccessibleCount, truncated } = await findVisibleRfiRecords();
    const visible = entries;
    const statusCounts = {};
    let overdueCount = 0;

    for (const { record, clockEvents: events } of visible) {
      statusCounts[record.status] = (statusCounts[record.status] ?? 0) + 1;
      const start = events.find((event) => event.type === 'started');
      if (start?.details?.responseDays) {
        try {
          const clock = summarizeContractClock({
            events: normalizeClockEvents(events),
            responseDays: start.details.responseDays,
            holidays: start.details.holidays ?? [],
          });
          if (clock.overdue) {
            overdueCount += 1;
          }
        } catch {
          // Skip malformed clock entries rather than failing the summary
        }
      }
    }

    return {
      recordsConsidered: visible.length,
      statusCounts,
      overdueCount,
      inaccessibleCount,
      truncated: Boolean(truncated),
      note: truncated
        ? `Showing ${visible.length} RFI records; additional records were omitted due to the query cap (may be incomplete).`
        : `Counts cover ${visible.length} visible RFI records discovered from Jira and stored analysis.`,
    };
  });
}

export async function rfiStats(payload = {}) {
  return withTelemetry('rfi-stats', async () => {
    const groupBy = ['discipline', 'status', 'project'].includes(payload.groupBy)
      ? payload.groupBy
      : 'discipline';
    await ensureRfiSchema();
    const { entries, inaccessibleCount } = await findVisibleRfiRecords();
    const counts = new Map();
    for (const { record, issue } of entries) {
      const label = groupBy === 'status'
        ? record.status
        : groupBy === 'project'
          ? (issue.fields?.project?.key ?? 'unknown')
          : (record.analysis?.discipline ?? 'unclassified');
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return {
      groupBy,
      buckets: [...counts.entries()].map(([label, count]) => ({ label, count })),
      totalVisible: entries.length,
      inaccessibleCount,
      ...(inaccessibleCount > 0 ? { note: 'Some records were omitted; results may be incomplete.' } : {}),
    };
  });
}

export async function getSpecHotspots() {
  return withTelemetry('get-spec-hotspots', async () => {
    await ensureRfiSchema();
    const { entries, inaccessibleCount } = await findVisibleRfiRecords();
    const visibleKeys = new Set(entries.map(({ record }) => record.issue_key));
    const allCitations = await listAllCitations(100);
    const map = new Map();
    for (const citation of allCitations) {
      if (!visibleKeys.has(citation.issueKey)) {
        continue;
      }
      const key = `${citation.sectionNumber}::${citation.pageTitle}`;
      const cur = map.get(key) ?? {
        sectionNumber: citation.sectionNumber,
        pageTitle: citation.pageTitle,
        count: 0,
        issues: [],
      };
      cur.count += 1;
      if (!cur.issues.includes(citation.issueKey)) {
        cur.issues.push(citation.issueKey);
      }
      map.set(key, cur);
    }
    return {
      hotspots: [...map.values()].sort((a, b) => b.count - a.count).slice(0, 10),
      inaccessibleCount,
    };
  });
}

export async function checkRulingFreshness(payload = {}) {
  return withTelemetry('check-ruling-freshness', async () => {
    const context = await getVisibleRfiContext(payload.issueKey);
    const rulings = await listApprovedRulings(25);
    const specPageId = context.record?.analysis?.specPageId;
    const specVersion = context.record?.analysis?.specVersion;
    const matched = context.record?.analysis?.matchedPrecedents ?? [];
    const staleCount = matched.filter((p) => p.stale).length;
    return {
      issueKey: context.issue.issueKey,
      specPageId: specPageId ?? null,
      specVersion: specVersion ?? null,
      matchedPrecedentsCount: matched.length,
      staleCount,
      totalStoredRulings: rulings.length,
      note: staleCount > 0
        ? `${staleCount} similar approved ruling(s) cite an older specification version; review before reusing.`
        : 'No stale ruling conflicts detected for this RFI.',
    };
  });
}

export async function verifyRfiDraft(payload = {}) {
  return withTelemetry('verify-rfi-draft', async () => {
    const { issueKey, candidateText } = payload;
    if (typeof candidateText !== 'string' || !candidateText.trim()) {
      throw new Error('Provide non-empty candidateText to verify against the RFI citations.');
    }
    const context = await getVisibleRfiContext(issueKey);
    const analysis = context.record?.analysis;
    if (!analysis) {
      return {
        issueKey: context.issue.issueKey,
        verified: false,
        verifiedCount: 0,
        flaggedCount: 1,
        summary: 'No stored analysis exists for this RFI yet; run analyze-rfi first.',
        conflicts: [],
        unverifiedSentences: [],
      };
    }

    const config = normalizeConfig((await getAppSettings?.()) ?? {});
    const conflicts = findSupersededValueConflicts(candidateText, analysis.discrepancy, {
      units: config.units,
      decimalSeparator: config.decimalSeparator,
    });
    if (conflicts.length > 0) {
      return {
        issueKey: context.issue.issueKey,
        verified: false,
        verifiedCount: 0,
        flaggedCount: conflicts.length,
        summary: `Blocked: "${conflicts[0].overridden}" is superseded by governing "${conflicts[0].governing}".`,
        conflicts,
        unverifiedSentences: [],
      };
    }

    const precedentSources = (analysis.matchedPrecedents ?? [])
      .filter((p) => p && !p.stale && !p.restricted && p.issueKey && typeof p.answer === 'string' && p.answer.trim())
      .map((p) => ({
        marker: p.issueKey,
        sourceType: 'jira',
        issueKey: p.issueKey,
        title: `Approved Precedent ${p.issueKey}`,
        text: p.answer,
      }));

    const sources = [
      ...(analysis.verifiedCitations ?? []),
      ...(context.citations ?? []),
      ...precedentSources,
    ].filter((s) => s && !s.restricted && typeof s.text === 'string' && s.text.length > 0)
      .map((s) => ({
        ...s,
        marker: s.marker ?? s.id ?? `SPEC-${String(s.sectionNumber ?? '').replace(/\s+/g, '-')}`,
      }));

    if (sources.length === 0) {
      return {
        issueKey: context.issue.issueKey,
        verified: false,
        verifiedCount: 0,
        flaggedCount: 1,
        summary: 'No accessible verified citations are available to check this draft.',
        conflicts: [],
        unverifiedSentences: [],
      };
    }

    const check = verifyDraftCitations(candidateText, sources, {
      units: config.units,
      decimalSeparator: config.decimalSeparator,
    });
    return {
      issueKey: context.issue.issueKey,
      verified: check.verified,
      verifiedCount: check.verifiedCount,
      flaggedCount: check.flaggedCount,
      summary: check.verified
        ? `Verified: ${check.verifiedCount}/${check.verifiedCount} sentence(s) matched cited sources.`
        : `Blocked: ${check.unverifiedSentences.map((u) => u.reason).join(' ')}`,
      conflicts: [],
      unverifiedSentences: check.unverifiedSentences,
    };
  });
}

export async function analyzeRfi(payload = {}, context = {}) {
  return withTelemetry('analyze-rfi', async () => {
    const { issueKey, force = false } = payload;
    if (typeof issueKey !== 'string' || !/^[A-Z][A-Z0-9_]{1,14}-\d+$/i.test(issueKey)) {
      throw new Error('Provide a valid Jira issue key, such as CLSD-102.');
    }

    await ensureRfiSchema();
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,description,issuetype,project,labels`,
    );
    if (response.status === 403 || response.status === 404) {
      throw new Error(`You cannot access Jira issue ${issueKey}; analysis was not queued.`);
    }
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Reading Jira issue ${issueKey} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
    }

    const issue = await response.json();
    let rawSettings = {};
    if (typeof getAppSettings === 'function') {
      try {
        rawSettings = (await getAppSettings()) ?? {};
      } catch {
        rawSettings = {};
      }
    }
    const config = normalizeConfig(rawSettings);
    if (!isRfiIssue(issue, config)) {
      throw new Error(`Issue ${issueKey} does not match the configured RFI issue type, label, or summary rules.`);
    }

    const userId = context?.principal?.accountId ?? context?.accountId;
    if (!userId) {
      const meResponse = await api.asUser().requestJira(route`/rest/api/3/myself`);
      if (!meResponse.ok) {
        throw new Error('Could not determine the signed-in user identity to queue RFI analysis.');
      }
      const me = await meResponse.json();
      const result = await enqueueIssueAnalysis(issueKey, { force: Boolean(force), userId: me.accountId });
      return {
        ...result,
        note: result.queued
          ? 'Analysis queued as current user. Only the assigned human reviewer can approve and publish an official reply in Jira.'
          : `Analysis is already ${result.status}.`,
      };
    }

    const result = await enqueueIssueAnalysis(issueKey, { force: Boolean(force), userId });
    return {
      ...result,
      note: result.queued
        ? 'Analysis queued as current user. Only the assigned human reviewer can approve and publish an official reply in Jira.'
        : `Analysis is already ${result.status}.`,
    };
  });
}

export async function getRelatedWork(payload = {}, context = {}) {
  return withTelemetry('get-related-work', async () => {
    const issueKey = payload.issueKey;
    if (typeof issueKey !== 'string' || !/^[A-Z][A-Z0-9_]{1,14}-\d+$/i.test(issueKey)) {
      throw new Error('Provide a valid Jira issue key, such as RFI-7.');
    }
    const issue = await getVisibleIssue(issueKey);
    if (!issue) {
      throw new Error(`You cannot access Jira issue ${issueKey}; no related work was returned.`);
    }
    let userId = context?.principal?.accountId ?? context?.accountId ?? null;
    if (!userId) {
      const meResponse = await api.asUser().requestJira(route`/rest/api/3/myself`);
      if (meResponse.ok) {
        const me = await meResponse.json();
        userId = me?.accountId ?? null;
      }
    }
    return getRelatedWorkForIssue({
      issueKey,
      issueId: issue.id ?? null,
      cloudId: context?.cloudId ?? null,
      userId,
    });
  });
}

export async function getRfiEvidence(payload = {}) {
  return withTelemetry('get-rfi-evidence', async () => {
    const context = await getVisibleRfiContext(payload.issueKey);
    const analysis = context.record?.analysis;
    if (!analysis) {
      return {
        issueKey: context.issue.issueKey,
        status: 'not_analyzed',
        evidence: [],
        completeness: 'incomplete',
        limitations: 'RFI has not been analyzed yet.',
      };
    }
    const evidence = (analysis.evidenceRows ?? []).map((row, index) => ({
      rank: index + 1,
      marker: row.marker,
      sourceType: row.sourceType ?? null,
      type: row.type,
      reference: row.reference,
      version: row.version ?? row.versionOrDate ?? null,
      governing: Boolean(row.governing ?? row.isGoverning),
      restricted: Boolean(row.restricted),
      url: row.url ?? row.href ?? null,
      extractedValue: row.extractedValue,
    }));
    const hasRestricted = evidence.some((item) => item.restricted);
    return {
      issueKey: context.issue.issueKey,
      status: context.record.status,
      governingSource: analysis.governingSource ?? null,
      precedenceReason: analysis.precedenceReason ?? null,
      verifiedCount: analysis.verifiedCount ?? 0,
      flaggedCount: analysis.flaggedCount ?? 0,
      evidence,
      completeness: hasRestricted || (analysis.incompleteNotices?.length ?? 0) > 0 ? 'may_be_incomplete' : 'complete',
      limitations: [
        ...(analysis.incompleteNotices ?? []),
        'Drawing/CAD files are not parsed unless attached as vector PDFs.',
      ].join(' '),
    };
  });
}
