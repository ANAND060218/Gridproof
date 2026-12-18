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
  getAppSettings: jest.fn(),
  getRfiRecord: jest.fn(),
  listAllCitations: jest.fn(),
  listApprovedRulings: jest.fn(),
  listCitations: jest.fn(),
  listClockEvents: jest.fn(),
  listRfiRecords: jest.fn(),
}));

jest.mock('../services/rfiProperty', () => ({
  getRfiProperty: jest.fn(),
}));

jest.mock('../services/rfiAnalysisQueue', () => ({
  enqueueIssueAnalysis: jest.fn(),
}));

import api from '@forge/api';
import { getRfiRecord, listCitations, listClockEvents, listRfiRecords } from '../services/rfiStore';
import { getRfiProperty } from '../services/rfiProperty';
import { enqueueIssueAnalysis } from '../services/rfiAnalysisQueue';
import { analyzeRfi, draftRfiAnswer, getRfiContext, getRfiEvidence, searchRfis, verifyRfiDraft } from '../rovo-rfi';

describe('draftRfiAnswer', () => {
  const requestJira = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    const requestConfluence = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    api.asUser.mockReturnValue({ requestJira, requestConfluence });
    requestJira.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        fields: {
          summary: 'RFI-7: slab detail',
          project: { key: 'ENG' },
          status: { name: 'Open' },
        },
      }),
    });
    getRfiProperty.mockResolvedValue(null);
    listCitations.mockResolvedValue([]);
    listClockEvents.mockResolvedValue([]);
    listRfiRecords.mockResolvedValue([]);
  });

  it('does not expose a stale draft when analysis is not awaiting review', async () => {
    getRfiRecord.mockResolvedValue({
      issue_key: 'ENG-42',
      status: 'evidence_pending',
      analysis: { draft: 'stale answer', evidenceComplete: false },
    });

    const result = await draftRfiAnswer({ issueKey: 'ENG-42' });

    expect(result).toMatchObject({ ready: false, status: 'evidence_pending' });
    expect(result).not.toHaveProperty('draft');
  });

  it('returns a draft only after evidence verification is complete', async () => {
    getRfiRecord.mockResolvedValue({
      issue_key: 'ENG-42',
      status: 'awaiting_review',
      analysis: {
        draft: 'Verified draft [SPEC-03-30-00].',
        evidenceComplete: true,
        verifiedCitations: [{ marker: 'SPEC-03-30-00', sourceType: 'confluence', versionNumber: 4 }],
      },
    });

    const result = await draftRfiAnswer({ issueKey: 'ENG-42' });

    expect(result).toMatchObject({
      ready: true,
      draft: 'Verified draft [SPEC-03-30-00].',
      citations: [{ marker: 'SPEC-03-30-00', versionNumber: 4 }],
    });
  });

  it('uses the Jira property before the installation-scoped SQL fallback', async () => {
    const property = {
      schemaVersion: 1,
      issueKey: 'ENG-42',
      status: 'awaiting_clarification',
      analysis: { missingInformation: ['Exact Grid/Zone location'] },
      citations: [{ pageId: 'page-1', verified: true }],
      clockEvents: [{ type: 'started', at: '2026-12-11 12:00:00', details: { responseDays: 5 } }],
      updatedAt: '2026-12-11 12:00:00',
    };
    getRfiProperty.mockResolvedValue(property);

    const result = await getRfiContext({ issueKey: 'ENG-42' });

    expect(result.record).toMatchObject({
      status: 'awaiting_clarification',
      analysis: property.analysis,
    });
    expect(result.citations).toEqual(property.citations);
    expect(result.clockEvents).toEqual(property.clockEvents);
    expect(getRfiRecord).not.toHaveBeenCalled();
  });

  it('reports an explicit state when neither the property nor SQL has analysis', async () => {
    getRfiRecord.mockResolvedValue(null);
    listCitations.mockResolvedValue([]);
    listClockEvents.mockResolvedValue([]);

    const result = await getRfiContext({ issueKey: 'ENG-42' });

    expect(result).toMatchObject({
      analysisState: 'not_analyzed',
      note: 'Not yet analyzed — run Analyze RFI.',
      record: null,
    });
  });

  it('discovers Jira-property-backed RFIs when this installation has no SQL rows', async () => {
    const jiraIssue = {
      key: 'ENG-42',
      fields: {
        summary: 'RFI-7: slab detail',
        project: { key: 'ENG' },
        status: { name: 'Open' },
        assignee: { displayName: 'Anand' },
      },
    };
    const property = {
      schemaVersion: 1,
      issueKey: 'ENG-42',
      status: 'awaiting_clarification',
      analysis: { discipline: 'structural', missingInformation: ['Exact Grid/Zone location'] },
      citations: [],
      clockEvents: [],
      updatedAt: '2026-12-11 12:00:00',
    };
    requestJira.mockImplementation(async (url) => ({
      ok: true,
      status: 200,
      json: async () => (url.includes('/search/jql?') ? { issues: [jiraIssue] } : jiraIssue),
    }));
    getRfiProperty.mockResolvedValue(property);

    const result = await searchRfis({ discipline: 'structural' });

    expect(result.items).toEqual([
      expect.objectContaining({
        issueKey: 'ENG-42',
        analysisStatus: 'awaiting_clarification',
        discipline: 'structural',
      }),
    ]);
  });

  it('queues RFI analysis safely via analyzeRfi without approving or publishing', async () => {
    requestJira.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        key: 'CLSD-102',
        fields: {
          summary: '[RFI-7] Slab thickness',
          issuetype: { name: 'Task' },
          project: { key: 'CLSD' },
          labels: ['plumbline-sample'],
        },
      }),
    });
    enqueueIssueAnalysis.mockResolvedValueOnce({ queued: true, issueKey: 'CLSD-102', jobId: 'job-1' });

    const result = await analyzeRfi({ issueKey: 'CLSD-102' }, { accountId: 'user-1' });

    expect(enqueueIssueAnalysis).toHaveBeenCalledWith('CLSD-102', { force: false, userId: 'user-1' });
    expect(result).toMatchObject({ queued: true, issueKey: 'CLSD-102', jobId: 'job-1' });
    expect(result.note).toContain('Only the assigned human reviewer can approve and publish');
  });

  it('fact-checks candidate reply text via verifyRfiDraft without publishing', async () => {
    requestJira.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        key: 'CLSD-102',
        fields: {
          summary: '[RFI-7] Slab thickness',
          status: { name: 'In Progress' },
          issuetype: { name: 'Task' },
          project: { key: 'CLSD' },
          labels: ['plumbline-sample'],
        },
      }),
    });
    getRfiRecord.mockResolvedValueOnce({
      issue_key: 'CLSD-102',
      status: 'awaiting_review',
      analysis: {
        verifiedCitations: [{
          marker: 'SPEC-03-30-00',
          sourceType: 'confluence',
          pageId: 'p-1',
          pageTitle: 'Spec Book',
          versionNumber: 2,
          sectionNumber: '03 30 00',
          text: 'Typical Level 3 floor slabs are 225 mm thick.',
        }],
      },
    });
    api.asUser.mockReturnValue({
      requestJira,
      requestConfluence: jest.fn().mockResolvedValue({ ok: true, status: 200 }),
    });

    const bad = await verifyRfiDraft({
      issueKey: 'CLSD-102',
      candidateText: 'Use a 25 mm slab [SPEC-03-30-00].',
    });
    expect(bad.verified).toBe(false);
    expect(bad.summary).toContain('Blocked');
  });

  it('maps evidenceRows fields (governing, version, url, sourceType) in getRfiEvidence', async () => {
    getRfiRecord.mockResolvedValueOnce({
      issue_key: 'ENG-42',
      status: 'awaiting_review',
      analysis: {
        governingSource: 'CO-04',
        evidenceRows: [
          {
            marker: 'ENG-16',
            sourceType: 'jira',
            pageId: null,
            type: 'Approved Change Order',
            reference: 'ENG-16',
            versionOrDate: 'Approved in Jira',
            href: '/browse/ENG-16',
            isGoverning: true,
            isOverridden: false,
            extractedValue: 'Use 250 mm slab.',
          },
          {
            marker: 'SPEC-03-30-00',
            sourceType: 'confluence',
            pageId: 'p-1',
            type: 'Specification Section',
            reference: '03 30 00 Spec Book',
            versionOrDate: 'v2',
            href: '/wiki/pages/viewpage.action?pageId=p-1',
            isGoverning: false,
            isOverridden: true,
            extractedValue: 'Typical slab is 225 mm.',
          },
        ],
      },
    });

    const res = await getRfiEvidence({ issueKey: 'ENG-42' });
    expect(res.evidence).toHaveLength(2);
    expect(res.evidence[0]).toMatchObject({
      marker: 'ENG-16',
      sourceType: 'jira',
      version: 'Approved in Jira',
      governing: true,
      url: '/browse/ENG-16',
    });
    expect(res.evidence[1]).toMatchObject({
      marker: 'SPEC-03-30-00',
      sourceType: 'confluence',
      version: 'v2',
      governing: false,
      url: '/wiki/pages/viewpage.action?pageId=p-1',
    });
  });
});
