import api, { route } from '@forge/api';
import { getRfiRecord, listCitations, listClockEvents } from './rfiStore';

// Keep internal Jira issue property key stable so existing RFI records are not orphaned.
const PROPERTY_KEY = 'plumbline-analysis';
const MAX_PROPERTY_BYTES = 32768;

async function readError(response, operation) {
  const details = await response.text();
  return new Error(`${operation} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
}

export async function getRfiProperty(issueKey, userId) {
  const response = await api.asUser(userId).requestJira(
    route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`,
  );
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw await readError(response, `Reading gridproof analysis for ${issueKey}`);
  }

  const property = await response.json();
  const value = property?.value?.schemaVersion === 1
    ? property.value
    : property?.value?.value;
  if (
    value?.schemaVersion !== 1
    || value.issueKey !== issueKey
    || typeof value.status !== 'string'
    || !value.analysis
  ) {
    const rawValue = property?.value;
    const shape = {
      responseKeys: Object.keys(property ?? {}),
      valueType: typeof rawValue,
      valueKeys: rawValue && typeof rawValue === 'object' ? Object.keys(rawValue) : [],
      schemaVersionType: typeof value?.schemaVersion,
    };
    throw new Error(`The gridproof analysis property for ${issueKey} has an unsupported or invalid format: ${JSON.stringify(shape)}.`);
  }
  const analysis = { ...value.analysis };
  if (typeof analysis.status === 'string' && analysis.status !== value.status) {
    analysis.status = value.status;
  }
  if (analysis.evidenceComplete && analysis.note) {
    analysis.note = null;
  }
  return { ...value, analysis };
}

function buildCompactPropertyAnalysis(analysis = {}) {
  return {
    status: analysis.status ?? null,
    discipline: analysis.discipline ?? null,
    urgency: analysis.urgency ?? null,
    impactFlags: analysis.impactFlags ?? null,
    evidenceComplete: Boolean(analysis.evidenceComplete),
    governingSource: analysis.governingSource ?? null,
    precedenceReason: analysis.precedenceReason ?? null,
    specPageId: analysis.specPageId ?? null,
    specPageTitle: analysis.specPageTitle ?? null,
    specPageVersion: analysis.specPageVersion ?? null,
    evidenceHash: analysis.evidenceHash ?? null,
    draftMode: analysis.draftMode ?? null,
    verifiedCount: analysis.verifiedCount ?? 0,
    flaggedCount: analysis.flaggedCount ?? 0,
    missingInformation: analysis.missingInformation ?? [],
    assignedReviewer: analysis.assignedReviewer ?? null,
    suggestedReviewer: analysis.suggestedReviewer
      ? {
          accountId: analysis.suggestedReviewer.accountId,
          displayName: analysis.suggestedReviewer.displayName,
          source: analysis.suggestedReviewer.source,
        }
      : null,
    approvedBy: analysis.approvedBy ?? null,
    approvedByName: analysis.approvedByName ?? null,
    approvedAt: analysis.approvedAt ?? null,
    replyMode: analysis.replyMode ?? null,
  };
}

function compactCitations(citations = []) {
  return citations.slice(0, 15).map((citation) => ({
    marker: citation.marker ?? citation.id ?? null,
    sourceType: citation.sourceType ?? 'confluence',
    pageId: citation.pageId ?? null,
    pageTitle: citation.pageTitle ?? null,
    versionNumber: citation.versionNumber ?? null,
    sectionNumber: citation.sectionNumber ?? null,
    issueKey: citation.issueKey ?? null,
    verified: Boolean(citation.verified),
  }));
}

export async function syncRfiProperty(issueKey, userId) {
  const record = await getRfiRecord(issueKey);
  if (!record) {
    return null;
  }

  const [citations, clockEvents] = await Promise.all([
    listCitations(issueKey),
    listClockEvents(issueKey),
  ]);

  // Never mirror Confluence excerpt text or full drafts into Jira issue properties;
  // excerpts stay in Forge SQL and are redacted per-user via confluenceAccess.js on read.
  const value = {
    schemaVersion: 1,
    issueKey,
    status: record.status,
    analysis: buildCompactPropertyAnalysis(record.analysis),
    citations: compactCitations(citations),
    clockEvents: clockEvents.slice(-20),
    updatedAt: record.updated_at,
  };
  let serializedValue = JSON.stringify(value);
  if (Buffer.byteLength(serializedValue, 'utf8') > MAX_PROPERTY_BYTES) {
    value.citations = value.citations.slice(0, 5);
    value.clockEvents = value.clockEvents.slice(-5);
    serializedValue = JSON.stringify(value);
  }
  if (Buffer.byteLength(serializedValue, 'utf8') > MAX_PROPERTY_BYTES) {
    throw new Error(`gridproof metadata property for ${issueKey} exceeds Jira's 32,768-byte limit.`);
  }

  const response = await api.asUser(userId).requestJira(
    route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`,
    {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: serializedValue,
    },
  );
  if (!response.ok) {
    throw await readError(response, `Writing gridproof analysis for ${issueKey}`);
  }
  return value;
}
