import { nextSampleStep } from './sampleTransition';
import api, { route } from '@forge/api';
import {
  listSeedResources,
  recordSeedResource,
  deleteRfiData,
  deleteSpecChunks,
  ensureRfiSchema,
  getAppSettings,
  listSampleRfiRecords,
  removeSeedResource,
  saveApprovedRuling,
  saveClockEvent,
  saveRfiAnalysis,
  saveAppSettings,
  saveVerifiedCitation,
} from './rfiStore';
import { syncRfiProperty } from './rfiProperty';
import { isEligibleHumanUser } from './reviewerRouter';
import { uploadSampleDrawing, uploadScenarioMediaPair } from './sampleDrawing';

// Keep internal sample label stable so Remove Sample cleans up existing seeded resources.
const SAMPLE_LABEL = 'gridproof-sample';
const SAMPLE_SPEC_TITLE = 'gridproof Sample Spec Book';

const HISTORICAL_RFIS = [
  ['Answered RFI-01: Concrete curing protection', 'Approved answer: Maintain moist curing for seven days unless the approved mix submittal requires longer.'],
  ['Answered RFI-02: Reinforcement cover at slab edge', 'Approved answer: Use the cover dimension shown in the governing structural detail for the applicable exposure condition.'],
  ['Answered RFI-03: Firestop at cable tray penetration', 'Approved answer: Provide a tested firestop assembly matching the rated wall, opening, and cable-tray configuration.'],
  ['Answered RFI-04: Duct clearance above corridor ceiling', 'Approved answer: Coordinate the duct elevation with the reflected ceiling plan and preserve access to the adjacent fire damper.'],
];

