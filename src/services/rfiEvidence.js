import api, { route } from '@forge/api';
import { chunkSpecPage } from './specChunker';
import { resolvePrecedence } from './precedenceEngine';
import { verifyDraftCitations, findSupersededValueConflicts } from './citationVerifier';
import { buildEvidenceRows } from './evidencePresenter';
import { analyzeDiscrepancies } from './discrepancyEngine';
import { draftWithLlmOrFallback } from './llmDrafter';
import { createForgeLlmClient } from './forgeLlmClient';
import { toPlainText } from './adfText';
import { readJiraIssue } from './jiraIssue';
import { listConfluencePagesInSpace, MAX_SPEC_PAGES } from './confluencePages';
import { getLlmUsageCount, incrementLlmUsage, listSpecChunks } from './rfiStore';

const STOP_WORDS = new Set([
  'about', 'after', 'against', 'and', 'are', 'but', 'can', 'does', 'for', 'from',
  'governs', 'into', 'level', 'next', 'of', 'our', 'please', 'says', 'shows',
  'spec', 'that', 'the', 'their', 'this', 'which', 'with', 'would',
]);

const CONSTRUCTION_SYNONYMS = {
  rebar: ['reinforcement', 'reinforcing', 'steel'],
  reinforcement: ['rebar', 'reinforcing'],
  reinforcing: ['rebar', 'reinforcement'],
  slab: ['deck', 'concrete', 'floor'],
  deck: ['slab', 'concrete'],
  sleeve: ['penetration', 'opening', 'conduit'],
  penetration: ['sleeve', 'opening', 'firestop'],
  opening: ['sleeve', 'penetration'],
  firestop: ['firestopping', 'sealant', 'rated', 'penetration'],
  firestopping: ['firestop', 'sealant', 'rated'],
  sealant: ['firestop', 'firestopping', 'caulk'],
  compressive: ['strength', 'mpa', 'psi', 'concrete'],
  strength: ['compressive', 'mpa', 'psi'],
  conduit: ['raceway', 'pipe', 'sleeve', 'electrical'],
  hvac: ['mechanical', 'duct', 'ductwork', 'damper'],
  mechanical: ['hvac', 'duct', 'piping', 'damper'],
  electrical: ['conduit', 'panelboard', 'switchgear', 'transformer', 'breaker', 'tray'],
  panelboard: ['electrical', 'switchgear', 'breaker'],
  switchgear: ['electrical', 'panelboard', 'transformer'],
  sprinkler: ['fire', 'firestop', 'standpipe', 'nfpa'],
  anchor: ['bolt', 'fastener', 'embed', 'embedment'],
  bolt: ['anchor', 'fastener'],
  footing: ['foundation', 'concrete', 'rebar'],
  foundation: ['footing', 'concrete', 'slab'],
  vapor: ['retarder', 'barrier', 'moisture'],
  retarder: ['vapor', 'barrier', 'lap'],
  insulation: ['thermal', 'mineral', 'wool'],
  parapet: ['roof', 'flashing', 'curb'],
};

function getTerms(text) {
  return [...new Set((text.toLowerCase().match(/[a-z0-9-]+/g) ?? [])
    .filter((term) => term.length > 2 && !STOP_WORDS.has(term)))];
}

function rankSections(questionText, sections) {
  if (!Array.isArray(sections) || sections.length === 0) {
    return [];
  }
  const terms = getTerms(questionText);
  const qSections = new Set(
    [...String(questionText ?? '').matchAll(/\b(\d{2}\s\d{2}\s\d{2})\b/g)].map((m) => m[1]),
  );
  const lowerTexts = sections.map((s) => `${s.sectionNumber ?? ''} ${s.title ?? ''} ${s.text ?? ''}`.toLowerCase());
  const totalDocs = sections.length;

  const idfFor = (term) => {
    const df = lowerTexts.reduce((count, text) => count + (text.includes(term) ? 1 : 0), 0);
    return Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
  };

  return sections.map((section, idx) => {
    const text = lowerTexts[idx];
    let score = qSections.has(section.sectionNumber) ? 5 : 0;
    for (const term of terms) {
      if (text.includes(term)) {
        score += idfFor(term);
      } else {
        const syns = CONSTRUCTION_SYNONYMS[term] ?? [];
        const matchedSyn = syns.find((syn) => text.includes(syn));
        if (matchedSyn) {
          score += 0.7 * idfFor(matchedSyn);
        }
      }
    }
    return { section, score };
  })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3)
    .map(({ section }) => section);
}

