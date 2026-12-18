import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import {
  ensureRfiSchema,
  getAppSettings,
  listAllCitations,
  listClockEvents,
  listRfiRecords,
  listSpecChunks,
  deleteSpecChunks,
  saveAppSettings,
  saveSpecChunks,
} from '../services/rfiStore';
import {
  getSampleProjectStatus,
  listAccessibleTargets,
  loadSampleProject,
  removeSampleProject,
} from '../services/seeder';
import { summarizeContractClock } from '../services/contractClock';
import { getRfiProperty } from '../services/rfiProperty';
import { normalizeConfig } from '../services/configService';
import { chunkSpecPage } from '../services/specChunker';
import { listConfluencePagesInSpace } from '../services/confluencePages';
import { redactInaccessibleConfluenceData } from '../services/confluenceAccess';

const resolver = new Resolver();

async function checkJiraAdmin(userId) {
  try {
    const client = userId ? api.asUser(userId) : api.asUser();
    const response = await client.requestJira(
      route`/rest/api/3/mypermissions?permissions=ADMINISTER`,
    );
    if (!response.ok) {
      return false;
    }
    const data = await response.json();
    return Boolean(data?.permissions?.ADMINISTER?.havePermission);
  } catch {
    return false;
  }
}

async function requireJiraAdmin(userId) {
  const isAdmin = await checkJiraAdmin(userId);
  if (!isAdmin) {
    throw new Error('Jira administrator permission is required to modify gridproof settings or sample data.');
  }
}