const SHOWCASE_RFIS = [
  {
    summary: '[RFI-12] Level 1 slab-on-grade vapor retarder lap',
    description: 'Confirm minimum lap splice and tape requirement for Level 1 vapor retarder at Grid A2 against Spec 03 30 00.',
    status: 'replied',
    discipline: 'structural',
    urgency: 'normal',
    sectionNumber: '03 30 00',
    governingSource: '03 30 00 Cast-in-Place Concrete',
    specText: 'Typical Level 3 floor slabs are 225 mm thick and use concrete with a specified compressive strength of 35 MPa.',
    draft: 'Coordinate slab openings and embedded services with the approved structural drawings before placement [SPEC-03-30-00].',
    officialReply: 'Typical Level 3 floor slabs are 225 mm thick and use concrete with a specified compressive strength of 35 MPa; coordinate slab openings and embedded services with the approved structural drawings before placement [SPEC-03-30-00].',
    daysAgo: 6,
    drawingKey: 'rebar',
  },
  {
    summary: '[RFI-13] Fire damper access door framing at Corridor C1',
    description: 'Confirm required access door size and framing clearance for rated fire damper at Level 2 Corridor C1 on Drawing M-302 against Section 23 05 00.',
    status: 'replied',
    discipline: 'mechanical',
    urgency: 'normal',
    sectionNumber: '23 05 00',
    governingSource: '23 05 00 Common Work Results for HVAC',
    specText: 'Maintain access to dampers, valves, and serviceable equipment after ceiling installation.',
    draft: 'Maintain access to dampers, valves, and serviceable equipment after ceiling installation [SPEC-23-05-00].',
    officialReply: 'Maintain access to dampers, valves, and serviceable equipment after ceiling installation per Section 23 05 00 [SPEC-23-05-00].',
    daysAgo: 5,
    drawingKey: 'hvac',
  },
  {
    summary: '[RFI-14] Post-tensioned slab anchor pocket grout strength',
    description: 'Verify minimum compressive strength for non-shrink grout at Level 3 post-tensioned anchor pockets Grid B2 against Section 03 30 00.',
    status: 'replied',
    discipline: 'structural',
    urgency: 'normal',
    sectionNumber: '03 30 00',
    governingSource: '03 30 00 Cast-in-Place Concrete',
    specText: 'Typical Level 3 floor slabs are 225 mm thick and use concrete with a specified compressive strength of 35 MPa.',
    draft: 'Use concrete with a specified compressive strength of 35 MPa per Section 03 30 00 [SPEC-03-30-00].',
    officialReply: 'Fill anchor pockets with grout meeting the 35 MPa specified compressive strength requirement in Section 03 30 00 [SPEC-03-30-00].',
    daysAgo: 4,
  },
  {
    summary: '[RFI-15] Rated shaft wall perimeter firestop assembly',
    description: 'Confirm tested firestop assembly at Level 1 Shaft A3 perimeter joint against Section 07 84 00.',
    status: 'replied',
    discipline: 'fire-life-safety',
    urgency: 'normal',
    sectionNumber: '07 84 00',
    governingSource: '07 84 00 Firestopping',
    specText: 'Seal penetrations through fire-resistance-rated assemblies with a 2 hr tested system per UL 1479 and ASTM E814 suitable for mixed copper and PVC services.',
    draft: 'Seal penetrations through fire-resistance-rated assemblies with a 2 hr tested system per UL 1479 and ASTM E814 [SPEC-07-84-00].',
    officialReply: 'Install a 2 hr tested system per UL 1479 and ASTM E814 and record the system identifier for inspection [SPEC-07-84-00].',
    daysAgo: 3,
  },
  {
    summary: '[RFI-18] Level 2 corridor duct clearance at fire damper',
    description: 'Confirm minimum ceiling clearance for supply duct at Level 2 Corridor C3 fire damper on Drawing M-302 against Section 23 05 00.',
    status: 'awaiting_review',
    discipline: 'mechanical',
    urgency: 'high',
    sectionNumber: '23 05 00',
    governingSource: '23 05 00 Common Work Results for HVAC',
    specText: 'Maintain access to dampers, valves, and serviceable equipment after ceiling installation.',
    draft: 'Coordinate mechanical sleeves and openings with structural framing before installation and maintain access to dampers, valves, and serviceable equipment after ceiling installation [SPEC-23-05-00].',
    daysAgo: 6,
    drawingKey: 'hvac',
  },
  {
    summary: '[RFI-19] Slab edge reinforcement cover at Grid D4',
    description: 'Verify concrete cover and embedded conduit coordination at Level 3 Grid D4 on Drawing S-305 against Section 03 30 00.',
    status: 'awaiting_review',
    discipline: 'structural',
    urgency: 'normal',
    sectionNumber: '03 30 00',
    governingSource: '03 30 00 Cast-in-Place Concrete',
    specText: 'Coordinate slab openings and embedded services with the approved structural drawings before placement.',
    draft: 'Coordinate slab openings and embedded services with the approved structural drawings before placement [SPEC-03-30-00].',
    daysAgo: 1,
    drawingKey: 'rebar',
  },
  {
    summary: '[RFI-20] Cable tray penetration sleeve at Electrical Room E2',
    description: 'Confirm 2 hr rated firestop sleeve assembly for electrical cable tray penetration at Level 2 Electrical Room Grid E2 against Section 07 84 00.',
    status: 'awaiting_review',
    discipline: 'electrical',
    urgency: 'normal',
    sectionNumber: '07 84 00',
    governingSource: '07 84 00 Firestopping',
    specText: 'Seal penetrations through fire-resistance-rated assemblies with a 2 hr tested system per UL 1479 and ASTM E814 suitable for mixed copper and PVC services.',
    draft: 'Seal penetrations through fire-resistance-rated assemblies with a 2 hr tested system per UL 1479 and ASTM E814 and record the system identifier for inspection [SPEC-07-84-00].',
    daysAgo: 2,
  },
  {
    summary: '[RFI-21] Rooftop unit curb vibration isolation detail',
    description: 'Confirm spring isolator deflection requirement for rooftop unit curb. Equipment tag and drawing sheet were omitted; clarify before finalizing review.',
    status: 'awaiting_clarification',
    discipline: 'mechanical',
    urgency: 'normal',
    sectionNumber: '23 05 00',
    missingInformation: ['Affected drawing sheet or equipment tag'],
    daysAgo: 1,
  },
];

const OVERDUE_REVIEW_RFI = {
  summary: '[RFI-17] Firestop sealant at Level 2 Shaft B2',
  description: 'Confirm listed 2 hr firestop assembly per UL 1479 for mixed copper and PVC pipes at Level 2 Shaft Grid B2 against Section 07 84 00.',
};

