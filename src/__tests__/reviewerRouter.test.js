jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

import api from '@forge/api';
import { suggestReviewer } from '../services/reviewerRouter';

function jsonResponse(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

describe('suggestReviewer', () => {
  const requestJira = jest.fn();
  const requestTeamworkGraph = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    api.asUser.mockReturnValue({ requestJira, requestTeamworkGraph });
  });

  it('prefers a historical discipline reviewer with lower Teamwork Graph workload', async () => {
    requestJira.mockResolvedValueOnce(jsonResponse({
      issues: [
        {
          key: 'CLSD-10',
          fields: {
            summary: 'Answered RFI-01: Concrete curing protection',
            assignee: { accountId: 'eng-busy', displayName: 'Busy Engineer', accountType: 'atlassian' },
            comment: { comments: [] },
          },
        },
        {
          key: 'CLSD-11',
          fields: {
            summary: 'Answered RFI-02: Concrete slab reinforcement cover',
            assignee: { accountId: 'eng-light', displayName: 'Light Engineer', accountType: 'atlassian' },
            comment: { comments: [] },
          },
        },
      ],
    }));

    requestTeamworkGraph
      .mockResolvedValueOnce(jsonResponse({
        data: {
          atlassianUserAssignedJiraWorkItems: {
            edges: [
              { node: { id: '1', status: { name: 'In Progress' } } },
              { node: { id: '2', status: { name: 'In Progress' } } },
              { node: { id: '3', status: { name: 'To Do' } } },
            ],
          },
        },
      }))
      .mockResolvedValueOnce(jsonResponse({
        data: {
          atlassianUserAssignedJiraWorkItems: {
            edges: [
              { node: { id: '4', status: { name: 'In Progress' } } },
            ],
          },
        },
      }));

    const result = await suggestReviewer({
      issueKey: 'CLSD-17',
      projectKey: 'CLSD',
      discipline: 'structural',
      userId: 'caller-1',
    });

    expect(result).toMatchObject({
      accountId: 'eng-light',
      displayName: 'Light Engineer',
      openWorkCount: 1,
      source: 'teamwork-graph',
    });
  });

  it('falls back to Jira workload when Teamwork Graph is unavailable', async () => {
    requestJira
      .mockResolvedValueOnce(jsonResponse({
        issues: [
          {
            key: 'CLSD-10',
            fields: {
              summary: 'Answered RFI-01: Concrete slab thickness',
              assignee: { accountId: 'eng-1', displayName: 'Sam Structural', accountType: 'atlassian' },
              comment: { comments: [] },
            },
          },
        ],
      }))
      .mockResolvedValueOnce(jsonResponse({ issues: [{ id: '1' }, { id: '2' }] }));

    requestTeamworkGraph.mockResolvedValueOnce(jsonResponse({}, 403));

    const result = await suggestReviewer({
      issueKey: 'CLSD-17',
      projectKey: 'CLSD',
      discipline: 'structural',
      userId: 'caller-1',
    });

    expect(result).toMatchObject({
      accountId: 'eng-1',
      displayName: 'Sam Structural',
      openWorkCount: 2,
      source: 'jira-history',
      graphIncomplete: true,
    });
  });

  it('excludes bot and automation accounts and returns null if no human candidate exists', async () => {
    requestJira
      .mockResolvedValueOnce(jsonResponse({ issues: [] }))
      .mockResolvedValueOnce(jsonResponse([
        { accountId: 'bot-1', displayName: 'config-fy26-bot', accountType: 'atlassian' },
        { accountId: 'app-1', displayName: 'Gridproof App', accountType: 'app' },
      ]));

    const result = await suggestReviewer({
      issueKey: 'CLSD-17',
      projectKey: 'CLSD',
      discipline: 'structural',
      userId: 'caller-1',
    });

    expect(result).toBeNull();
  });
});
