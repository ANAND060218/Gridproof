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

export async function redactInaccessibleConfluenceData({
  analysis = null,
  citations = [],
  checkPageAccess = defaultCheckPageAccess,
} = {}) {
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

  if (analysis.specPageId && accessMap.get(String(analysis.specPageId)) === false && typeof analysis.draft === 'string') {
    redactedAnalysis.draft = 'Restricted source: you do not have Confluence permission to view the cited specification page.';
  }

  return {
    analysis: redactedAnalysis,
    citations: redactedCitations,
    restrictedPageIds,
  };
}
