import api, { route } from '@forge/api';
import { toPlainText } from './adfText';

const DISCIPLINE_TERMS = {
  structural: ['concrete', 'slab', 'structural', 'beam', 'rebar', 'reinforcement', 'cover', 'pour'],
  mechanical: ['hvac', 'duct', 'mechanical', 'pipe', 'damper', 'equipment', 'sleeve'],
  electrical: ['electrical', 'conduit', 'cable', 'tray', 'panel', 'power'],
  'fire-life-safety': ['firestop', 'firestopping', 'rated', 'penetration', 'damper', 'smoke'],
};

const DEFAULT_BOT_PATTERN = /(?:^|\b)(?:bot|automation|system)(?:\b|$)|-bot$/i;

export function isEligibleHumanUser(user, botIgnoreList = []) {
  if (!user?.accountId) {
    return false;
  }
  if (user.accountType && user.accountType !== 'atlassian') {
    return false;
  }
  const name = (user.displayName ?? '').trim();
  if (name && DEFAULT_BOT_PATTERN.test(name)) {
    return false;
  }
  const ignoreSet = new Set(
    (Array.isArray(botIgnoreList) ? botIgnoreList : [])
      .map((entry) => String(entry).trim().toLowerCase())
      .filter(Boolean),
  );
  if (ignoreSet.has(user.accountId.toLowerCase()) || (name && ignoreSet.has(name.toLowerCase()))) {
    return false;
  }
  return true;
}

function matchesDiscipline(text, discipline) {
  const terms = DISCIPLINE_TERMS[discipline] ?? [];
  const lower = text.toLowerCase();
  return terms.some((term) => lower.includes(term));
}

function toUserAri(accountId) {
  return accountId.startsWith('ari:cloud:identity::user/')
    ? accountId
    : `ari:cloud:identity::user/${accountId}`;
}

async function queryTeamworkGraphOpenWork(accountId, userId, { discipline = 'unclassified', projectKey = null } = {}) {
  const userAri = toUserAri(accountId);
  const query = `
    query gridproof_reviewerWorkload {
      atlassianUserAssignedJiraWorkItems(userId: ${JSON.stringify(userAri)}, first: 25) {
        edges {
          node {
            ... on JiraWorkItem {
              id
              key
              summary
              status {
                name
              }
            }
          }
        }
      }
    }
  `;

  try {
    const response = await api.asUser(userId).requestTeamworkGraph(query);
    if (!response.ok) {
      console.log(`[gridproof TWG] HTTP ${response.status} for ${accountId}; falling back to Jira history.`);
      return { ok: false, openWorkCount: null, twgDomainHits: 0, reason: `HTTP ${response.status}` };
    }
    const result = await response.json();
    const edges = result?.data?.atlassianUserAssignedJiraWorkItems?.edges;
    if (!Array.isArray(edges)) {
      console.log(`[gridproof TWG] GraphQL error/empty for ${accountId}; falling back to Jira history.`);
      return { ok: false, openWorkCount: null, twgDomainHits: 0, reason: 'GraphQL error or invalid shape' };
    }
    const openWorkCount = edges.filter(({ node }) => {
      const statusName = node?.status?.name ?? '';
      return !/^(done|closed|resolved|approved)$/i.test(statusName);
    }).length;
    const twgDomainHits = edges.filter(({ node }) => {
      if (!node) return false;
      const inDiscipline = discipline !== 'unclassified' && matchesDiscipline(node.summary ?? '', discipline);
      const inProject = projectKey && typeof node.key === 'string' && node.key.toUpperCase().startsWith(`${projectKey.toUpperCase()}-`);
      return inDiscipline || inProject;
    }).length;
    console.log(`[gridproof TWG] ok for ${accountId}: ${edges.length} items (${openWorkCount} open, ${twgDomainHits} domain/project hits).`);
    return { ok: true, openWorkCount, twgDomainHits, totalEdges: edges.length };
  } catch (error) {
    console.log(`[gridproof TWG] exception for ${accountId}: ${error.message}`);
    return { ok: false, openWorkCount: null, twgDomainHits: 0, reason: error.message };
  }
}

