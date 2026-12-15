import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { ensureRfiSchema, listAllCitations, listApprovedRulings } from '../services/rfiStore';

const resolver = new Resolver();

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
      currentVersion: null,
    };
  }

  await ensureRfiSchema();
  const [citations, rulings] = await Promise.all([
    listAllCitations(100),
    listApprovedRulings(50),
  ]);

  let currentVersion = null;
  if (userId) {
    try {
      const response = await api.asUser(userId).requestConfluence(
        route`/wiki/api/v2/pages/${pageId}`,
      );
      if (response.ok) {
        const page = await response.json();
        currentVersion = page?.version?.number ?? null;
      }
    } catch {
      currentVersion = null;
    }
  }

  const pageCitations = citations.filter((c) => String(c.pageId) === pageId);
  const citingRfiKeys = [...new Set(pageCitations.map((c) => c.issueKey).filter(Boolean))];
  const pageRulings = rulings.filter((r) => String(r.sourcePageId ?? '') === pageId);
  const staleRulingCount = currentVersion
    ? pageRulings.filter((r) => Number(r.sourceVersion ?? 0) > 0 && Number(r.sourceVersion) < Number(currentVersion)).length
    : 0;

  return {
    pageId,
    currentVersion,
    citingRfiKeys,
    citationCount: citingRfiKeys.length,
    rulingCount: pageRulings.length,
    staleRulingCount,
  };
});

export const handler = resolver.getDefinitions();