async function requestPageById(pageId, userId) {
  const response = await api.asUser(userId).requestConfluence(
    route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`,
  );
  if (response.status === 403 || response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Reading Confluence page ${pageId} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }
  return response.json();
}

function configuredSpaceIds(config) {
  return [...new Set([...(config?.specSpaces ?? []), config?.targetSpaceId]
    .filter((spaceId) => spaceId !== null && spaceId !== undefined)
    .map(String))];
}

function filterPagesToConfiguredSpaces(pages, spaceIds) {
  if (spaceIds.length === 0) {
    return pages;
  }
  return pages.filter((page) => spaceIds.includes(String(page.spaceId)));
}

async function requestPagesByTitle(title, userId) {
  const response = await api.asUser(userId).requestConfluence(
    route`/wiki/api/v2/pages?title=${title}&limit=25&body-format=atlas_doc_format`,
  );
  if (response.status === 403 || response.status === 404) {
    return [];
  }
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Searching Confluence pages for "${title}" failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }
  const result = await response.json();
  return result.results ?? [];
}

async function fetchPagesById(pageIds, userId) {
  const pages = [];
  for (let index = 0; index < pageIds.length; index += 5) {
    const batch = await Promise.all(
      pageIds.slice(index, index + 5).map((id) => requestPageById(id, userId)),
    );
    pages.push(...batch);
  }
  return pages;
}

async function findSpecPages({ pageId, projectKey, projectName, config, userId }) {
  const spaceIds = configuredSpaceIds(config);
  const notices = [];

  if (pageId) {
    const page = await requestPageById(pageId, userId);
    const pinnedPage = page && filterPagesToConfiguredSpaces([page], spaceIds)[0];
    if (pinnedPage) {
      return { pages: [pinnedPage], note: null };
    }
    notices.push(`Previously selected Confluence page ${pageId} is unavailable or outside the configured specification space.`);
  }

  const configuredPageIds = [...new Set(config?.specPageIds ?? [])].slice(0, MAX_SPEC_PAGES);
  if (configuredPageIds.length > 0) {
    const pages = await fetchPagesById(configuredPageIds, userId);
    const accessiblePages = filterPagesToConfiguredSpaces(
      pages.filter((candidate) => candidate?.status === 'current'),
      spaceIds,
    );
    const inaccessibleCount = pages.length - accessiblePages.length;
    if (inaccessibleCount > 0) {
      notices.push(`${inaccessibleCount} configured specification page(s) are unavailable, not current, or outside the configured space.`);
    }
    if (configuredPageIds.length < (config?.specPageIds?.length ?? 0)) {
      notices.push(`Only the first ${MAX_SPEC_PAGES} configured specification pages were checked.`);
    }
    if (config?.specIndexIncomplete) {
      notices.push('The last spec indexing run reached its page limit.');
    }
    if (accessiblePages.length > 0) {
      return {
        pages: accessiblePages,
        note: notices.length > 0 ? `${notices.join(' ')} Results may be incomplete.` : null,
      };
    }
  }

  let spaceLookupFailed = false;
  if (spaceIds.length > 0) {
    const pages = [];
    let incomplete = false;
    for (const spaceId of spaceIds) {
      try {
        const result = await listConfluencePagesInSpace(spaceId, userId);
        pages.push(...result.pages);
        incomplete ||= result.incomplete;
      } catch (error) {
        spaceLookupFailed = true;
        notices.push(`Listing pages in configured Confluence space ${spaceId} failed (${error.message}).`);
      }
    }
    const currentPages = pages.filter((candidate) => candidate.status === 'current');
    if (currentPages.length > 0) {
      if (incomplete) {
        notices.push(`Specification lookup reached the ${MAX_SPEC_PAGES}-page per-space limit; results may be incomplete. Re-index or narrow the configured space.`);
      }
      return {
        pages: currentPages,
        note: notices.length > 0 ? notices.join(' ') : null,
      };
    }
  }

  const indexedChunks = await listSpecChunks(200);
  const indexedPageIds = [...new Set(indexedChunks.map((chunk) => chunk.pageId).filter(Boolean))]
    .slice(0, MAX_SPEC_PAGES);
  if (indexedPageIds.length > 0) {
    const pages = await fetchPagesById(indexedPageIds, userId);
    const accessiblePages = filterPagesToConfiguredSpaces(
      pages.filter((candidate) => candidate?.status === 'current'),
      spaceIds,
    );
    if (accessiblePages.length > 0) {
      notices.push('Current Confluence pages were resolved from the Forge SQL spec index; citations use their live page versions.');
      if (config?.specIndexIncomplete) {
        notices.push('The last spec indexing run reached its page limit.');
      }
      return { pages: accessiblePages, note: notices.join(' ') };
    }
    notices.push('Indexed specification pages are unavailable, not current, or outside the configured space.');
  }

  if (spaceIds.length > 0 || configuredPageIds.length > 0 || indexedPageIds.length > 0 || spaceLookupFailed) {
    return {
      pages: [],
      note: `${notices.join(' ')} No current, accessible specification page was found in the configured space or Forge SQL index. Re-index Specs or select an accessible Confluence space/page.`,
    };
  }

  const titles = [
    projectKey ? `${projectKey} Spec Book` : null,
    projectKey ? `${projectKey} Specifications` : null,
    projectName ? `${projectName} Specifications` : null,
    'Spec Book',
  ].filter(Boolean);
  const pagesById = new Map();
  for (const title of titles) {
    const pages = await requestPagesByTitle(title, userId);
    for (const page of pages) {
      if (page.status === 'current' && /spec|specification/i.test(page.title)) {
        pagesById.set(page.id, page);
      }
    }
  }

  const candidates = [...pagesById.values()];
  const projectMatches = candidates.filter((page) =>
    [projectKey, projectName].filter(Boolean).some((term) =>
      page.title.toLowerCase().includes(term.toLowerCase()),
    ),
  );
  if (projectMatches.length > 0) {
    return { pages: projectMatches, note: null };
  }
  if (candidates.length === 1) {
    return { pages: candidates, note: null };
  }
  if (candidates.length > 1) {
    return {
      pages: [],
      note: 'Multiple accessible specification pages matched; configure a Confluence spec space or page to avoid choosing arbitrarily.',
    };
  }
  return {
    pages: [],
    note: `No accessible Confluence specification page was found (searched titles: ${titles.join(', ')}). Configure your Confluence spec space or page in gridproof Settings; results may be incomplete.`,
  };
}

function toSpecSources(pages, questionText) {
  const sections = pages.flatMap((page) => {
    const body = page.body?.atlas_doc_format?.value ?? page.body?.atlas_doc_format ?? null;
    if (!body || !page.version?.number) {
      return [];
    }
    return chunkSpecPage({
      pageId: page.id,
      pageTitle: page.title,
      versionNumber: page.version.number,
      body,
    });
  });

  const unique = new Map(sections.map(s => [[s.pageId, s.sectionNumber, s.text].join('|'), s]));
  const ranked = rankSections(questionText, [...unique.values()]);
  const candidates = ranked.map((section) => {
    const page = pages.find((p) => p.id === section.pageId);
    const hasAddendumLabel = (page?.metadata?.labels?.results ?? []).some(
      (label) => String(label?.name ?? '').toLowerCase() === 'addendum',
    );
    const isAddendum = hasAddendumLabel || /\baddendum\b/i.test(`${section.pageTitle ?? ''} ${section.title ?? ''}`);
    return {
      type: isAddendum ? 'Addendum' : 'Specification Section',
      marker: `${isAddendum ? 'ADD' : 'SPEC'}-${section.sectionNumber.replace(/\s+/g, '-')}`,
      sourceType: 'confluence',
      pageId: section.pageId,
      pageTitle: section.pageTitle,
      versionNumber: section.versionNumber,
      sectionNumber: section.sectionNumber,
      title: `${section.sectionNumber} ${section.title}`,
      text: section.text,
    };
  });
  const seen = new Set();
  return candidates.map(source => {
    const duplicate = candidates.some(s => s !== source && s.marker === source.marker);
    const marker = duplicate ? source.marker + '-P' + source.pageId : source.marker;
    let key = marker;
    for (let i = 2; seen.has(key); i++) key = marker + '-' + i;
    seen.add(key);
    return { ...source, marker: key, duplicate };
  });
}

function getGrid(text) {
  return text.match(/\bgrid\s+([A-Z]{1,3}[- ]?\d+[A-Z]?)\b/i)?.[1]
    ?.replace(/[\s-]/g, '')
    .toLowerCase() ?? null;
}

const LOCATION_KEYWORDS = '(?:grid|zone|area|room|bay|column|level)';
const LOCATION_STOPWORDS = new Set(['at', 'in', 'on', 'of', 'the', 'a', 'an', 'to', 'for', 'and', 'or', 'only', 'was', 'is', 'are', 'with']);

function extractStructuredLocations(text) {
  const byKind = {
    grid: new Set(),
    room: new Set(),
    bay: new Set(),
    column: new Set(),
    zone: new Set(),
    level: new Set(),
    area: new Set(),
  };
  const pattern = new RegExp(
    `\\b(${LOCATION_KEYWORDS})\\s+([A-Za-z0-9-]+)`,
    'gi',
  );
  for (const match of String(text ?? '').matchAll(pattern)) {
    const kind = match[1].toLowerCase();
    const val = match[2].toLowerCase().replace(/[\s-]/g, '');
    if (
      byKind[kind]
      && val
      && !LOCATION_STOPWORDS.has(val)
      && !new RegExp(`^${LOCATION_KEYWORDS}$`, 'i').test(val)
    ) {
      byKind[kind].add(val);
    }
  }
  // Ensure explicit grid regex also captures multi-token forms like "Grid B-4"
  const explicitGrid = getGrid(String(text ?? ''));
  if (explicitGrid) {
    byKind.grid.add(explicitGrid);
  }
  return byKind;
}

function setsIntersect(a, b) {
  return [...a].some((item) => b.has(item));
}

function evaluateChangeOrder(issue, issueKey, questionText, { approvedStatusNames = ['Approved', 'Done'] } = {}) {
  const fields = issue?.fields ?? {};
  const text = [fields.summary, toPlainText(fields.description)].filter(Boolean).join('\n');
  const statusName = fields.status?.name ?? '';
  const statusCategory = fields.status?.statusCategory?.key ?? '';
  const allowedNames = new Set(approvedStatusNames.map((n) => n.toLowerCase()));
  const statusApproved = statusName
    ? allowedNames.has(statusName.toLowerCase())
    : /^(?:done|resolved|approved|closed)$/i.test(statusCategory);

  if (!statusApproved || /cancel|reject|declin|withdraw|won.t do/i.test(statusName)) {
    return {
      source: null,
      note: `Candidate change order ${issueKey} was not used because Jira status "${statusName || statusCategory || 'unknown'}" is not in approvedStatusNames.`,
    };
  }

  const isProjectWide = /\b(?:scope:\s*)?project[- ]wide\b/i.test(text);
  if (!isProjectWide) {
    const qLoc = extractStructuredLocations(questionText);
    const coLoc = extractStructuredLocations(text);
    const specificKinds = ['grid', 'room', 'bay', 'column', 'zone'];

    // If any sub-location kind (including level) appears in both CO and RFI, it must match (e.g. Level 2 Grid B4 != Level 3 Grid B4)
    let hasSpecificConflict = false;
    let hasSpecificMatch = false;
    for (const kind of specificKinds) {
      if (qLoc[kind].size > 0 && coLoc[kind].size > 0) {
        if (setsIntersect(qLoc[kind], coLoc[kind])) {
          hasSpecificMatch = true;
        } else {
          hasSpecificConflict = true;
        }
      }
    }
    if (qLoc.level.size > 0 && coLoc.level.size > 0 && !setsIntersect(qLoc.level, coLoc.level)) {
      hasSpecificConflict = true;
    }

    const broadOverlap = setsIntersect(qLoc.level, coLoc.level) || setsIntersect(qLoc.area, coLoc.area);
    const coHasAnyLocation = Object.values(coLoc).some((s) => s.size > 0);
    const matched = (!coLoc.grid.size || (qLoc.grid.size === 1 && setsIntersect(qLoc.grid, coLoc.grid))) && !hasSpecificConflict && (hasSpecificMatch || (broadOverlap && coLoc.grid.size === 0));

    if (!matched) {
      const scopeHint = coLoc.grid.size > 0
        ? `Grid ${[...coLoc.grid][0]}`
        : [...coLoc.room, ...coLoc.zone, ...coLoc.level][0] ?? null;
      return {
        source: null,
        note: !coHasAnyLocation
          ? `A change order (${issueKey}) may apply; review scope manually.`
          : `Change order ${issueKey} applies only to ${scopeHint}; the RFI location does not match that scope.`,
      };
    }
  }

  return {
    source: {
      type: 'Approved Change Order',
      marker: issueKey,
      sourceType: 'jira',
      issueKey,
      title: fields.summary ?? issueKey,
      text,
    },
    note: null,
  };
}

async function searchChangeOrders(projectKey, userId, approvedStatusNames = ['Approved', 'Done']) {
  if (!projectKey || !/^[A-Z][A-Z0-9_]{1,14}$/i.test(projectKey)) {
    return {
      issues: [],
      note: 'The Jira project key was unavailable, so approved change orders could not be searched; results may be incomplete.',
    };
  }

  const cleanStatuses = (Array.isArray(approvedStatusNames) ? approvedStatusNames : [])
    .map((s) => String(s ?? '').replace(/["\\]/g, '').trim())
    .filter(Boolean);
  const statusClause = cleanStatuses.length > 0
    ? `(status in (${cleanStatuses.map((s) => `"${s}"`).join(', ')}) OR statusCategory = Done)`
    : 'statusCategory = Done';
  const jql = `project = "${projectKey}" AND ${statusClause} AND (summary ~ "change order" OR summary ~ "CO-") ORDER BY updated DESC`;
  const response = await api.asUser(userId).requestJira(
    route`/rest/api/3/search/jql?jql=${jql}&maxResults=25&fields=summary,description,status`,
  );
  if (!response.ok) {
    return {
      issues: [],
      note: `Approved change-order search failed with HTTP ${response.status}; results may be incomplete.`,
    };
  }

  const result = await response.json();
  if (!Array.isArray(result.issues)) {
    return {
      issues: [],
      note: 'Approved change-order search returned an unexpected response; results may be incomplete.',
    };
  }
  return {
    issues: result.issues,
    note: result.total > result.issues.length
      ? 'Only the 25 most recently updated approved change-order candidates were checked; results may be incomplete.'
      : null,
  };
}

async function getApplicableChangeOrder(issueKey, questionText, userId, projectKey, config = null) {
  const options = { approvedStatusNames: config?.approvedStatusNames ?? ['Approved', 'Done'] };
  if (issueKey) {
    const issue = await readJiraIssue(issueKey, ['summary', 'description', 'status'], userId);
    return evaluateChangeOrder(issue, issueKey, questionText, options);
  }

  const search = await searchChangeOrders(projectKey, userId, options.approvedStatusNames);
  const candidates = search.issues
    .filter((issue) => issue?.key && issue.fields)
    .map((issue) => evaluateChangeOrder(issue, issue.key, questionText, options))
    .filter(({ source }) => source);
  if (candidates.length > 1) {
    return {
      source: null,
      note: 'Multiple approved change orders match this RFI location; none was selected automatically. Review the change-order history before approving.',
    };
  }
  if (candidates.length === 1) {
    return { ...candidates[0], note: search.note };
  }
  return {
    source: null,
    note: search.note ?? 'No approved change order matching this RFI location was found.',
  };
}

function sourceSentences(text, marker, questionText = '') {
  const all = text.split(/(?<=[.!?])\s+|\r?\n/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence && !/^\d{2}\s\d{2}\s\d{2}\s*[—–:-]/.test(sentence));
  const terms = getTerms(questionText);
  const scored = all.map((sentence, idx) => {
    const lower = sentence.toLowerCase();
    const hasMeasurement = /\d+(?:\.\d+)?\s?(?:mm|cm|m|inches?|ft|feet|mpa|kpa|psi|ksi)\b/i.test(sentence);
    const termHits = terms.reduce((s, t) => s + (lower.includes(t) ? 1 : 0), 0);
    return { sentence, idx, score: (hasMeasurement ? 3 : 0) + termHits };
  });
  const top = [...scored]
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .slice(0, 2)
    .sort((a, b) => a.idx - b.idx);
  return top.map(({ sentence }) => `${sentence.replace(/[.!?]+$/, '')} [${marker}].`);
}

function createDraft(winner, reason, questionText = '', { tied = false } = {}) {
  const sentences = sourceSentences(winner.text, winner.marker, questionText);
  const draftReason = tied ? `${winner.type} governs` : reason.replace(/[.!?]+$/, '');
  sentences.push(`Governing authority: ${winner.title}; ${draftReason} [${winner.marker}].`);
  return sentences.join(' ');
}

function uniqueCitations(citations) {
  return [...new Map(citations.map((citation) => [citation.marker, citation])).values()];
}

function matchPrecedents(questionText, approvedPrecedents = [], { page, projectKey } = {}) {
  if (!Array.isArray(approvedPrecedents) || approvedPrecedents.length === 0) {
    return [];
  }
  const normalizedProject = typeof projectKey === 'string' && projectKey.trim()
    ? projectKey.trim().toUpperCase()
    : null;
  const scoped = normalizedProject
    ? approvedPrecedents.filter((precedent) => {
        const key = String(precedent?.issueKey ?? '');
        const prefix = key.includes('-') ? key.split('-')[0].toUpperCase() : null;
        return !prefix || prefix === normalizedProject;
      })
    : approvedPrecedents;
  const terms = getTerms(questionText);
  return scoped
    .map((precedent) => {
      const text = `${precedent.question ?? ''} ${precedent.answer ?? ''}`.toLowerCase();
      const score = terms.reduce((sum, term) => sum + (text.includes(term) ? 1 : 0), 0);
      return { precedent, score };
    })
    .filter(({ score }) => score >= 2)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3)
    .map(({ precedent }) => {
      const stale = Boolean(
        page?.id
        && precedent.sourcePageId === page.id
        && Number.isInteger(precedent.sourceVersion)
        && precedent.sourceVersion !== page.version?.number,
      );
      return {
        issueKey: precedent.issueKey,
        sourcePageId: precedent.sourcePageId ?? null,
        discipline: precedent.discipline ?? null,
        governingSource: precedent.governingSource ?? null,
        answer: precedent.answer,
        approvedBy: precedent.approvedBy,
        approvedAt: precedent.approvedAt,
        stale,
        reviewNote: stale
          ? 'Source updated since this ruling — review carefully before reusing.'
          : 'Review before reusing; human-approved rulings are never applied automatically.',
      };
    });
}

export async function retrieveRfiEvidence({
  questionText,
  projectKey,
  projectName,
  existingAnalysis = {},
  approvedPrecedents = [],
  pdfAttachments = [],
  config = null,
  userId,
}) {
  const { pages, note: pageNote } = await findSpecPages({
    pageId: existingAnalysis.specPageId,
    projectKey,
    projectName,
    config,
    userId,
  });
  if (pages.length === 0) {
    return {
      status: 'evidence_pending',
      analysis: {
        draft: null,
        evidenceComplete: false,
        note: pageNote ?? 'No accessible Confluence specification page was found; results may be incomplete.',
      },
      citations: [],
    };
  }

  const specSources = toSpecSources(pages, questionText);
  if (specSources.length === 0) {
    const firstPage = pages[0];
    return {
      status: 'evidence_pending',
      analysis: {
        draft: null,
        evidenceComplete: false,
        specPageId: firstPage.id,
        specPageTitle: firstPage.title,
        specVersion: firstPage.version?.number ?? null,
        note: [
          pageNote,
          'The configured specification pages did not contain a numbered section relevant to this RFI.',
        ].filter(Boolean).join(' '),
      },
      citations: [],
    };
  }

  const changeOrderResult = await getApplicableChangeOrder(
    existingAnalysis.changeOrderKey,
    questionText,
    userId,
    projectKey,
    config,
  );
  const pdfSources = (Array.isArray(pdfAttachments) ? pdfAttachments : [])
    .filter((pdf) => pdf?.hasText && pdf?.extractedText)
    .map((pdf, index) => ({
      marker: `PDF-${index + 1}`,
      sourceType: 'pdf',
      filename: pdf.filename,
      type: 'Drawing Note',
      title: `${pdf.filename} (Attached PDF)`,
      text: pdf.extractedText,
    }));
  const sources = [...specSources, ...(changeOrderResult.source ? [changeOrderResult.source] : []), ...pdfSources];
  const precedence = resolvePrecedence(sources, config?.precedenceOrder);
  const disputedSection = precedence.winner.duplicate && sources.some(s =>
    s !== precedence.winner && s.type === precedence.winner.type
    && s.sectionNumber === precedence.winner.sectionNumber && s.text !== precedence.winner.text);
  if (disputedSection) {
    return {
      status: 'evidence_pending',
      analysis: {
        draft: null, evidenceComplete: false,
        evidenceRows: buildEvidenceRows({ sources }),
        note: 'Different versions of the same section appear in multiple sources. Confirm the applicable specification before drafting.',
      },
      citations: [],
    };
  }
  const deterministicDraft = createDraft(precedence.winner, precedence.reason, questionText, { tied: precedence.tied });
  const usageStore = typeof getLlmUsageCount === 'function' && typeof incrementLlmUsage === 'function'
    ? { getCount: getLlmUsageCount, increment: incrementLlmUsage }
    : null;
  const llmClient = createForgeLlmClient({ precedenceReason: precedence.reason });
  const draftResult = await draftWithLlmOrFallback({
    issueKey: existingAnalysis.issueKey ?? 'RFI',
    questionText,
    sources,
    deterministicDraft,
    existingAnalysis,
    dailyCap: config?.llmDailyCap ?? 50,
    llmEnabled: config?.llmEnabled !== false,
    llmClient,
    usageStore,
  });
  const draft = draftResult.draft;
  const verification = verifyDraftCitations(draft, sources, {
    units: config?.units,
    decimalSeparator: config?.decimalSeparator ?? '.',
  });
  if (!verification.verified) {
    return {
      status: 'evidence_pending',
      analysis: {
        draft: null,
        evidenceComplete: false,
        unverifiedSentences: verification.unverifiedSentences,
        note: 'Citation verification failed; no draft was released for review.',
      },
      citations: [],
    };
  }

  const primarySpec = specSources[0];
  const primaryPage = pages.find((candidate) => candidate.id === primarySpec.pageId);
  const matchedPrecedents = matchPrecedents(questionText, approvedPrecedents, { page: primaryPage, projectKey });
  const evidenceRows = buildEvidenceRows({
    sources,
    governingSource: precedence.winner.marker,
  });
  const discrepancy = analyzeDiscrepancies(
    [...sources, { type: 'Drawing Note (Reported in RFI)', title: 'RFI Question', text: questionText }],
    { governingSource: precedence.winner.marker, allowedUnits: config?.units, decimalSeparator: config?.decimalSeparator },
  );

  if (findSupersededValueConflicts(draft, discrepancy, config ?? {}).length) {
    return {
      status: 'evidence_pending',
      analysis: { draft: null, evidenceComplete: false, discrepancy, note: 'Draft conflicts with the governing requirement. Review the evidence.' },
      citations: [],
    };
  }

  const parsedPdfNames = (Array.isArray(pdfAttachments) ? pdfAttachments : []).filter((p) => p?.hasText).map((p) => p.filename);
  const scannedPdfNames = (Array.isArray(pdfAttachments) ? pdfAttachments : []).filter((p) => p?.isScannedLikely).map((p) => p.filename);
  const skippedFiles = (Array.isArray(pdfAttachments) ? pdfAttachments : [])
    .filter(p => !p?.isScannedLikely && !p?.hasText)
    .map(p => p.filename + ' (' + (p.skippedReason ?? 'No readable text') + ')');
  const pdfParseSummary = parsedPdfNames.length > 0 || scannedPdfNames.length > 0 || skippedFiles.length > 0
    ? { parsedFiles: parsedPdfNames, scannedFiles: scannedPdfNames, skippedFiles }
    : null;

  return {
    status: 'awaiting_review',
    analysis: {
      draft,
      draftMode: draftResult.draftMode,
      evidenceHash: draftResult.evidenceHash,
      tokensUsed: draftResult.tokensUsed,
      evidenceComplete: !scannedPdfNames.length && !skippedFiles.length
        && !changeOrderResult.note?.startsWith('Multiple approved')
        && !discrepancy.conflicts?.some(c => !c.rows.some(r => r.governing)),
      governingSource: precedence.winner.title,
      precedenceReason: precedence.reason,
      overriddenSources: precedence.overridden.map((source) => source.title),
      verifiedCitations: uniqueCitations(verification.verifiedCitations),
      verifiedCount: verification.verifiedCount,
      flaggedCount: verification.flaggedCount,
      evidenceRows,
      discrepancy,
      pdfParseSummary,
      ...(matchedPrecedents.length > 0 ? { matchedPrecedents } : {}),
      ...(changeOrderResult.note ? { evidenceNote: changeOrderResult.note } : {}),
      ...(pageNote ? { incompleteNotices: [pageNote] } : {}),
      specPageId: primarySpec.pageId,
      specPageTitle: primarySpec.pageTitle,
      specVersion: primarySpec.versionNumber,
    },
    citations: specSources.filter((source) =>
      verification.verifiedCitations.some((citation) => citation.marker === source.marker),
    ),
  };
}