async function getVisibleIssue(issueKey) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,project,status,assignee`,
  );
  if (response.status === 403 || response.status === 404) {
    return { issue: null, status: response.status };
  }
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Reading Jira issue ${issueKey} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }
  return { issue: await response.json(), status: response.status };
}

function defaultProject(projects) {
  return projects.find((project) => project.projectTypeKey === 'service_desk') ?? projects[0] ?? null;
}

function defaultSpace(spaces) {
  return spaces[0] ?? null;
}

function settingsForAccessibleTargets(settings, targets, targetsAvailable) {
  const config = normalizeConfig(settings);
  if (!targetsAvailable) {
    return config;
  }
  if (config.targetProjectKey && !targets.projects.some((project) => project.key === config.targetProjectKey)) {
    config.targetProjectKey = null;
  }
  if (Array.isArray(config.rfiProjects) && config.rfiProjects.length > 0) {
    config.rfiProjects = config.rfiProjects.filter((key) =>
      targets.projects.some((project) => project.key === key),
    );
  }
  if (config.targetSpaceId && !targets.spaces.some((space) => String(space.id) === String(config.targetSpaceId))) {
    config.targetSpaceId = null;
  }
  return config;
}

function getBallInCourt(status, issue, analysis) {
  if (status === 'awaiting_clarification') {
    return 'Coordinator / Subcontractor';
  }
  if (status === 'awaiting_review') {
    return issue?.fields?.assignee?.displayName
      ?? analysis?.suggestedReviewer?.displayName
      ?? 'Design Reviewer';
  }
  if (status === 'replied' || status === 'approved') {
    return 'Closed';
  }
  return 'gridproof Desk';
}

function buildClockSummary(clockEvents) {
  const start = clockEvents.find((event) => event.type === 'started');
  if (!Number.isInteger(start?.details?.responseDays)) {
    return null;
  }
  try {
    return {
      ...summarizeContractClock({
        events: clockEvents.map(({ type, at }) => ({
          type,
          at: `${at.replace(' ', 'T')}Z`,
        })),
        responseDays: start.details.responseDays,
        holidays: start.details.holidays ?? [],
      }),
      responseDays: start.details.responseDays,
    };
  } catch {
    return null;
  }
}

resolver.define('getSampleProjectStatus', async () => getSampleProjectStatus());

resolver.define('loadSampleProject', async (req) => {
  await requireJiraAdmin(req?.context?.accountId);
  await ensureRfiSchema();
  const settings = normalizeConfig(await getAppSettings());
  const targetProjectKey = req?.payload?.targetProjectKey ?? settings.targetProjectKey ?? null;
  const targetSpaceId = req?.payload?.targetSpaceId ?? settings.targetSpaceId ?? null;
  if (!targetProjectKey || !targetSpaceId) {
    throw new Error('Select both a Target Jira Project (Step 1) and a Target Confluence Spec Space (Step 2) before loading sample data.');
  }
  return loadSampleProject({
    targetProjectKey,
    targetSpaceId,
    responseDays: settings.responseDays,
    holidays: settings.holidays,
  });
});

resolver.define('removeSampleProject', async (req) => {
  await requireJiraAdmin(req?.context?.accountId);
  return removeSampleProject();
});

resolver.define('savePlumblineSettings', async (req) => {
  await requireJiraAdmin(req?.context?.accountId);
  await ensureRfiSchema();
  const current = normalizeConfig(await getAppSettings());
  const payload = req?.payload ?? {};
  const nextTargetSpaceId = payload.targetSpaceId === undefined
    ? current.targetSpaceId
    : payload.targetSpaceId;
  const targetSpaceChanged = nextTargetSpaceId !== current.targetSpaceId;
  const next = normalizeConfig({
    ...current,
    ...payload,
    fieldMap: { ...current.fieldMap, ...(payload.fieldMap ?? {}) },
    specPageIds: targetSpaceChanged ? [] : (payload.specPageIds ?? current.specPageIds),
    specIndexIncomplete: targetSpaceChanged ? false : current.specIndexIncomplete,
  });
  if (targetSpaceChanged) {
    for (const pageId of current.specPageIds) {
      await deleteSpecChunks(pageId);
    }
  }
  await saveAppSettings(next);
  return next;
});

resolver.define('indexConfiguredSpecs', async (req) => {
  await requireJiraAdmin(req?.context?.accountId);
  await ensureRfiSchema();
  const settings = normalizeConfig(await getAppSettings());
  const userId = req?.context?.accountId;
  if (!userId) {
    throw new Error('A signed-in Confluence user is required to index specification pages.');
  }
  let spaceIds = [...new Set(settings.specSpaces ?? [])];
  if (spaceIds.length === 0 && settings.targetSpaceId) {
    spaceIds = [settings.targetSpaceId];
  }
  if (spaceIds.length === 0) {
    const targets = await listAccessibleTargets();
    spaceIds = targets.spaces[0]?.id ? [targets.spaces[0].id] : [];
  }
  if (spaceIds.length === 0) {
    throw new Error('No accessible Confluence space is configured or available to index.');
  }

  let pagesIndexed = 0;
  let chunksIndexed = 0;
  let incomplete = false;
  const indexedPageIds = new Set();
  for (const spaceId of spaceIds) {
    const result = await listConfluencePagesInSpace(spaceId, userId);
    incomplete ||= result.incomplete;
    for (const page of result.pages) {
      const body = page.body?.atlas_doc_format?.value ?? page.body?.atlas_doc_format ?? null;
      if (!body || !page.version?.number) {
        continue;
      }
      const chunks = chunkSpecPage({
        pageId: page.id,
        pageTitle: page.title,
        versionNumber: page.version.number,
        body,
      });
      if (chunks.length === 0) {
        continue;
      }
      await saveSpecChunks(page.id, chunks);
      indexedPageIds.add(page.id);
      pagesIndexed += 1;
      chunksIndexed += chunks.length;
    }
  }

  for (const oldPageId of settings.specPageIds ?? []) {
    if (!indexedPageIds.has(oldPageId)) {
      await deleteSpecChunks(oldPageId);
    }
  }
  const nextSettings = {
    ...settings,
    specPageIds: [...indexedPageIds],
    specIndexIncomplete: incomplete,
  };
  await saveAppSettings(nextSettings);

  return { pagesIndexed, chunksIndexed, spaceIds, incomplete };
});

resolver.define('runHealthCheck', async (req) => {
  await ensureRfiSchema();
  const [settings, targets, chunks] = await Promise.all([
    getAppSettings().then(normalizeConfig),
    listAccessibleTargets().then((value) => ({ value, error: null }))
      .catch((error) => ({ value: { projects: [], spaces: [] }, error })),
    listSpecChunks(200).then((value) => ({ value, error: null }))
      .catch((error) => ({ value: [], error })),
  ]);
  const targetLists = targets.value;
  const specChunks = chunks.value;

  const configuredProject = targetLists.projects.find((project) => project.key === settings.targetProjectKey);
  const selectedProject = configuredProject ?? defaultProject(targetLists.projects);
  const configuredSpace = targetLists.spaces.find((space) => String(space.id) === String(settings.targetSpaceId));
  const selectedSpace = configuredSpace ?? defaultSpace(targetLists.spaces);
  const projectFound = Boolean(selectedProject);
  let spaceReadError = null;
  if (selectedSpace) {
    try {
      const userId = req?.context?.accountId;
      if (!userId) {
        throw new Error('A signed-in Confluence user is required to verify space access.');
      }
      await listConfluencePagesInSpace(selectedSpace.id, userId, 1);
    } catch (error) {
      spaceReadError = error;
    }
  }
  const spaceFound = Boolean(selectedSpace && !spaceReadError);
  const configuredPageIds = new Set(settings.specPageIds ?? []);
  const scopedSpecChunks = configuredPageIds.size > 0
    ? specChunks.filter((chunk) => configuredPageIds.has(chunk.pageId))
    : [];

  let twgReachable = false;
  let twgDetail = 'Unavailable; reviewer routing may be incomplete.';
  try {
    const userId = req?.context?.accountId;
    if (!userId) {
      throw new Error('A signed-in user is required for Teamwork Graph access.');
    }
    const userAri = userId.startsWith('ari:cloud:identity::user/')
      ? userId
      : `ari:cloud:identity::user/${userId}`;
    const response = await api.asUser(userId).requestTeamworkGraph(
      `query gridproof_health { atlassianUserAssignedJiraWorkItems(userId: ${JSON.stringify(userAri)}, first: 1) { edges { node { ... on JiraWorkItem { id } } } } }`,
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const result = await response.json();
    const edges = result.data?.atlassianUserAssignedJiraWorkItems?.edges;
    if (result.errors?.length || !Array.isArray(edges)) {
      throw new Error(result.errors?.[0]?.message ?? 'Unexpected Teamwork Graph response.');
    }
    twgReachable = true;
    twgDetail = 'Reviewer workload query succeeded for the current user.';
  } catch (error) {
    twgDetail = `Unavailable; reviewer routing may be incomplete (${error.message}).`;
    twgReachable = false;
  }

  return {
    checks: [
      {
        name: 'Jira Project Access',
        ok: projectFound,
        detail: targets.error
          ? `Jira project lookup failed; results may be incomplete (${targets.error.message}).`
          : configuredProject
            ? `Connected (${configuredProject.key}).`
            : selectedProject && settings.targetProjectKey
              ? `Configured project ${settings.targetProjectKey} is unavailable; Auto-select will use ${selectedProject.key} (${selectedProject.name}).`
              : selectedProject
                ? `Auto-select will use ${selectedProject.key} (${selectedProject.name}).`
            : 'No accessible Jira project found; select one in Step 1.',
      },
      {
        name: 'Confluence Spec Space',
        ok: spaceFound,
        detail: targets.error
          ? `Confluence space lookup failed; results may be incomplete (${targets.error.message}).`
          : spaceReadError
            ? `Configured Confluence space could not be read (${spaceReadError.message}).`
            : configuredSpace
              ? `Readable (${configuredSpace.name}, ${configuredSpace.id}).`
              : selectedSpace && settings.targetSpaceId
                ? `Configured space ${settings.targetSpaceId} is unavailable; Auto-select will use readable space ${selectedSpace.name} (${selectedSpace.id}).`
                : selectedSpace
                  ? `Auto-select will use readable space ${selectedSpace.name} (${selectedSpace.id}).`
                  : 'No accessible Confluence space found; select one in Step 3.',
      },
      {
        name: 'Indexed Spec Chunks',
        ok: scopedSpecChunks.length > 0 && !chunks.error,
        detail: chunks.error
          ? `Spec index read failed; results may be incomplete (${chunks.error.message}).`
          : scopedSpecChunks.length > 0
            ? `${scopedSpecChunks.length} section chunk(s) are indexed for configured page(s) (${configuredPageIds.size} page ID(s)).`
            : specChunks.length > 0
              ? `${specChunks.length} chunk(s) exist, but none are mapped to configured spec page IDs; re-index Specs for the selected space.`
            : 'No spec chunks indexed yet; click Re-index Specs.',
      },
      {
        name: 'Teamwork Graph API',
        ok: twgReachable,
        detail: twgDetail,
      },
      {
        name: 'Reply Mode',
        ok: true,
        detail: `Configured: ${settings.replyMode} (human approval required).`,
      },
    ],
  };
});

async function listProjectIssueTypes(projectId) {
  if (!projectId) {
    return [];
  }
  try {
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issuetype/project?projectId=${projectId}`,
    );
    if (!response?.ok) {
      return [];
    }
    const items = await response.json();
    if (!Array.isArray(items)) {
      return [];
    }
    return [...new Set(items.filter((t) => !t?.subtask && t?.name).map((t) => String(t.name)))];
  } catch {
    return [];
  }
}