const CHANGE_ORDER = {
  summary: 'CO-04 Approved change: Level 3 Server Room Grid B4 slab thickness',
  description: 'APPROVED CHANGE ORDER CO-04. For the Level 3 Server Room at Grid B4 only, supersede the typical 225 mm slab thickness in Specification Section 03 30 00 with a 250 mm slab. This change does not apply outside the stated zone.',
};

const TEST_RFI = {
  summary: '[RFI-7] Drawing S-204 slab thickness discrepancy',
  description: 'Drawing S-204 shows a 200 mm concrete slab on Level 3, but Spec 03 30 00 says 225 mm. Which governs for pour next week?\n\nLocation (grid/zone) was intentionally omitted; request this clarification before recommending a governing detail.',
};

const SPEC_SECTIONS = [
  {
    heading: '03 30 00 — Cast-in-Place Concrete',
    paragraphs: [
      'Typical Level 3 floor slabs are 225 mm thick and use concrete with a specified compressive strength of 35 MPa.',
      'Coordinate slab openings and embedded services with the approved structural drawings before placement.',
    ],
  },
  {
    heading: '23 05 00 — Common Work Results for HVAC',
    paragraphs: [
      'Coordinate mechanical sleeves and openings with structural framing before installation.',
      'Maintain access to dampers, valves, and serviceable equipment after ceiling installation.',
    ],
  },
  {
    heading: '07 84 00 — Firestopping',
    paragraphs: [
      'Seal penetrations through fire-resistance-rated assemblies with a 2 hr tested system per UL 1479 and ASTM E814 suitable for mixed copper and PVC services.',
      'Record the system identifier and installation location for inspection.',
    ],
  },
];

function adfDocument(paragraphs) {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.filter(Boolean).map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  };
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function specStorage() {
  return SPEC_SECTIONS.flatMap(({ heading, paragraphs }) => [
    `<h2>${escapeHtml(heading)}</h2>`,
    ...paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`),
  ]).join('');
}

async function readJson(response, operation) {
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`${operation} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export async function listAccessibleTargets() {
  const [projectResponse, spacesResponse] = await Promise.all([
    api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=50`),
    api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=100`),
  ]);
  const [projectPage, spacesPage] = await Promise.all([
    readJson(projectResponse, 'Finding Jira projects'),
    readJson(spacesResponse, 'Finding Confluence spaces'),
  ]);

  const projects = (projectPage.values ?? []).map((project) => ({
    id: project.id,
    key: project.key,
    name: project.name,
    projectTypeKey: project.projectTypeKey,
  }));
  const spaces = (spacesPage.results ?? []).map((space) => ({
    id: space.id,
    key: space.key,
    name: space.name,
  }));

  return { projects, spaces };
}

async function findSeedTargets({ targetProjectKey, targetSpaceId } = {}) {
  const [projectResponse, spacesResponse] = await Promise.all([
    api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=50`),
    api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=100`),
  ]);
  const [projectPage, spacesPage] = await Promise.all([
    readJson(projectResponse, 'Finding a Jira project'),
    readJson(spacesResponse, 'Finding a Confluence space'),
  ]);

  const projects = projectPage.values ?? [];
  const selectedProject = targetProjectKey
    ? projects.find((candidate) => candidate.key === targetProjectKey)
    : null;
  const orderedProjects = [
    ...(selectedProject ? [selectedProject] : []),
    ...projects.filter((candidate) => candidate.key !== targetProjectKey && candidate.projectTypeKey === 'service_desk'),
    ...projects.filter((candidate) => candidate.key !== targetProjectKey && candidate.projectTypeKey !== 'service_desk'),
  ];
  const spaces = spacesPage.results ?? [];
  const space = (targetSpaceId ? spaces.find((candidate) => candidate.id === targetSpaceId) : null) ?? spaces[0];
  if (!orderedProjects.some((candidate) => candidate.key)) {
    throw new Error('No Jira project is available to the current user. Grant project access and retry.');
  }
  if (!space?.id) {
    throw new Error('No Confluence space is available to the current user. Grant space access and retry.');
  }

  return { projects: orderedProjects, space };
}

async function findIssueType(project) {
  if (!project?.id || !project?.key) {
    return null;
  }

  const response = await api.asUser().requestJira(
    route`/rest/api/3/issuetype/project?projectId=${project.id}`,
  );
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Finding issue types for ${project.key} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }
  const issueTypes = await response.json();
  if (!Array.isArray(issueTypes)) {
    throw new Error(`Finding issue types for ${project.key} returned an unexpected response.`);
  }
  const selected = issueTypes.find((type) => /^task$/i.test(type.name) && !type.subtask)
    ?? issueTypes.find((type) => !type.subtask);
  return selected?.id ? selected : null;
}

