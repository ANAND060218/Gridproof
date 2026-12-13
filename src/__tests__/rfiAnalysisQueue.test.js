jest.mock('@forge/events', () => ({
  Queue: jest.fn().mockImplementation(() => ({ push: jest.fn() })),
}));

jest.mock('../services/rfiStore', () => ({
  ensureRfiSchema: jest.fn(),
  getAppSettings: jest.fn(),
  getRfiRecord: jest.fn(),
}));

jest.mock('../services/rfiAnalysisEngine', () => ({
  isRfiIssue: jest.fn(),
}));

import { Queue } from '@forge/events';
import { ensureRfiSchema, getAppSettings, getRfiRecord } from '../services/rfiStore';
import { isRfiIssue } from '../services/rfiAnalysisEngine';
import { enqueueCreatedIssue } from '../services/rfiAnalysisQueue';

describe('enqueueCreatedIssue', () => {
  const queue = Queue.mock.results[0].value;

  beforeEach(() => {
    jest.clearAllMocks();
    getAppSettings.mockResolvedValue({
      rfiProjects: ['CLSD'],
      rfiIssueTypes: ['Request for Information'],
    });
    getRfiRecord.mockResolvedValue(null);
    queue.push.mockResolvedValue({ jobId: 'job-1' });
    isRfiIssue.mockReturnValue(true);
  });

  it('uses the installation configuration and caller identity before queuing', async () => {
    const event = {
      issue: {
        key: 'CLSD-17',
        fields: {
          project: { key: 'CLSD' },
          issuetype: { name: 'Request for Information' },
        },
      },
      user: { accountId: 'user-1' },
    };

    const result = await enqueueCreatedIssue(event, {});

    expect(ensureRfiSchema).toHaveBeenCalled();
    expect(isRfiIssue).toHaveBeenCalledWith(
      event.issue,
      expect.objectContaining({ rfiProjects: ['CLSD'] }),
    );
    expect(queue.push).toHaveBeenCalledWith(expect.objectContaining({
      body: { issueKey: 'CLSD-17', force: false, userId: 'user-1' },
    }));
    expect(result).toMatchObject({ queued: true, issueKey: 'CLSD-17', jobId: 'job-1' });
  });

  it('does not queue an issue rejected by configured filters', async () => {
    isRfiIssue.mockReturnValue(false);
    const result = await enqueueCreatedIssue({
      issue: { key: 'OTHER-2', fields: { project: { key: 'OTHER' } } },
      user: { accountId: 'user-1' },
    }, {});

    expect(result).toEqual({ queued: false, reason: 'not-an-rfi' });
    expect(queue.push).not.toHaveBeenCalled();
  });
});
