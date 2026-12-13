jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

jest.mock('@forge/resolver', () => jest.fn().mockImplementation(() => {
  const handlers = {};
  return {
    define: (name, handler) => {
      handlers[name] = handler;
    },
    getDefinitions: () => handlers,
  };
}));

jest.mock('../services/rfiStore', () => ({
  ensureRfiSchema: jest.fn(),
  getAppSettings: jest.fn(),
  listAllCitations: jest.fn(),
  listClockEvents: jest.fn(),
  listRfiRecords: jest.fn(),
  listSpecChunks: jest.fn(),
  deleteSpecChunks: jest.fn(),
  saveSpecChunks: jest.fn(),
  saveAppSettings: jest.fn(),
}));

jest.mock('../services/seeder', () => ({
  getSampleProjectStatus: jest.fn(),
  listAccessibleTargets: jest.fn(),
  loadSampleProject: jest.fn(),
  removeSampleProject: jest.fn(),
}));

jest.mock('../services/rfiProperty', () => ({
  getRfiProperty: jest.fn(),
}));

jest.mock('../services/confluencePages', () => ({
  listConfluencePagesInSpace: jest.fn(),
}));

import api from '@forge/api';
import {
  getAppSettings,
  listAllCitations,
  listClockEvents,
  listRfiRecords,
  listSpecChunks,
  deleteSpecChunks,
  saveAppSettings,
  saveSpecChunks,
} from '../services/rfiStore';
import { getSampleProjectStatus, listAccessibleTargets } from '../services/seeder';
import { getRfiProperty } from '../services/rfiProperty';
import { listConfluencePagesInSpace } from '../services/confluencePages';
import { handler } from '../resolvers/jira-global-page';