async function findCreatableProject(projects) {
  for (const project of projects) {
    if (!project.key || !project.id) {
      continue;
    }

    const issueType = await findIssueType(project);
    if (issueType) {
      return { project, issueType };
    }
  }

  throw new Error('No accessible Jira project has an issue type this account can create. Ask a Jira admin to grant Create Issues permission in a project and retry.');
}

async function createConfluenceSpec(spaceId) {
  const response = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spaceId,
      status: 'current',
      title: SAMPLE_SPEC_TITLE,
      body: { representation: 'storage', value: specStorage() },
    }),
  });
  const createdPage = await readJson(response, 'Creating the sample Confluence specification');
  const updateResponse = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${createdPage.id}`, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: createdPage.id,
      status: 'current',
      title: SAMPLE_SPEC_TITLE,
      body: { representation: 'storage', value: specStorage() },
      version: { number: (createdPage.version?.number ?? 1) + 1, message: 'Sample spec revision 2' },
    }),
  });
  return updateResponse.ok
    ? readJson(updateResponse, 'Updating sample Confluence specification to version 2')
    : createdPage;
}

async function findHumanAssignees(projectKey) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/user/assignable/search?project=${projectKey}&maxResults=10`,
  );
  if (!response.ok) {
    return [];
  }
  const users = await response.json();
  return Array.isArray(users) ? users.filter((user) => isEligibleHumanUser(user)) : [];
}

function inferSampleDiscipline(text) {
  if (/firestop|rated wall|fire damper/i.test(text)) {
    return 'fire-life-safety';
  }
  if (/duct|hvac|mechanical|curb|damper|pipe/i.test(text)) {
    return 'mechanical';
  }
  return 'structural';
}

async function createIssue(projectKey, issueTypeId, summary, description, assigneeAccountId = null, extraLabels = []) {
  const fields = {
    project: { key: projectKey },
    issuetype: { id: issueTypeId },
    summary,
    description: adfDocument(description.split('\n')),
    labels: [...new Set([SAMPLE_LABEL, ...extraLabels])],
    ...(assigneeAccountId ? { assignee: { accountId: assigneeAccountId } } : {}),
  };
  const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  return readJson(response, `Creating sample Jira issue "${summary}"`);
}

async function transitionIssueToCompleted(issueKey, cachedPath = null) {
  const path = [];
  const names = cachedPath ? null : (await getAppSettings())?.approvedStatusNames;
  while (path.length < 4) {
    const endpoint = route`/rest/api/3/issue/${issueKey}/transitions`;
    let step;
    if (cachedPath) {
      step = { id: cachedPath[path.length], complete: path.length + 1 === cachedPath.length };
    } else {
      const response = await api.asUser().requestJira(endpoint);
      const page = await readJson(response, 'Finding sample workflow for ' + issueKey);
      step = nextSampleStep(page.transitions ?? [], names, new Set(path));
      if (!step) {
        const available = (page.transitions ?? []).map(t => t.to?.name).filter(Boolean).join(', ');
        throw new Error('No approval transition for ' + issueKey + '. Check approved statuses in Settings. Available destinations: ' + (available || 'none'));
      }
    }
    const response = await api.asUser().requestJira(endpoint, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ transition: { id: step.id } }),
    });
    if (!response.ok) {
      throw new Error('Completing sample issue ' + issueKey + ' failed with HTTP ' + response.status + '. Check required workflow fields.');
    }
    path.push(step.id);
    if (step.complete) return path;
  }
  throw new Error('Sample workflow did not reach an approved status within four transitions.');
}

