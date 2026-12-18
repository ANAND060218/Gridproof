import api, { assumeTrustedRoute, route } from '@forge/api';

export const MAX_SPEC_PAGES = 100;

function nextConfluencePath(next) {
  if (!next) {
    return null;
  }
  const parsed = new URL(next, 'https://confluence.invalid');
  if (parsed.hostname !== 'confluence.invalid' && !parsed.hostname.endsWith('.atlassian.net')) {
    throw new Error('Confluence pagination returned an unexpected host.');
  }
  if (!parsed.pathname.startsWith('/wiki/api/v2/')) {
    throw new Error('Confluence pagination returned an unexpected API path.');
  }
  return `${parsed.pathname}${parsed.search}`;
}

export async function listConfluencePagesInSpace(spaceId, userId, maxPages = MAX_SPEC_PAGES) {
  if (!spaceId || typeof userId !== 'string' || !userId.trim()) {
    throw new Error('A Confluence space and signed-in user are required to list specification pages.');
  }
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > MAX_SPEC_PAGES) {
    throw new Error(`The Confluence page limit must be between 1 and ${MAX_SPEC_PAGES}.`);
  }

  const pages = [];
  let path = route`/wiki/api/v2/spaces/${spaceId}/pages?limit=25&body-format=atlas_doc_format`;
  let next = null;
  do {
    const response = await api.asUser(userId).requestConfluence(path);
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Listing Confluence pages in space ${spaceId} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
    }

    const pageList = await response.json();
    if (!Array.isArray(pageList.results)) {
      throw new Error(`Listing Confluence pages in space ${spaceId} returned an unexpected response.`);
    }
    pages.push(...pageList.results.slice(0, maxPages - pages.length));
    next = nextConfluencePath(pageList._links?.next);
    path = next ? assumeTrustedRoute(next) : null;
  } while (path && pages.length < maxPages);

  return { pages, incomplete: Boolean(next) };
}