describe('Jira global page resolver', () => {
  const requestJira = jest.fn();
  const requestTeamworkGraph = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    requestJira.mockReset();
    requestJira.mockImplementation(async (url) => {
      if (String(url).includes('/mypermissions')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ permissions: { ADMINISTER: { havePermission: true } } }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    api.asUser.mockReturnValue({ requestJira, requestTeamworkGraph });
    getSampleProjectStatus.mockResolvedValue({ loaded: true, resourceCount: 13 });
    getAppSettings.mockResolvedValue({ targetProjectKey: 'CLSD', responseDays: 5 });
    listAccessibleTargets.mockResolvedValue({
      projects: [{ id: '10000', key: 'CLSD', name: 'Commercial Legal Service Desk', projectTypeKey: 'service_desk' }],
      spaces: [{ id: 'space-1', key: 'ENG', name: 'Engineering' }],
    });
    listConfluencePagesInSpace.mockResolvedValue({ pages: [], incomplete: false });
    listRfiRecords.mockResolvedValue([]);
    listAllCitations.mockResolvedValue([]);
    listClockEvents.mockResolvedValue([]);
    listSpecChunks.mockResolvedValue([]);
    getRfiProperty.mockResolvedValue(null);
    requestTeamworkGraph.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { atlassianUserAssignedJiraWorkItems: { edges: [] } } }),
    });
  });

  it('builds the RFI log, spec hotspots, and permission-filtered counts', async () => {
    listRfiRecords.mockResolvedValue([
      {
        issue_key: 'CLSD-17',
        status: 'awaiting_review',
        analysis: { discipline: 'structural', urgency: 'medium', governingSource: 'CO-04' },
        updated_at: '2026-12-11 10:00:00',
      },
      {
        issue_key: 'SECRET-1',
        status: 'replied',
        analysis: { discipline: 'electrical' },
        updated_at: '2026-12-11 09:00:00',
      },
      {
        issue_key: 'MISSING-1',
        status: 'evidence_pending',
        analysis: { discipline: 'structural' },
        updated_at: '2026-12-11 08:00:00',
      },
    ]);
    listAllCitations.mockResolvedValue([
      { issueKey: 'CLSD-17', sectionNumber: '03 30 00', pageTitle: 'Spec Book' },
      { issueKey: 'SECRET-1', sectionNumber: '26 05 00', pageTitle: 'Hidden Spec' },
    ]);
    listClockEvents.mockResolvedValue([
      { type: 'started', at: '2026-12-10 10:00:00', details: { responseDays: 5 } },
    ]);
    requestJira.mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('/mypermissions')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ permissions: { ADMINISTER: { havePermission: true } } }),
        };
      }
      if (target.includes('/issue/CLSD-17')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            fields: {
              summary: '[RFI-7] Slab discrepancy',
              project: { key: 'CLSD' },
              status: { name: 'In Progress' },
              assignee: { displayName: 'Anand V' },
            },
          }),
        };
      }
      if (target.includes('/issue/SECRET-1')) {
        return { ok: false, status: 403 };
      }
      if (target.includes('/issue/MISSING-1')) {
        return { ok: false, status: 404 };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });

    const data = await handler.getGlobalPageData();

    expect(data.rows).toHaveLength(1);
    expect(data.rows[0]).toMatchObject({
      issueKey: 'CLSD-17',
      discipline: 'structural',
      analysisStatus: 'awaiting_review',
      ballInCourt: 'Anand V',
    });
    expect(data.specHotspots).toEqual([
      { sectionNumber: '03 30 00', pageTitle: 'Spec Book', count: 1, issues: ['CLSD-17'] },
    ]);
    expect(data.summary).toMatchObject({
      total: 1,
      awaitingReview: 1,
      inaccessibleCount: 2,
      permissionDeniedCount: 1,
      notFoundOrHiddenCount: 1,
    });
  });

  it('uses the accessible default target when stored project and space selections are stale', async () => {
    getAppSettings.mockResolvedValue({
      targetProjectKey: 'OLD',
      targetSpaceId: 'old-space',
      specPageIds: ['page-1'],
      responseDays: 5,
    });
    listSpecChunks.mockResolvedValue([{ pageId: 'page-1' }]);

    const health = await handler.runHealthCheck({ context: { accountId: 'user-1' } });
    const projectCheck = health.checks.find((check) => check.name === 'Jira Project Access');
    const spaceCheck = health.checks.find((check) => check.name === 'Confluence Spec Space');
    const indexCheck = health.checks.find((check) => check.name === 'Indexed Spec Chunks');

    expect(projectCheck).toMatchObject({ ok: true });
    expect(projectCheck.detail).toContain('Auto-select will use CLSD');
    expect(spaceCheck).toMatchObject({ ok: true });
    expect(spaceCheck.detail).toContain('Auto-select will use readable space Engineering');
    expect(indexCheck).toMatchObject({ ok: true });

    const data = await handler.getGlobalPageData();
    expect(data.settings).toMatchObject({ targetProjectKey: null, targetSpaceId: null });
  });

  it('saves target project and response window settings for Jira admins and rejects non-admins', async () => {
    getAppSettings.mockResolvedValue({
      targetProjectKey: 'CLSD',
      targetSpaceId: 'space-1',
      specPageIds: ['page-1'],
      holidays: ['2026-12-25'],
    });
    requestJira.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ permissions: { ADMINISTER: { havePermission: true } } }),
    });

    const saved = await handler.savePlumblineSettings({
      context: { accountId: 'admin-1' },
      payload: { targetProjectKey: 'CLSD', targetSpaceId: 'space-1', responseDays: '7' },
    });

    expect(saved).toMatchObject({
      targetProjectKey: 'CLSD',
      targetSpaceId: 'space-1',
      responseDays: 7,
      specPageIds: ['page-1'],
      holidays: ['2026-12-25'],
    });
    expect(saveAppSettings).toHaveBeenCalledWith(saved);
    expect(deleteSpecChunks).not.toHaveBeenCalled();

    requestJira.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ permissions: { ADMINISTER: { havePermission: false } } }),
    });
    await expect(handler.savePlumblineSettings({
      context: { accountId: 'user-2' },
      payload: { targetProjectKey: 'CLSD' },
    })).rejects.toThrow('Jira administrator permission is required');
  });

  it('indexes configured pages and persists the page IDs used by analysis', async () => {
    getAppSettings.mockResolvedValue({
      targetProjectKey: 'CLSD',
      targetSpaceId: 'space-1',
      specPageIds: [],
    });
    listConfluencePagesInSpace.mockResolvedValue({
      pages: [{
        id: 'page-1',
        title: 'Project Spec Book',
        version: { number: 2 },
        status: 'current',
        body: {
          atlas_doc_format: {
            value: {
              type: 'doc',
              content: [
                { type: 'heading', content: [{ type: 'text', text: '03 30 00 — Concrete' }] },
                { type: 'paragraph', content: [{ type: 'text', text: 'Use 225 mm slab.' }] },
              ],
            },
          },
        },
      }],
      incomplete: false,
    });

    requestJira.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ permissions: { ADMINISTER: { havePermission: true } } }),
    });
    const result = await handler.indexConfiguredSpecs({
      context: { accountId: 'user-1' },
    });

    expect(result).toEqual({
      pagesIndexed: 1,
      chunksIndexed: 1,
      spaceIds: ['space-1'],
      incomplete: false,
    });
    expect(listConfluencePagesInSpace).toHaveBeenCalledWith('space-1', 'user-1');
    expect(saveSpecChunks).toHaveBeenCalledWith('page-1', expect.arrayContaining([
      expect.objectContaining({ sectionNumber: '03 30 00', versionNumber: 2 }),
    ]));
    expect(saveAppSettings).toHaveBeenCalledWith(expect.objectContaining({ specPageIds: ['page-1'] }));
  });

  it('creates a spec-gap task once and prevents duplicates', async () => {
    getAppSettings.mockResolvedValueOnce({ targetProjectKey: 'CLSD' }).mockResolvedValueOnce({});
    requestJira
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ([{ id: '10001', name: 'Task', subtask: false }]),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ key: 'CLSD-70' }),
      });

    const first = await handler.createSpecGapTask({
      payload: { sectionNumber: '03 30 00', pageTitle: 'Spec Book', issueKeys: ['CLSD-62'] },
    });
    expect(first).toEqual({ created: true, duplicate: false, issueKey: 'CLSD-70' });

    getAppSettings
      .mockResolvedValueOnce({ targetProjectKey: 'CLSD' })
      .mockResolvedValueOnce({ '03 30 00::Spec Book': { issueKey: 'CLSD-70' } });

    const second = await handler.createSpecGapTask({
      payload: { sectionNumber: '03 30 00', pageTitle: 'Spec Book', issueKeys: ['CLSD-62'] },
    });
    expect(second).toEqual({ created: false, duplicate: true, issueKey: 'CLSD-70' });
  });

  it('exports visible RFI audit records as CSV', async () => {
    listRfiRecords.mockResolvedValue([
      {
        issue_key: 'CLSD-17',
        status: 'replied',
        analysis: {
          questionText: 'Slab thickness at Grid B4',
          governingSource: 'CO-04',
          specVersion: 2,
          verifiedCitations: [{ marker: 'CLSD-16', title: 'CO-04' }],
          verifiedCount: 2,
          flaggedCount: 0,
          approvedBy: 'user-1',
          approvedAt: '2026-12-11T11:18:22.859Z',
        },
      },
    ]);
    listClockEvents.mockResolvedValue([
      { type: 'started', at: '2026-12-10 10:00:00', details: { responseDays: 5 } },
      { type: 'closed', at: '2026-12-11 11:18:22', details: {} },
    ]);
    requestJira.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        fields: { summary: '[RFI-7]', assignee: { displayName: 'Kevin Campbell' } },
      }),
    });

    const res = await handler.exportRfiAuditCsv();
    expect(res.rowCount).toBe(1);
    expect(res.csv).toContain('RFI Key,Question,Governing Source');
    expect(res.csv).toContain('CLSD-17,Slab thickness at Grid B4,CO-04,v2');
  });
});
