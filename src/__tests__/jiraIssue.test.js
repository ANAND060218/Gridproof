jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

import api from '@forge/api';
import { syncNativeJiraFields } from '../services/jiraIssue';

describe('syncNativeJiraFields', () => {
  const requestJira = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    api.asUser.mockReturnValue({ requestJira });
  });

  it('writes contract deadline to duedate and maps urgency to Priority', async () => {
    requestJira.mockResolvedValueOnce({ ok: true, status: 204 });

    const result = await syncNativeJiraFields('CLSD-82', {
      deadlineDate: '2026-12-18',
      urgency: 'medium',
      config: { urgencyToPriority: { high: 'High', medium: 'Medium', normal: 'Low' } },
      userId: 'user-1',
    });

    expect(result).toEqual({
      synced: true,
      fields: { duedate: '2026-12-18', priority: { name: 'Medium' } },
    });
    expect(requestJira).toHaveBeenCalledWith(
      '/rest/api/3/issue/CLSD-82',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ fields: { duedate: '2026-12-18', priority: { name: 'Medium' } } }),
      }),
    );
  });

  it('returns synced: false without throwing if Jira rejects field update', async () => {
    requestJira.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () => 'Field duedate cannot be set',
    });

    const result = await syncNativeJiraFields('CLSD-82', {
      deadlineDate: '2026-12-18',
      urgency: 'high',
      userId: 'user-1',
    });

    expect(result).toEqual({
      synced: false,
      status: 400,
      error: 'Field duedate cannot be set',
    });
  });
});