async function listJiraGroups() {
  try {
    const response = await api.asUser().requestJira(
      route`/rest/api/3/groups/picker?maxResults=50`,
    );
    if (!response?.ok) {
      return [];
    }
    const payload = await response.json();
    const groups = Array.isArray(payload?.groups) ? payload.groups : [];
    return [...new Set(groups.map((g) => g?.name).filter(Boolean))];
  } catch {
    return [];
  }
}

resolver.define('getProjectIssueTypes', async (req) => {
  const projectKey = req?.payload?.projectKey;
  if (!projectKey) {
    return { issueTypes: [] };
  }
  const targets = await listAccessibleTargets().catch(() => ({ projects: [] }));
  const project = (targets.projects ?? []).find((p) => p.key === projectKey);
  if (!project?.id) {
    return { issueTypes: [] };
  }
  return { issueTypes: await listProjectIssueTypes(project.id) };
});

resolver.define('getGlobalPageData', async (req) => {
  await ensureRfiSchema();
  const [sampleStatus, settings, targetResult, storedRecords, isAdmin] = await Promise.all([
    getSampleProjectStatus(),
    getAppSettings(),
    listAccessibleTargets().then((value) => ({ value, error: null }))
      .catch((error) => ({ value: { projects: [], spaces: [] }, error: error.message })),
    listRfiRecords(100),
    checkJiraAdmin(req?.context?.accountId),
  ]);
  const allCitations = storedRecords.length > 0
    ? await listAllCitations(500, storedRecords.map((record) => record.issue_key))
    : [];
  const targets = targetResult.value;
  const visibleSettings = settingsForAccessibleTargets(settings, targets, !targetResult.error);
  const activeProject = (targets.projects ?? []).find((p) => p.key === visibleSettings.targetProjectKey)
    ?? (targets.projects ?? [])[0]
    ?? null;
  const [projectIssueTypes, availableGroups] = await Promise.all([
    listProjectIssueTypes(activeProject?.id),
    listJiraGroups(),
  ]);

  const rows = [];
  const issueMap = new Map();
  const allRecordKeys = storedRecords.map((r) => r.issue_key).filter(Boolean);
  for (let i = 0; i < allRecordKeys.length; i += 50) {
    const batch = allRecordKeys.slice(i, i + 50);
    const jql = `key in (${batch.map((k) => `"${k}"`).join(', ')})`;
    let batchOk = false;
    try {
      const searchRes = await api.asUser().requestJira(
        route`/rest/api/3/search/jql?jql=${jql}&maxResults=${batch.length}&fields=summary,status,assignee,project`,
      );
      if (searchRes?.ok) {
        const result = await searchRes.json();
        if (Array.isArray(result?.issues) && result.issues.length === batch.length) {
          batchOk = true;
          for (const issue of result.issues) {
            if (issue?.key) {
              issueMap.set(issue.key, { issue, status: 200 });
            }
          }
        }
      }
    } catch {
      batchOk = false;
    }
    if (!batchOk) {
      const fallbackResults = await Promise.all(
        batch.map(async (key) => ({ key, result: await getVisibleIssue(key) })),
      );
      for (const { key, result } of fallbackResults) {
        issueMap.set(key, result);
      }
    }
  }

  const issueChecks = await Promise.all(
    storedRecords.map(async (record) => {
      const issueResult = issueMap.get(record.issue_key) ?? { issue: null, status: 404 };
      if (!issueResult.issue) {
        return { record, issue: null, issueAccessStatus: issueResult.status };
      }
      const [propertyResult, clockEvents] = await Promise.all([
        getRfiProperty(record.issue_key)
          .then((value) => ({ value, error: null }))
          .catch((error) => ({ value: null, error: error.message })),
        listClockEvents(record.issue_key),
      ]);
      return {
        record,
        issue: issueResult.issue,
        issueAccessStatus: issueResult.status,
        property: propertyResult.value,
        propertyError: propertyResult.error,
        clockEvents,
      };
    }),
  );

  const visibleKeys = new Set();
  for (const entry of issueChecks) {
    if (!entry.issue) {
      continue;
    }
    const { record, issue, property, propertyError, clockEvents } = entry;
    visibleKeys.add(record.issue_key);
    const status = property?.status ?? record.status;
    const analysis = property?.analysis ?? record.analysis ?? {};
    const events = property?.clockEvents ?? clockEvents ?? [];
    const clockSummary = buildClockSummary(events);

    rows.push({
      issueKey: record.issue_key,
      summary: issue.fields?.summary ?? record.issue_key,
      projectKey: issue.fields?.project?.key ?? analysis.projectKey ?? null,
      jiraStatus: issue.fields?.status?.name ?? null,
      assignee: issue.fields?.assignee?.displayName ?? null,
      analysisStatus: status,
      discipline: analysis.discipline ?? 'unclassified',
      urgency: analysis.urgency ?? 'normal',
      costImpact: Boolean(analysis.impactFlags?.costImpact),
      scheduleImpact: Boolean(analysis.impactFlags?.scheduleImpact),
      hasStaleRuling: (analysis.matchedPrecedents ?? []).some((p) => p.stale) || (analysis.specUpdateAlerts?.length ?? 0) > 0,
      evidenceComplete: analysis.evidenceComplete === true,
      flaggedCount: analysis.flaggedCount ?? 0,
      overrideUsed: Boolean(analysis.overrideUsed),
      governingSource: analysis.governingSource ?? null,
      suggestedReviewer: analysis.suggestedReviewer?.displayName ?? null,
      ballInCourt: getBallInCourt(status, issue, analysis),
      clockSummary,
      updatedAt: property?.updatedAt ?? record.updated_at,
    });
  }

  const redactedHotspots = allCitations.length > 0
    ? await redactInaccessibleConfluenceData({ citations: allCitations })
    : { restrictedPageIds: [] };
  const restrictedPageIds = new Set((redactedHotspots?.restrictedPageIds ?? []).map(String));

  const hotspotMap = new Map();
  for (const citation of allCitations) {
    if (!visibleKeys.has(citation.issueKey)) {
      continue;
    }
    const safeTitle = restrictedPageIds.has(String(citation.pageId ?? ''))
      ? 'Restricted Confluence Page'
      : citation.pageTitle;
    const key = `${citation.sectionNumber}::${safeTitle}`;
    const current = hotspotMap.get(key) ?? {
      sectionNumber: citation.sectionNumber,
      pageTitle: safeTitle,
      count: 0,
      issues: [],
    };
    current.count += 1;
    if (!current.issues.includes(citation.issueKey)) {
      current.issues.push(citation.issueKey);
    }
    hotspotMap.set(key, current);
  }
  const specHotspots = [...hotspotMap.values()].sort((a, b) => b.count - a.count).slice(0, 10);

  const analyzedRows = rows.filter((r) => r.evidenceComplete);
  const cleanVerifiedRows = analyzedRows.filter((r) => (r.flaggedCount ?? 0) === 0);
  const isDueSoon = (r) => Boolean(
    r.clockSummary
    && !r.clockSummary.overdue
    && r.clockSummary.status === 'running'
    && Number.isInteger(r.clockSummary.responseDays)
    && Number.isInteger(r.clockSummary.elapsedBusinessDays)
    && (r.clockSummary.responseDays - r.clockSummary.elapsedBusinessDays) <= 1,
  );
  const summary = {
    total: rows.length,
    awaitingClarification: rows.filter((r) => r.analysisStatus === 'awaiting_clarification').length,
    awaitingReview: rows.filter((r) => r.analysisStatus === 'awaiting_review').length,
    replied: rows.filter((r) => r.analysisStatus === 'replied').length,
    overdue: rows.filter((r) => r.clockSummary?.overdue).length,
    dueSoon: rows.filter(isDueSoon).length,
    overdueOrDueSoon: rows.filter((r) => r.clockSummary?.overdue || isDueSoon(r)).length,
    staleRulingsFlagged: rows.filter((r) => r.hasStaleRuling).length,
    verificationPassRate: analyzedRows.length > 0
      ? `${Math.round((cleanVerifiedRows.length / analyzedRows.length) * 100)}%`
      : '—',
    inaccessibleCount: issueChecks.filter((entry) => !entry.issue).length,
    permissionDeniedCount: issueChecks.filter((entry) => entry.issueAccessStatus === 403).length,
    notFoundOrHiddenCount: issueChecks.filter((entry) => entry.issueAccessStatus === 404).length,
    recordsTruncated: storedRecords.length === 100,
    citationsTruncated: allCitations.length === 500,
    propertyReadFailures: issueChecks.filter((entry) => entry.propertyError).length,
  };

  const incompleteNotices = [];
  if (targetResult.error) {
    incompleteNotices.push(`Jira/Confluence project discovery failed; target options may be incomplete (${targetResult.error}).`);
  }
  if (summary.recordsTruncated) {
    incompleteNotices.push('The RFI Log is showing the latest 100 stored records; additional records may be omitted.');
  }
  if (summary.citationsTruncated) {
    incompleteNotices.push('Spec hotspot counts use at most 500 stored citations; additional citations may be omitted.');
  }
  if (summary.propertyReadFailures > 0) {
    incompleteNotices.push(`${summary.propertyReadFailures} Jira issue property read(s) failed; SQL fallback data is shown and may be stale.`);
  }

  return {
    sampleStatus,
    settings: visibleSettings,
    targets,
    projectIssueTypes,
    availableGroups,
    rows,
    specHotspots,
    summary,
    incompleteNotices,
    isAdmin,
  };
});

