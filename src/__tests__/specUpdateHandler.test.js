jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

jest.mock('../services/rfiStore', () => ({
  deleteSpecChunks: jest.fn(),
  ensureRfiSchema: jest.fn(),
  getAppSettings: jest.fn(),
  getRfiRecord: jest.fn(),
  listAllCitations: jest.fn(),
  listApprovedRulings: jest.fn(),
  listSpecChunks: jest.fn(),
  saveRfiAnalysis: jest.fn(),
  saveSpecChunks: jest.fn(),
}));

jest.mock('../services/rfiProperty', () => ({
  syncRfiProperty: jest.fn().mockResolvedValue({}),
}));

import api from '@forge/api';
import {
  deleteSpecChunks,
  ensureRfiSchema,
  getAppSettings,
  getRfiRecord,
  listAllCitations,
  listApprovedRulings,
  listSpecChunks,
  saveRfiAnalysis,
  saveSpecChunks,
} from '../services/rfiStore';
import { handleConfluencePageUpdated } from '../services/specUpdateHandler';

describe('specUpdateHandler', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ensureRfiSchema.mockResolvedValue(undefined);
    getAppSettings.mockResolvedValue({ specPageIds: ['page-1'] });
    listAllCitations.mockResolvedValue([{ pageId: 'page-1', issueKey: 'CLSD-17', versionNumber: 1 }]);
    listApprovedRulings.mockResolvedValue([{ sourcePageId: 'page-1', issueKey: 'CLSD-17', sourceVersion: 1 }]);
    listSpecChunks.mockResolvedValue([]);
    getRfiRecord.mockResolvedValue({ status: 'replied', analysis: {} });
  });

  it('ignores untracked Confluence pages', async () => {
    const res = await handleConfluencePageUpdated({ content: { id: 'other-page', version: { number: 2 } } }, {});
    expect(res).toEqual({ handled: false, reason: 'not-a-tracked-spec-page', pageId: 'other-page' });
    expect(saveRfiAnalysis).not.toHaveBeenCalled();
  });

  it('re-indexes tracked spec page and flags affected RFIs with an internal Jira comment', async () => {
    const requestConfluence = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'page-1',
        title: 'Spec Book',
        version: { number: 2 },
        body: {
          atlas_doc_format: {
            value: JSON.stringify({
              type: 'doc',
              content: [
                { type: 'heading', content: [{ type: 'text', text: '03 30 00 — Concrete' }] },
                { type: 'paragraph', content: [{ type: 'text', text: 'Revised 240 mm slab.' }] },
              ],
            }),
          },
        },
      }),
    });
    const requestJira = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'c-1' }) });
    api.asUser.mockReturnValue({ requestConfluence, requestJira });

    const res = await handleConfluencePageUpdated({
      atlassianId: 'user-1',
      content: { id: 'page-1', title: 'Spec Book', version: { number: 2 } },
    }, {});

    expect(listApprovedRulings).toHaveBeenCalledWith(50);
    expect(deleteSpecChunks).toHaveBeenCalledWith('page-1');
    expect(saveSpecChunks).toHaveBeenCalled();
    expect(saveRfiAnalysis).toHaveBeenCalledWith(expect.objectContaining({
      issueKey: 'CLSD-17',
      analysis: expect.objectContaining({
        specUpdateAlerts: ['page-1:v2'],
      }),
    }));
    expect(requestJira).toHaveBeenCalledWith(
      '/rest/api/3/issue/CLSD-17/comment',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('sd.public.comment'),
      }),
    );
    expect(res).toMatchObject({
      handled: true,
      pageId: 'page-1',
      newVersion: 2,
      reindexedChunks: 1,
      flaggedIssues: ['CLSD-17'],
    });
  });
});
