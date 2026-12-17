jest.mock('@forge/resolver', () => {
  const definitions = {};
  return jest.fn().mockImplementation(() => ({
    define: (name, fn) => {
      definitions[name] = fn;
    },
    getDefinitions: () => definitions,
  }));
});

jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

jest.mock('../services/rfiStore', () => ({
  ensureRfiSchema: jest.fn(),
  listAllCitations: jest.fn(),
  listApprovedRulings: jest.fn(),
}));

jest.mock('../services/rfiAnalysisQueue', () => ({
  enqueueIssueAnalysis: jest.fn(),
}));

import api from '@forge/api';
import { ensureRfiSchema, listAllCitations, listApprovedRulings } from '../services/rfiStore';
import { enqueueIssueAnalysis } from '../services/rfiAnalysisQueue';
import { handler } from '../resolvers/confluence-byline';

describe('confluence-byline resolver', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ensureRfiSchema.mockResolvedValue(undefined);
  });

  it('redacts Jira issue keys the current user cannot access and reports restrictedRfiCount', async () => {
    listAllCitations.mockResolvedValue([
      { pageId: 'p-1', issueKey: 'CLSD-10' },
      { pageId: 'p-1', issueKey: 'SECRET-99' },
    ]);
    listApprovedRulings.mockResolvedValue([
      { sourcePageId: 'p-1', issueKey: 'SECRET-99', sourceVersion: 1 },
    ]);
    api.asUser.mockReturnValue({
      requestConfluence: jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ version: { number: 2 } }),
      }),
      requestJira: jest.fn().mockImplementation(async (url) => {
        if (String(url).includes('CLSD-10')) {
          return { ok: true, status: 200 };
        }
        return { ok: false, status: 403 };
      }),
    });

    const data = await handler.getConfluenceSpecBylineData({
      context: { accountId: 'user-1', extension: { content: { id: 'p-1' } } },
    });

    expect(data.citingRfiKeys).toEqual(['CLSD-10']);
    expect(data.restrictedRfiCount).toBe(1);
    expect(data.staleRulingCount).toBe(0);
  });

  it('queues re-check only for accessible citing RFIs', async () => {
    listAllCitations.mockResolvedValue([
      { pageId: 'p-1', issueKey: 'CLSD-10' },
      { pageId: 'p-1', issueKey: 'SECRET-99' },
    ]);
    api.asUser.mockReturnValue({
      requestJira: jest.fn().mockImplementation(async (url) => {
        if (String(url).includes('CLSD-10')) {
          return { ok: true, status: 200 };
        }
        return { ok: false, status: 403 };
      }),
    });
    enqueueIssueAnalysis.mockResolvedValue({ queued: true, issueKey: 'CLSD-10' });

    const res = await handler.recheckAffectedRfis({
      context: { accountId: 'user-1', extension: { content: { id: 'p-1' } } },
    });

    expect(enqueueIssueAnalysis).toHaveBeenCalledTimes(1);
    expect(enqueueIssueAnalysis).toHaveBeenCalledWith('CLSD-10', { force: true, userId: 'user-1' });
    expect(res).toEqual({ queuedCount: 1, skippedCount: 0, queuedKeys: ['CLSD-10'] });
  });
});
