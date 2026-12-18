jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

jest.mock('../services/rfiStore', () => ({
  listSeedResources: jest.fn(),
  listSampleRfiRecords: jest.fn(),
  ensureRfiSchema: jest.fn(),
  deleteRfiData: jest.fn(),
  deleteSpecChunks: jest.fn(),
  getAppSettings: jest.fn(),
  removeSeedResource: jest.fn(),
  saveAppSettings: jest.fn(),
}));

jest.mock('../services/rfiProperty', () => ({
  syncRfiProperty: jest.fn(),
}));

jest.mock('../services/sampleDrawing', () => ({
  uploadSampleDrawing: jest.fn(),
  uploadScenarioMediaPair: jest.fn(),
}));

import api from '@forge/api';
import {
  deleteRfiData,
  listSampleRfiRecords,
  listSeedResources,
  removeSeedResource,
} from '../services/rfiStore';
import { removeSampleProject } from '../services/seeder';

describe('removeSampleProject', () => {
  const requestJira = jest.fn();
  const requestConfluence = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    api.asUser.mockReturnValue({ requestJira, requestConfluence });
    listSeedResources.mockResolvedValue([]);
    listSampleRfiRecords.mockResolvedValue([]);
  });

  it('clears untracked sample analyses from Forge SQL', async () => {
    listSampleRfiRecords.mockResolvedValue([
      { issue_key: 'CLSD-17', analysis: { sample: true } },
      { issue_key: 'CLSD-16', analysis: { sample: true } },
    ]);

    await expect(removeSampleProject()).resolves.toEqual({
      removed: 0,
      clearedAnalyses: 2,
      unconfirmedResources: [],
    });

    expect(deleteRfiData).toHaveBeenNthCalledWith(1, 'CLSD-17');
    expect(deleteRfiData).toHaveBeenNthCalledWith(2, 'CLSD-16');
  });

  it('clears tracked sample data on an ambiguous Jira 404 and reports the remote uncertainty', async () => {
    listSeedResources.mockResolvedValue([{
      id: 'resource-1',
      resource_type: 'jira_issue',
      external_id: 'CLSD-17',
    }]);
    listSampleRfiRecords.mockResolvedValue([
      { issue_key: 'CLSD-17', analysis: { sample: true } },
    ]);
    requestJira.mockResolvedValue({ ok: false, status: 404 });

    await expect(removeSampleProject()).resolves.toEqual({
      removed: 1,
      clearedAnalyses: 1,
      unconfirmedResources: [{
        resourceType: 'jira_issue',
        externalId: 'CLSD-17',
      }],
    });

    expect(deleteRfiData).toHaveBeenCalledWith('CLSD-17');
    expect(removeSeedResource).toHaveBeenCalledWith('resource-1');
  });
});