async function deleteExternalResource(resource) {
  if (resource.resource_type === 'jira_issue') {
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${resource.external_id}`,
      { method: 'DELETE' },
    );
    if (response.status === 404) {
      return { status: 'not_found_or_hidden' };
    }
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Deleting Jira issue ${resource.external_id} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
    }
    return { status: 'deleted' };
  }

  if (resource.resource_type === 'confluence_page') {
    const response = await api.asUser().requestConfluence(
      route`/wiki/api/v2/pages/${resource.external_id}`,
      { method: 'DELETE' },
    );
    if (response.status === 404) {
      return { status: 'not_found_or_hidden' };
    }
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Deleting Confluence page ${resource.external_id} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
    }
    return { status: 'deleted' };
  }

  throw new Error(`Unknown seeded resource type: ${resource.resource_type}.`);
}

async function createTrackedResource({ resourceType, create, projectKey, created }) {
  const externalResource = await create();
  if (!externalResource?.id) {
    throw new Error(`The ${resourceType} API response did not contain a resource ID.`);
  }

  const resource = {
    id: externalResource.id,
    resource_type: resourceType,
    external_id: externalResource.key ?? externalResource.id,
    project_key: projectKey ?? null,
  };
  created.push(resource);
  resource.trackerId = await recordSeedResource({
    resourceType,
    externalId: resource.external_id,
    projectKey,
  });
  return externalResource;
}

async function rollbackCreated(created) {
  const failures = [];
  for (const resource of [...created].reverse()) {
    try {
      await deleteExternalResource(resource);
      if (resource.resource_type === 'jira_issue') {
        await deleteRfiData(resource.external_id);
      } else if (resource.resource_type === 'confluence_page') {
        await deleteSpecChunks(resource.external_id);
        await forgetIndexedPage(resource.external_id);
      }
      if (resource.trackerId) {
        await removeSeedResource(resource.trackerId);
      }
    } catch (error) {
      failures.push(error.message);
    }
  }
  return failures;
}

async function forgetIndexedPage(pageId) {
  const settings = await getAppSettings();
  if (!Array.isArray(settings.specPageIds) || !settings.specPageIds.includes(pageId)) {
    return;
  }
  await saveAppSettings({
    ...settings,
    specPageIds: settings.specPageIds.filter((id) => id !== pageId),
  });
}

export async function getSampleProjectStatus() {
  await ensureRfiSchema();
  const [resources, sampleRecords] = await Promise.all([
    listSeedResources(),
    listSampleRfiRecords(),
  ]);
  const trackedIssueKeys = new Set(
    resources.filter((resource) => resource.resource_type === 'jira_issue')
      .map((resource) => resource.external_id),
  );
  return {
    loaded: resources.length > 0 || sampleRecords.length > 0,
    resourceCount: resources.length,
    orphanedRfiRecordCount: sampleRecords.filter((record) => !trackedIssueKeys.has(record.issue_key)).length,
    resources,
  };
}

export async function loadSampleProject({
  targetProjectKey,
  targetSpaceId,
  responseDays = 5,
  holidays = [],
} = {}) {
  await ensureRfiSchema();
  const existing = await listSeedResources();
  if (existing.length > 0) {
    throw new Error('A gridproof sample is already loaded. Remove it before loading another sample.');
  }

  const created = [];
  let analysisIssueKey = null;
  try {
    const { projects, space } = await findSeedTargets({ targetProjectKey, targetSpaceId });
    const { project, issueType } = await findCreatableProject(projects);
    const specPage = await createTrackedResource({
      resourceType: 'confluence_page',
      create: () => createConfluenceSpec(space.id),
      created,
    });

    const changeOrder = await createTrackedResource({
      resourceType: 'jira_issue',
      projectKey: project.key,
      create: () => createIssue(project.key, issueType.id, CHANGE_ORDER.summary, CHANGE_ORDER.description),
      created,
    });
    const completionPath = await transitionIssueToCompleted(changeOrder.key);

    const humanAssignees = await findHumanAssignees(project.key);
    const historicalIssues = [];
    const batchSize = 5;
    for (let start = 0; start < HISTORICAL_RFIS.length; start += batchSize) {
      const batch = HISTORICAL_RFIS.slice(start, start + batchSize);
      const createdBatch = await Promise.all(
        batch.map(async ([summary, description], offset) => {
          const index = start + offset;
          const discipline = inferSampleDiscipline(`${summary} ${description}`);
          const assignee = humanAssignees.length > 0
            ? humanAssignees[index % humanAssignees.length]
            : null;
          const issue = await createTrackedResource({
            resourceType: 'jira_issue',
            projectKey: project.key,
            create: () => createIssue(
              project.key,
              issueType.id,
              summary,
              description,
              assignee?.accountId ?? null,
              [`disc-${discipline}`],
            ),
            created,
          });
          await transitionIssueToCompleted(issue.key, completionPath);
          await saveApprovedRuling({
            issueKey: issue.key,
            discipline,
            governingSource: discipline === 'structural'
              ? '03 30 00 — Cast-in-Place Concrete'
              : discipline === 'mechanical'
                ? '23 05 00 — Common Work Results for HVAC'
                : '07 84 00 — Firestopping',
            sourcePageId: specPage.id,
            sourceVersion: index === 0 ? 1 : (specPage.version?.number ?? 2),
            question: summary,
            answer: description,
            approvedBy: assignee?.displayName ?? assignee?.accountId ?? 'Sample Reviewer',
          });
          return issue.key;
        }),
      );
      historicalIssues.push(...createdBatch);
    }

    if (humanAssignees.length > 0) {
      await Promise.all([
        createTrackedResource({
          resourceType: 'jira_issue',
          projectKey: project.key,
          create: () => createIssue(
            project.key,
            issueType.id,
            'Site Task: Verify Grid C2 concrete slab embed layout',
            'Open field coordination task for structural reviewer workload.',
            humanAssignees[0].accountId,
          ),
          created,
        }),
        createTrackedResource({
          resourceType: 'jira_issue',
          projectKey: project.key,
          create: () => createIssue(
            project.key,
            issueType.id,
            'Site Task: Inspect corridor fire damper framing',
            'Open field coordination task for MEP/fire reviewer workload.',
            humanAssignees[1 % humanAssignees.length].accountId,
          ),
          created,
        }),
      ]);
    }

    const overdueRfi = await createTrackedResource({
      resourceType: 'jira_issue',
      projectKey: project.key,
      create: () => createIssue(
        project.key,
        issueType.id,
        OVERDUE_REVIEW_RFI.summary,
        OVERDUE_REVIEW_RFI.description,
        humanAssignees[0]?.accountId ?? null,
      ),
      created,
    });
    await uploadScenarioMediaPair(overdueRfi.key, 'firestop');
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await saveRfiAnalysis({
      issueKey: overdueRfi.key,
      status: 'awaiting_review',
      analysis: {
        sample: true,
        projectKey: project.key,
        discipline: 'fire-life-safety',
        urgency: 'high',
        specPageId: specPage.id,
        specPageTitle: specPage.title,
        specVersion: specPage.version?.number ?? 2,
        governingSource: '07 84 00 Firestopping',
        draft: 'Seal penetrations through fire-resistance-rated assemblies with a 2 hr tested system per UL 1479 and ASTM E814 suitable for mixed copper and PVC services [SPEC-07-84-00].',
        evidenceComplete: true,
        verifiedCitations: [{
          marker: 'SPEC-07-84-00',
          sourceType: 'confluence',
          pageId: specPage.id,
          pageTitle: specPage.title,
          versionNumber: specPage.version?.number ?? 2,
          sectionNumber: '07 84 00',
          title: '07 84 00 Firestopping',
          text: 'Seal penetrations through fire-resistance-rated assemblies with a 2 hr tested system per UL 1479 and ASTM E814 suitable for mixed copper and PVC services.',
        }],
        impactFlags: { costImpact: false, scheduleImpact: true },
        ...(humanAssignees[0] ? {
          assignedReviewer: { accountId: humanAssignees[0].accountId, displayName: humanAssignees[0].displayName },
        } : {}),
      },
    });
    await saveClockEvent({
      issueKey: overdueRfi.key,
      type: 'started',
      at: tenDaysAgo,
      details: { responseDays, holidays },
    });
    if (typeof saveVerifiedCitation === 'function') {
      await saveVerifiedCitation({
        issueKey: overdueRfi.key,
        citation: {
          pageId: specPage.id,
          pageTitle: specPage.title,
          versionNumber: specPage.version?.number ?? 2,
          sectionNumber: '07 84 00',
          text: 'Seal penetrations through fire-resistance-rated assemblies with a 2 hr tested system per UL 1479 and ASTM E814 suitable for mixed copper and PVC services.',
        },
        verified: true,
      });
    }
    await syncRfiProperty(overdueRfi.key);

    for (let start = 0; start < SHOWCASE_RFIS.length; start += 4) {
      const batch = SHOWCASE_RFIS.slice(start, start + 4);
      await Promise.all(
        batch.map(async (item, offset) => {
          const i = start + offset;
          const assignee = humanAssignees.length > 0 ? humanAssignees[i % humanAssignees.length] : null;
          const issue = await createTrackedResource({
            resourceType: 'jira_issue',
            projectKey: project.key,
            create: () => createIssue(
              project.key,
              issueType.id,
              item.summary,
              item.description,
              item.status === 'awaiting_clarification' ? null : (assignee?.accountId ?? null),
              [`disc-${item.discipline}`],
            ),
            created,
          });
          const startedAt = new Date(Date.now() - item.daysAgo * 24 * 60 * 60 * 1000);
          const marker = `SPEC-${item.sectionNumber.replace(/\s+/g, '-')}`;
          const isClarification = item.status === 'awaiting_clarification';

          await Promise.all([
            item.status === 'replied' ? transitionIssueToCompleted(issue.key, completionPath) : Promise.resolve(),
            item.drawingKey
              ? uploadScenarioMediaPair(issue.key, item.drawingKey)
              : Promise.resolve(),
            saveRfiAnalysis({
              issueKey: issue.key,
              status: item.status,
              analysis: {
                sample: true,
                projectKey: project.key,
                discipline: item.discipline,
                urgency: item.urgency,
                specPageId: specPage.id,
                specPageTitle: specPage.title,
                specVersion: specPage.version?.number ?? 2,
                ...(isClarification
                  ? { missingInformation: item.missingInformation }
                  : {
                    governingSource: item.governingSource,
                    draft: item.draft,
                    ...(item.officialReply ? {
                      officialReply: item.officialReply,
                      approvedBy: assignee?.accountId ?? 'sample-reviewer',
                      approvedByName: assignee?.displayName ?? 'Sample Reviewer',
                      approvedAt: new Date().toISOString(),
                    } : {}),
                    evidenceComplete: true,
                    verifiedCount: 1,
                    flaggedCount: 0,
                    verifiedCitations: [{
                      marker,
                      sourceType: 'confluence',
                      pageId: specPage.id,
                      pageTitle: specPage.title,
                      versionNumber: specPage.version?.number ?? 2,
                      sectionNumber: item.sectionNumber,
                      title: item.governingSource,
                      text: item.specText,
                    }],
                  }),
                impactFlags: { costImpact: item.discipline === 'structural', scheduleImpact: item.urgency === 'high' },
                ...(assignee && !isClarification ? {
                  assignedReviewer: { accountId: assignee.accountId, displayName: assignee.displayName },
                } : {}),
              },
            }),
            saveClockEvent({
              issueKey: issue.key,
              type: 'started',
              at: startedAt,
              details: { responseDays, holidays },
            }),
            !isClarification && typeof saveVerifiedCitation === 'function'
              ? saveVerifiedCitation({
                issueKey: issue.key,
                citation: {
                  pageId: specPage.id,
                  pageTitle: specPage.title,
                  versionNumber: specPage.version?.number ?? 2,
                  sectionNumber: item.sectionNumber,
                  text: item.specText,
                },
                verified: true,
              })
              : Promise.resolve(),
            item.status === 'replied'
              ? saveClockEvent({
                issueKey: issue.key,
                type: 'closed',
                at: new Date(),
                details: { reason: 'Official reply approved and published.' },
              })
              : isClarification
                ? saveClockEvent({
                  issueKey: issue.key,
                  type: 'paused_for_clarification',
                  at: new Date(),
                  details: { reason: 'Clarification required before analysis.' },
                })
                : Promise.resolve(),
            item.status === 'replied'
              ? saveApprovedRuling({
                issueKey: issue.key,
                discipline: item.discipline,
                governingSource: item.governingSource,
                sourcePageId: specPage.id,
                sourceVersion: specPage.version?.number ?? 2,
                question: item.summary,
                answer: item.officialReply,
                approvedBy: assignee?.displayName ?? assignee?.accountId ?? 'Sample Reviewer',
              })
              : Promise.resolve(),
          ]);
          await syncRfiProperty(issue.key);
        }),
      );
    }

    const testRfi = await createTrackedResource({
      resourceType: 'jira_issue',
      projectKey: project.key,
      create: () => createIssue(project.key, issueType.id, TEST_RFI.summary, TEST_RFI.description),
      created,
    });

    analysisIssueKey = testRfi.key;
    await uploadScenarioMediaPair(testRfi.key, 's204');
    await saveRfiAnalysis({
      issueKey: testRfi.key,
      status: 'awaiting_clarification',
      analysis: {
        sample: true,
        projectKey: project.key,
        specPageId: specPage.id,
        changeOrderKey: changeOrder.key,
        missingInformation: ['Exact Grid/Zone location'],
      },
    });
    await saveClockEvent({
      issueKey: testRfi.key,
      type: 'started',
      at: new Date(Date.now() - 5000),
      details: { responseDays, holidays },
    });
    await saveClockEvent({
      issueKey: testRfi.key,
      type: 'paused_for_clarification',
      at: new Date(),
      details: { reason: 'Location omitted; clarification required before analysis.' },
    });
    await syncRfiProperty(testRfi.key);

    const existingSettings = await getAppSettings().catch(() => ({}));
    await saveAppSettings({
      ...existingSettings,
      targetProjectKey: project.key,
      targetSpaceId: space.id,
      rfiProjects: [project.key],
      specSpaces: [space.id],
      specPageIds: [specPage.id],
    });

    return {
      projectKey: project.key,
      projectName: project.name,
      confluenceSpaceName: space.name,
      specPageId: specPage.id,
      historicalIssueKeys: historicalIssues,
      changeOrderKey: changeOrder.key,
      testRfiKey: testRfi.key,
      resourceCount: created.length,
    };
  } catch (error) {
    const rollbackFailures = await rollbackCreated(created);
    if (analysisIssueKey) {
      try {
        await deleteRfiData(analysisIssueKey);
      } catch (cleanupError) {
        rollbackFailures.push(cleanupError.message);
      }
    }
    if (rollbackFailures.length > 0) {
      throw new Error(`${error.message} Rollback was incomplete: ${rollbackFailures.join('; ')}`);
    }
    throw error;
  }
}

export async function removeSampleProject() {
  await ensureRfiSchema();
  const [resources, sampleRecords] = await Promise.all([
    listSeedResources(),
    listSampleRfiRecords(),
  ]);
  const failures = [];
  const unconfirmedResources = [];
  const failedIssueKeys = new Set();
  const clearedIssueKeys = new Set();
  let removed = 0;

  for (const resource of resources) {
    try {
      const deleteResult = await deleteExternalResource(resource);
      if (deleteResult.status === 'not_found_or_hidden') {
        unconfirmedResources.push({
          resourceType: resource.resource_type,
          externalId: resource.external_id,
        });
      }
      if (resource.resource_type === 'jira_issue') {
        await deleteRfiData(resource.external_id);
        clearedIssueKeys.add(resource.external_id);
      } else if (resource.resource_type === 'confluence_page') {
        await deleteSpecChunks(resource.external_id);
        await forgetIndexedPage(resource.external_id);
      }
      await removeSeedResource(resource.id);
      removed += 1;
    } catch (error) {
      failures.push(error.message);
      if (resource.resource_type === 'jira_issue') {
        failedIssueKeys.add(resource.external_id);
      }
    }
  }

  for (const record of sampleRecords) {
    if (failedIssueKeys.has(record.issue_key) || clearedIssueKeys.has(record.issue_key)) {
      continue;
    }
    try {
      await deleteRfiData(record.issue_key);
      clearedIssueKeys.add(record.issue_key);
    } catch (error) {
      failures.push(`Clearing stored sample analysis for ${record.issue_key} failed: ${error.message}`);
    }
  }

  if (failures.length > 0) {
    throw new Error(`Removed ${removed} sample resources; ${failures.length} could not be removed: ${failures.join('; ')}`);
  }
  return { removed, clearedAnalyses: clearedIssueKeys.size, unconfirmedResources };
}

export const sampleContent = {
  historicalRfiCount: HISTORICAL_RFIS.length,
  changeOrder: CHANGE_ORDER,
  testRfi: TEST_RFI,
  specSections: SPEC_SECTIONS,
};