function csvEscape(value) {
  const str = String(value ?? '');
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

resolver.define('createSpecGapTask', async (req) => {
  await ensureRfiSchema();
  const { sectionNumber, pageTitle, issueKeys = [] } = req?.payload ?? {};
  if (!sectionNumber || typeof sectionNumber !== 'string') {
    throw new Error('A specification section number is required.');
  }

  const [settings, existingGapTasks, targets] = await Promise.all([
    getAppSettings().then(normalizeConfig),
    getAppSettings('spec_gap_tasks'),
    listAccessibleTargets(),
  ]);

  const map = existingGapTasks && typeof existingGapTasks === 'object' ? existingGapTasks : {};
  const cacheKey = `${sectionNumber}::${pageTitle ?? ''}`;
  if (map[cacheKey]?.issueKey) {
    return { created: false, duplicate: true, issueKey: map[cacheKey].issueKey };
  }

  const projectKey = settings.targetProjectKey ?? settings.rfiProjects?.[0] ?? targets.projects[0]?.key;
  const project = targets.projects.find((p) => p.key === projectKey) ?? targets.projects[0];
  if (!project?.id || !project?.key) {
    throw new Error('No accessible target Jira project is configured for creating a Spec Gap task.');
  }

  const typesRes = await api.asUser().requestJira(
    route`/rest/api/3/issuetype/project?projectId=${project.id}`,
  );
  if (!typesRes.ok) {
    throw new Error(`Could not load issue types for ${project.key}.`);
  }
  const issueTypes = await typesRes.json();
  const configuredType = settings.rfiIssueTypes?.[0]?.toLowerCase();
  const issueType = issueTypes.find((t) => !t.subtask && configuredType && t.name?.toLowerCase() === configuredType)
    ?? issueTypes.find((t) => !t.subtask && /^task$/i.test(t.name))
    ?? issueTypes.find((t) => !t.subtask);
  if (!issueType?.id) {
    throw new Error(`No usable non-subtask issue type found in ${project.key}.`);
  }

  const summary = `Spec Gap: Section ${sectionNumber}${pageTitle ? ` (${pageTitle})` : ''}`;
  const descriptionText = `Design team review requested for Specification Section ${sectionNumber}.\nCited by RFIs: ${issueKeys.length ? issueKeys.join(', ') : 'None listed'}.`;
  const createRes = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        project: { key: project.key },
        issuetype: { id: issueType.id },
        summary,
        description: {
          type: 'doc',
          version: 1,
          content: descriptionText.split('\n').map((text) => ({
            type: 'paragraph',
            content: [{ type: 'text', text }],
          })),
        },
      },
    }),
  });
  if (!createRes.ok) {
    const details = await createRes.text();
    throw new Error(`Creating Spec Gap task failed with HTTP ${createRes.status}${details ? `: ${details}` : '.'}`);
  }
  const created = await createRes.json();
  map[cacheKey] = { issueKey: created.key, createdAt: new Date().toISOString() };
  await saveAppSettings(map, 'spec_gap_tasks');

  return { created: true, duplicate: false, issueKey: created.key };
});

