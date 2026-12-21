jest.mock('../services/rfiStore', () => ({
  deleteRfiCitations: jest.fn(),
  ensureRfiSchema: jest.fn(),
  getAppSettings: jest.fn(),
  getRfiRecord: jest.fn(),
  listClockEvents: jest.fn(),
  saveClockEvent: jest.fn(),
  saveRfiAnalysis: jest.fn(),
  saveVerifiedCitation: jest.fn(),
}));

jest.mock('../services/rfiAnalysisEngine', () => ({
  analyzeRfiQuestion: jest.fn(),
  isRfiIssue: jest.fn(),
}));

jest.mock('../services/rfiEvidence', () => ({
  retrieveRfiEvidence: jest.fn(),
}));

jest.mock('../services/adfText', () => ({
  toPlainText: jest.fn(() => 'Question text'),
}));

jest.mock('../services/jiraIssue', () => ({
  readJiraIssue: jest.fn(),
}));

jest.mock('../services/rfiProperty', () => ({
  syncRfiProperty: jest.fn(),
}));

jest.mock('../services/reviewerRouter', () => ({
  suggestReviewer: jest.fn(),
}));

import { getAppSettings, getRfiRecord, listClockEvents, saveClockEvent, saveRfiAnalysis } from '../services/rfiStore';
import { analyzeRfiQuestion, isRfiIssue } from '../services/rfiAnalysisEngine';
import { retrieveRfiEvidence } from '../services/rfiEvidence';
import { readJiraIssue } from '../services/jiraIssue';
import { syncRfiProperty } from '../services/rfiProperty';
import { suggestReviewer } from '../services/reviewerRouter';
import { handleRfiAnalysis } from '../services/rfiAnalysisConsumer';

describe('handleRfiAnalysis', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getRfiRecord.mockResolvedValue(null);
    getAppSettings.mockResolvedValue({ responseDays: 7, holidays: ['2026-12-25'], rfiProjects: ['CLSD'] });
    listClockEvents.mockResolvedValue([]);
    readJiraIssue.mockResolvedValue({
      fields: {
        summary: '[RFI-7] Slab discrepancy',
        description: null,
        project: { key: 'CLSD' },
        created: '2026-12-10T09:30:00.000Z',
      },
    });
    isRfiIssue.mockReturnValue(true);
    analyzeRfiQuestion.mockReturnValue({
      status: 'awaiting_clarification',
      questionText: 'Question text',
      missingInformation: ['Exact Grid/Zone location'],
    });
    syncRfiProperty.mockResolvedValue({});
    suggestReviewer.mockResolvedValue(null);
  });

  it('uses the queued user identity when the Forge event has no principal', async () => {
    const result = await handleRfiAnalysis(
      { body: { issueKey: 'CLSD-17', userId: 'account-123' } },
      {},
    );

    expect(result.status).toBe('awaiting_clarification');
    expect(readJiraIssue).toHaveBeenCalledWith(
      'CLSD-17',
      ['summary', 'description', 'issuetype', 'project', 'labels', 'created', 'attachment'],
      'account-123',
    );
    expect(isRfiIssue).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ responseDays: 7, holidays: ['2026-12-25'] }),
    );
    expect(saveClockEvent).toHaveBeenCalledWith(expect.objectContaining({
      issueKey: 'CLSD-17',
      type: 'started',
      at: new Date('2026-12-10T09:30:00.000Z'),
      details: { responseDays: 7, holidays: ['2026-12-25'] },
    }));
    expect(syncRfiProperty).toHaveBeenCalledWith('CLSD-17', 'account-123');
  });

  it('refuses to process without a user identity instead of falling back to app access', async () => {
    await expect(handleRfiAnalysis({ body: { issueKey: 'CLSD-17' } }, {}))
      .rejects.toThrow('has no user identity');
    expect(readJiraIssue).not.toHaveBeenCalled();
  });

  it('clears stale pending notes when verified evidence is ready for review', async () => {
    getRfiRecord.mockResolvedValue({
      status: 'evidence_pending',
      analysis: {
        status: 'evidence_pending',
        note: 'No answer has been drafted; source evidence must be retrieved first.',
      },
    });
    analyzeRfiQuestion.mockReturnValue({
      status: 'evidence_pending',
      questionText: 'Question text',
      missingInformation: [],
    });
    retrieveRfiEvidence.mockResolvedValue({
      status: 'awaiting_review',
      analysis: {
        draft: '250 mm [CLSD-16].',
        evidenceComplete: true,
        governingSource: 'CO-04',
      },
      citations: [],
    });

    await handleRfiAnalysis(
      { body: { issueKey: 'CLSD-17', userId: 'account-123', force: true } },
      {},
    );

    expect(saveRfiAnalysis).toHaveBeenLastCalledWith(expect.objectContaining({
      issueKey: 'CLSD-17',
      status: 'awaiting_review',
      analysis: expect.objectContaining({
        status: 'awaiting_review',
        note: null,
        draft: '250 mm [CLSD-16].',
      }),
    }));
    expect(retrieveRfiEvidence).toHaveBeenCalledWith(expect.objectContaining({
      config: expect.objectContaining({ rfiProjects: ['CLSD'] }),
    }));
  });
  it('uses the latest explicit grid and retains manual-review evidence', async () => {
    getRfiRecord.mockResolvedValue({ status: 'evidence_pending', analysis: {
      clarifications: [{ text: 'Level 3 Grid B4' }, { text: 'Level 3 Grid C2' }],
    } });
    analyzeRfiQuestion.mockReturnValue({ status: 'evidence_pending', questionText: 'Grid C2' });
    retrieveRfiEvidence.mockResolvedValue({ status: 'awaiting_review', citations: [], analysis: {
      draft: 'Confirm drawing', evidenceComplete: false, pdfParseSummary: { scannedFiles: ['S-204.pdf'] },
    } });
    await handleRfiAnalysis({ body: { issueKey: 'CLSD-17', userId: 'account-123', force: true } }, {});
    const input = analyzeRfiQuestion.mock.calls.at(-1)[0];
    expect(input.description).toContain('Grid C2');
    expect(input.description).not.toContain('Grid B4');
    expect(saveRfiAnalysis.mock.calls.at(-1)[0].analysis).toMatchObject({
      draft: 'Confirm drawing', evidenceComplete: false, pdfParseSummary: { scannedFiles: ['S-204.pdf'] },
    });
  });
});
