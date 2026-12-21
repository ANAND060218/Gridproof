import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { ensureRfiSchema, listAllCitations, listApprovedRulings } from '../services/rfiStore';
import { enqueueIssueAnalysis } from '../services/rfiAnalysisQueue';

import { chunkSpecPage } from '../services/specChunker';
import { compareRuling } from '../services/rulingImpact';

const resolver = new Resolver();

async function filterVisibleJiraKeys(keys, userId) {
  const uniqueKeys = [...new Set((keys ?? []).filter((k) => typeof k === 'string' && /^[A-Z][A-Z0-9_]+-\d+$/i.test(k)))];
  if (uniqueKeys.length === 0) {
    return { visibleKeys: [], restrictedCount: 0, incomplete: false };
  }
  if (!userId) {
    return { visibleKeys: [], restrictedCount: uniqueKeys.length, incomplete: true };
  }

  const visibleKeys = [];
  let restrictedCount = 0;
  let incomplete = false;

  for (let i = 0; i < uniqueKeys.length; i += 5) {
    const batch = uniqueKeys.slice(i, i + 5);
    const results = await Promise.all(
      batch.map(async (key) => {
        try {
          const response = await api.asUser(userId).requestJira(
            route`/rest/api/3/issue/${key}?fields=project`,
          );
          if (response.ok) {
            return { key, status: 'visible' };
          }
          if (response.status === 403 || response.status === 404) {
            return { key, status: 'restricted' };
          }
          return { key, status: 'error' };
        } catch {
          return { key, status: 'error' };
        }
      }),
    );
    for (const item of results) {
      if (item.status === 'visible') {
        visibleKeys.push(item.key);
      } else {
        restrictedCount += 1;
        if (item.status === 'error') {
          incomplete = true;
        }
      }
    }
  }

  return { visibleKeys, restrictedCount, incomplete };
}

resolver.define('getConfluenceSpecBylineData', async (req) => {
  const pageId = req?.context?.extension?.content?.id
    ? String(req.context.extension.content.id)
    : null;
  const userId = req?.context?.accountId;

  if (!pageId) {
    return {
      pageId: null,
      citingRfiKeys: [],
      citationCount: 0,
      rulingCount: 0,
      staleRulingCount: 0,
      restrictedRfiCount: 0,
      accessCheckIncomplete: false,
      currentVersion: null,
    };
  }

  await ensureRfiSchema();
  const [citations, rulings] = await Promise.all([
    listAllCitations(100),
    listApprovedRulings(50),
  ]);

  let currentVersion = null;
  let sections = [];
  if (userId) {
    try {
      const response = await api.asUser(userId).requestConfluence(
        route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`,
      );
      if (response.ok) {
        const page = await response.json();
        currentVersion = page?.version?.number ?? null;
        const body = page.body?.atlas_doc_format?.value;
        if (body && currentVersion && page.title) {
          sections = chunkSpecPage({ pageId, pageTitle: page.title, versionNumber: currentVersion, body });
        }
      }
    } catch {
      sections = [];
    }
  }

  const pageCitations = citations.filter((c) => String(c.pageId) === pageId);
  const allCitationKeys = [...new Set(pageCitations.map((c) => c.issueKey).filter(Boolean))];
  const pageRulings = rulings.filter((r) => String(r.sourcePageId ?? '') === pageId);
  const allKeys = [...new Set([...allCitationKeys, ...pageRulings.map((r) => r.issueKey).filter(Boolean)])];

  const { visibleKeys, restrictedCount, incomplete } = await filterVisibleJiraKeys(allKeys, userId);
  const visibleSet = new Set(visibleKeys);
  const visibleCitingKeys = allCitationKeys.filter((k) => visibleSet.has(k));
  const visibleRulings = pageRulings.filter((r) => visibleSet.has(r.issueKey));

  const staleRulingCount = currentVersion
    ? visibleRulings.filter((r) => Number(r.sourceVersion ?? 0) > 0 && Number(r.sourceVersion) < Number(currentVersion)).length
    : 0;

  return {
    pageId,
    currentVersion,
    citingRfiKeys: visibleCitingKeys,
    citationCount: visibleCitingKeys.length,
    rulingCount: visibleRulings.length,
    staleRulingCount,
    impacts: visibleRulings.filter(r => r.sourceVersion > 0 && r.sourceVersion < currentVersion)
      .map(r => compareRuling(r, pageCitations, sections)),
    restrictedRfiCount: restrictedCount,
    accessCheckIncomplete: incomplete,
  };
});

resolver.define('recheckAffectedRfis', async (req) => {
  const pageId = req?.context?.extension?.content?.id
    ? String(req.context.extension.content.id)
    : null;
  const userId = req?.context?.accountId;
  if (!pageId || !userId) {
    throw new Error('A signed-in Confluence/Jira user and page context are required to re-check RFIs.');
  }

  await ensureRfiSchema();
  const citations = await listAllCitations(100);
  const allCitationKeys = [...new Set(
    citations
      .filter((c) => String(c.pageId) === pageId)
      .map((c) => c.issueKey)
      .filter(Boolean),
  )];
  const { visibleKeys } = await filterVisibleJiraKeys(allCitationKeys, userId);

  const queuedKeys = [];
  let skippedCount = 0;
  for (const key of visibleKeys.slice(0, 25)) {
    const res = await enqueueIssueAnalysis(key, { force: true, userId });
    if (res?.queued) {
      queuedKeys.push(key);
    } else {
      skippedCount += 1;
    }
  }

  return {
    queuedCount: queuedKeys.length,
    skippedCount,
    queuedKeys,
  };
});

export const handler = resolver.getDefinitions();