resolver.define('exportRfiAuditCsv', async () => {
  await ensureRfiSchema();
  const records = await listRfiRecords(100);
  const header = [
    'RFI Key',
    'Question',
    'Governing Source',
    'Governing Version',
    'Citations',
    'Verified Count',
    'Flagged Count',
    'Reviewer',
    'Approver',
    'Approval Time',
    'Due Date',
    'Answered Date',
  ].join(',');

  const lines = [header];
  for (const record of records) {
    const { issue } = await getVisibleIssue(record.issue_key);
    if (!issue) {
      continue;
    }
    const [property, clockEvents] = await Promise.all([
      getRfiProperty(record.issue_key).catch(() => null),
      listClockEvents(record.issue_key),
    ]);
    const rawAnalysis = record.analysis ?? property?.analysis ?? {};
    const { analysis } = await redactInaccessibleConfluenceData({ analysis: rawAnalysis });
    const events = clockEvents?.length ? clockEvents : (property?.clockEvents ?? []);
    const clockSummary = buildClockSummary(events);
    const closedEvent = events.find((e) => e.type === 'closed');
    const citations = (analysis?.verifiedCitations ?? [])
      .map((c) => `[${c.marker}] ${c.restricted ? 'Restricted Confluence Page' : c.title}`)
      .join('; ');

    lines.push([
      record.issue_key,
      analysis?.questionText ?? issue.fields?.summary ?? '',
      analysis?.governingSource ?? '',
      analysis?.specVersion ? `v${analysis.specVersion}` : '',
      citations,
      analysis?.verifiedCount ?? (analysis?.verifiedCitations?.length ?? 0),
      analysis?.flaggedCount ?? 0,
      analysis?.assignedReviewer?.displayName ?? analysis?.suggestedReviewer?.displayName ?? issue.fields?.assignee?.displayName ?? '',
      analysis?.approvedByName ?? analysis?.approvedBy ?? '',
      analysis?.approvedAt ?? '',
      clockSummary?.deadlineDate ?? '',
      closedEvent?.at ?? analysis?.approvedAt ?? '',
    ].map(csvEscape).join(','));
  }

  return { csv: lines.join('\n'), rowCount: lines.length - 1 };
});

export const handler = resolver.getDefinitions();