function sanitizeJqlLiteral(value) {
  return String(value ?? '').replace(/[\\"]/g, '');
}

async function queryJiraOpenWorkFallback(accountId, userId) {
  const safeAccountId = sanitizeJqlLiteral(accountId);
  if (!safeAccountId) {
    return null;
  }
  const jql = `assignee = "${safeAccountId}" AND statusCategory != Done`;
  const response = await api.asUser(userId).requestJira(
    route`/rest/api/3/search/jql?jql=${jql}&maxResults=25&fields=status`,
  );
  if (!response.ok) {
    return null;
  }
  const result = await response.json();
  return Array.isArray(result.issues) ? result.issues.length : null;
}

async function findHistoricalCandidates({ projectKey, discipline, issueKey, userId, botIgnoreList = [] }) {
  const safeProjectKey = typeof projectKey === 'string' && /^[A-Z][A-Z0-9_]{1,14}$/i.test(projectKey)
    ? projectKey
    : null;
  const jqlParts = [
    safeProjectKey ? `project = "${safeProjectKey}"` : null,
    'statusCategory = Done',
    '(summary ~ "RFI" OR labels in ("rfi", "plumbline-rfi", "plumbline-sample", "gridproof-sample"))',
  ].filter(Boolean);
  const jql = `${jqlParts.join(' AND ')} ORDER BY updated DESC`;

  const response = await api.asUser(userId).requestJira(
    route`/rest/api/3/search/jql?jql=${jql}&maxResults=20&fields=summary,assignee,comment,status,labels`,
  );
  if (!response.ok) {
    return new Map();
  }
  const result = await response.json();
  const issues = Array.isArray(result.issues) ? result.issues : [];
  const candidates = new Map();

  const recordTouch = (user, { isMatch, isAssignee }) => {
    if (!isEligibleHumanUser(user, botIgnoreList)) {
      return;
    }
    const existing = candidates.get(user.accountId) ?? {
      accountId: user.accountId,
      displayName: user.displayName ?? user.accountId,
      matchedRfis: 0,
      totalRfis: 0,
      fromHistory: true,
    };
    existing.totalRfis += isAssignee ? 1 : 0.5;
    if (isMatch) {
      existing.matchedRfis += 1;
    }
    candidates.set(user.accountId, existing);
  };

  for (const issue of issues) {
    if (issue.key === issueKey) {
      continue;
    }
    const text = [
      issue.fields?.summary ?? '',
      ...(issue.fields?.comment?.comments ?? []).map((comment) => toPlainText(comment.body)),
    ].join('\n');
    const labels = issue.fields?.labels ?? [];
    const labelMatch = discipline && labels.some((l) => String(l).toLowerCase() === `disc-${discipline.toLowerCase()}`);
    const isMatch = labelMatch || (discipline && discipline !== 'unclassified' && matchesDiscipline(text, discipline));

    if (issue.fields?.assignee) {
      recordTouch(issue.fields.assignee, { isMatch, isAssignee: true });
    }
    for (const comment of issue.fields?.comment?.comments ?? []) {
      if (comment.author && comment.author.accountId !== issue.fields?.assignee?.accountId) {
        recordTouch(comment.author, { isMatch, isAssignee: false });
      }
    }
  }

  return candidates;
}

async function findAssignableProjectUsers(projectKey, userId, botIgnoreList = []) {
  if (!projectKey) {
    return [];
  }
  const response = await api.asUser(userId).requestJira(
    route`/rest/api/3/user/assignable/search?project=${projectKey}&maxResults=20`,
  );
  if (!response.ok) {
    return [];
  }
  const users = await response.json();
  return Array.isArray(users)
    ? users.filter((user) => isEligibleHumanUser(user, botIgnoreList))
    : [];
}

export async function suggestReviewer({ issueKey, projectKey, discipline, specPageId = null, userId, botIgnoreList = [] }) {
  if (!userId) {
    return null;
  }

  let specEditorId = null;
  if (specPageId) {
    try {
      const pageRes = await api.asUser(userId).requestConfluence(route`/wiki/api/v2/pages/${specPageId}`);
      if (pageRes?.ok) {
        const page = await pageRes.json();
        specEditorId = page?.version?.authorId ?? page?.authorId ?? null;
      }
    } catch {
      specEditorId = null;
    }
  }

  const candidateMap = await findHistoricalCandidates({ projectKey, discipline, issueKey, userId, botIgnoreList });
  if (candidateMap.size === 0) {
    const assignable = await findAssignableProjectUsers(projectKey, userId, botIgnoreList);
    for (const user of assignable.slice(0, 5)) {
      candidateMap.set(user.accountId, {
        accountId: user.accountId,
        displayName: user.displayName ?? user.accountId,
        matchedRfis: 0,
        totalRfis: 0,
        fromHistory: false,
      });
    }
  }

  const candidates = [...candidateMap.values()].slice(0, 5);
  if (candidates.length === 0) {
    return null;
  }

  const enriched = await Promise.all(
    candidates.map(async (candidate) => {
      const twg = await queryTeamworkGraphOpenWork(candidate.accountId, userId, { discipline, projectKey });
      const useGraph = twg.ok && twg.totalEdges > 0;
      const openWorkCount = useGraph
        ? twg.openWorkCount
        : await queryJiraOpenWorkFallback(candidate.accountId, userId);
      const source = useGraph ? 'teamwork-graph' : 'jira-history';
      const graphIncomplete = !useGraph;
      const twgDomainHits = useGraph ? (twg.twgDomainHits ?? 0) : 0;
      const isSpecEditor = Boolean(specEditorId && candidate.accountId === specEditorId);
      const relevanceScore = candidate.matchedRfis * 3 + candidate.totalRfis + twgDomainHits * 2 + (isSpecEditor ? 2 : 0);
      const workloadPenalty = typeof openWorkCount === 'number' ? openWorkCount : 0;

      const reasons = [];
      if (candidate.matchedRfis > 0) {
        reasons.push(`Handled ${candidate.matchedRfis} similar ${discipline} RFI(s) in ${projectKey ?? 'Jira'}.`);
      } else if (candidate.totalRfis > 0) {
        reasons.push(`Answered ${Math.round(candidate.totalRfis)} earlier RFI(s) in ${projectKey ?? 'Jira'}.`);
      } else {
        reasons.push(`Assignable human member in ${projectKey ?? 'this project'}.`);
      }
      if (isSpecEditor) {
        reasons.push('Last edited the cited Confluence specification page.');
      }
      if (twgDomainHits > 0) {
        reasons.push(`Teamwork Graph familiarity: ${twgDomainHits} cross-project ${discipline}/project item(s).`);
      }

      if (typeof openWorkCount === 'number') {
        reasons.push(
          useGraph
            ? `Workload (Teamwork Graph): ${openWorkCount} open item(s).`
            : `Workload: ${openWorkCount} open item(s) via Jira history (Teamwork Graph returned no data; may be incomplete).`,
        );
      } else {
        reasons.push('Open workload could not be verified; results may be incomplete.');
      }

      return {
        accountId: candidate.accountId,
        displayName: candidate.displayName,
        openWorkCount,
        reasons,
        source,
        graphIncomplete,
        score: relevanceScore * 10 - workloadPenalty,
      };
    }),
  );

  enriched.sort((left, right) => right.score - left.score);
  const winner = enriched[0];

  return {
    accountId: winner.accountId,
    displayName: winner.displayName,
    openWorkCount: winner.openWorkCount,
    reasons: winner.reasons,
    source: winner.source,
    graphIncomplete: winner.graphIncomplete,
    candidates: enriched.slice(0, 3).map(({ score, ...rest }) => rest),
    candidatesConsidered: enriched.length,
  };
}
