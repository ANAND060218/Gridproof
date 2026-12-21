import api, { route } from '@forge/api';

async function defaultCheckPageAccess(pageId) {
  if (!pageId) {
    return true;
  }
  try {
    const response = await api.asUser().requestConfluence(
      route`/wiki/api/v2/pages/${pageId}`,
    );
    return response.ok;
  } catch {
    return false;
  }
}

// Old analyses used a title as identity and could flag multiple values or
// pages as governing. Preserve the stored ruling and suppress unsafe badges.
function guardLegacyEvidence(analysis) {
  const rows = analysis?.evidenceRows ?? [];
  const values = analysis?.discrepancy?.rows ?? [];
  const duplicateAuthority = rows.filter(r => r.isGoverning).length > 1;
  const conflictingValues = values.filter(r => r.governing ?? r.isGoverning).length > 1;
  if (!duplicateAuthority && !conflictingValues) return analysis;
  return {
    ...analysis,
    evidenceComplete: false,
    discrepancy: null,
    governingSource: null,
    evidenceRows: rows.map(r => ({ ...r, isGoverning: false, isOverridden: false })),
    evidenceNote: 'This earlier analysis identifies more than one governing source or value. Re-analyze open RFIs and review published decisions manually.',
  };
}

export async function redactInaccessibleConfluenceData({
  analysis = null,
  citations = [],
  checkPageAccess = defaultCheckPageAccess,
} = {}) {
  analysis = guardLegacyEvidence(analysis);
  const pageIds = new Set();

  if (analysis?.specPageId) {
    pageIds.add(String(analysis.specPageId));
  }
  for (const c of analysis?.verifiedCitations ?? []) {
    if (c?.pageId && c?.sourceType !== 'jira') {
      pageIds.add(String(c.pageId));
    }
  }
  for (const row of analysis?.evidenceRows ?? []) {
    if (row?.pageId && row?.sourceType !== 'jira') {
      pageIds.add(String(row.pageId));
    }
  }
  for (const p of analysis?.matchedPrecedents ?? []) {
    if (p?.sourcePageId) {
      pageIds.add(String(p.sourcePageId));
    }
  }
  for (const c of citations ?? []) {
    if (c?.pageId && c?.sourceType !== 'jira') {
      pageIds.add(String(c.pageId));
    }
  }

  if (pageIds.size === 0) {
    return { analysis, citations, restrictedPageIds: [] };
  }

  const accessEntries = await Promise.all(
    [...pageIds].map(async (pageId) => [pageId, Boolean(await checkPageAccess(pageId))]),
  );
  const accessMap = new Map(accessEntries);
  const restrictedPageIds = [...accessMap.entries()]
    .filter(([, allowed]) => !allowed)
    .map(([pageId]) => pageId);

  if (restrictedPageIds.length === 0) {
    return { analysis, citations, restrictedPageIds: [] };
  }

  const isRestricted = (pageId, sourceType) => (
    sourceType !== 'jira' && pageId && accessMap.get(String(pageId)) === false
  );

  const redactedCitations = (citations ?? []).map((citation) => (
    isRestricted(citation?.pageId, citation?.sourceType)
      ? { ...citation, text: 'Restricted source', restricted: true }
      : citation
  ));

  if (!analysis) {
    return { analysis, citations: redactedCitations, restrictedPageIds };
  }

  const notices = [...(analysis.incompleteNotices ?? [])];
  const notice = 'Some Confluence specification excerpts are hidden because your account lacks page access (restricted source).';
  if (!notices.includes(notice)) {
    notices.push(notice);
  }

  const redactedAnalysis = {
    ...analysis,
    incompleteNotices: notices,
    discrepancy: null,
    verificationReasons: [],
    evidenceComplete: restrictedPageIds.includes(String(analysis.specPageId)) ? false : analysis.evidenceComplete,
    unverifiedSentences: [],
    overriddenSources: [],
    precedenceReason: null,
    verifiedCitations: (analysis.verifiedCitations ?? []).map((citation) => (
      isRestricted(citation?.pageId, citation?.sourceType)
        ? { ...citation, text: 'Restricted source', restricted: true }
        : citation
    )),
    evidenceRows: (analysis.evidenceRows ?? []).map((row) => (
      isRestricted(row?.pageId, row?.sourceType)
        ? { ...row, extractedValue: 'Restricted source', restricted: true }
        : row
    )),
    matchedPrecedents: (analysis.matchedPrecedents ?? []).map((item) => (
      isRestricted(item?.sourcePageId, 'confluence')
        ? { ...item, answer: 'Restricted source', restricted: true }
        : item
    )),
  };

  if (restrictedPageIds.includes(String(analysis.specPageId)) || analysis.verifiedCitations?.some(c => isRestricted(c.pageId, c.sourceType))) {
    redactedAnalysis.governingSource = null;
    redactedAnalysis.pendingOfficialReply = null;
    redactedAnalysis.draft = 'Restricted source: you do not have Confluence permission to view the cited specification page.';
  }

  return {
    analysis: redactedAnalysis,
    citations: redactedCitations,
    restrictedPageIds,
  };
}
