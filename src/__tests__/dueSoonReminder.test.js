jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

jest.mock('../services/rfiStore', () => ({
  ensureRfiSchema: jest.fn(),
  listClockEvents: jest.fn(),
  listRfiRecords: jest.fn(),
  saveRfiAnalysis: jest.fn(),
}));

import api from '@forge/api';
import { listClockEvents, listRfiRecords, saveRfiAnalysis } from '../services/rfiStore';
import { isDueWithinOneBusinessDay, runDueSoonReminders } from '../services/dueSoonReminder';

describe('dueSoonReminder', () => {
  const requestJira = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    api.asApp.mockReturnValue({ requestJira });
  });

  it('identifies running clocks due within one business day', () => {
    expect(isDueWithinOneBusinessDay(
      { status: 'running', overdue: false, deadlineDate: '2026-12-14' },
      new Date('2026-12-11T10:00:00Z'), // Friday -> next business day Monday 2026-12-14
    )).toBe(true);

    expect(isDueWithinOneBusinessDay(
      { status: 'running', overdue: false, deadlineDate: '2026-12-16' },
      new Date('2026-12-11T10:00:00Z'),
    )).toBe(false);
  });

  it('posts a reminder once per open RFI due within one business day', async () => {
    listRfiRecords.mockResolvedValue([
      {
        issue_key: 'CLSD-61',
        status: 'awaiting_review',
        analysis: { assignedReviewer: { accountId: 'user-1', displayName: 'Kevin Campbell' } },
      },
      {
        issue_key: 'CLSD-62',
        status: 'awaiting_review',
        analysis: { dueSoonReminderSentAt: '2026-12-10T10:00:00.000Z' },
      },
    ]);
    listClockEvents.mockResolvedValue([
      { type: 'started', at: '2026-12-07 10:00:00', details: { responseDays: 5 } },
    ]);
    requestJira.mockResolvedValue({ ok: true, status: 201 });

    const result = await runDueSoonReminders({ now: new Date('2026-12-11T10:00:00Z') });

    expect(result.reminded).toEqual(['CLSD-61']);
    expect(requestJira).toHaveBeenCalledTimes(1);
    expect(saveRfiAnalysis).toHaveBeenCalledWith(expect.objectContaining({
      issueKey: 'CLSD-61',
      analysis: expect.objectContaining({ dueSoonReminderSentAt: '2026-12-11T10:00:00.000Z' }),
    }));
  });

  it('continues processing remaining RFIs when one record has an invalid clock event', async () => {
    listRfiRecords.mockResolvedValue([
      { issue_key: 'CLSD-BAD', status: 'awaiting_review', analysis: {} },
      { issue_key: 'CLSD-OK', status: 'awaiting_review', analysis: {} },
    ]);
    listClockEvents
      .mockResolvedValueOnce([{ type: 'started', at: 'invalid-date', details: { responseDays: 5 } }])
      .mockResolvedValueOnce([{ type: 'started', at: '2026-12-07 10:00:00', details: { responseDays: 5 } }]);
    requestJira.mockResolvedValue({ ok: true, status: 201 });

    const result = await runDueSoonReminders({ now: new Date('2026-12-11T10:00:00Z') });

    expect(result.reminded).toEqual(['CLSD-OK']);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0].issueKey).toBe('CLSD-BAD');
  });
});
