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
  claimRfiApproval: jest.fn(),
  claimRfiResume: jest.fn(),
  getAppSettings: jest.fn(),
  getRfiRecord: jest.fn(),
  listClockEvents: jest.fn(),
  saveApprovedClarification: jest.fn(),
  saveClockEvent: jest.fn(),
  saveRfiAnalysis: jest.fn(),
}));

jest.mock('../services/reviewerRouter', () => ({
  suggestReviewer: jest.fn(),
}));

jest.mock('../services/rfiAnalysisQueue', () => ({
  enqueueIssueAnalysis: jest.fn(),
}));

jest.mock('../services/jiraIssue', () => ({
  readJiraIssue: jest.fn(),
}));

jest.mock('../services/rfiAnalysisEngine', () => ({
  isRfiIssue: jest.fn(),
}));

jest.mock('../services/rfiProperty', () => ({
  getRfiProperty: jest.fn(),
  syncRfiProperty: jest.fn(),
}));

import api from '@forge/api';
import {
  getRfiRecord,
  claimRfiApproval,
  getAppSettings,
  listClockEvents,
  saveApprovedClarification,
  saveClockEvent,
  saveRfiAnalysis,
} from '../services/rfiStore';
import { suggestReviewer } from '../services/reviewerRouter';
import { enqueueIssueAnalysis } from '../services/rfiAnalysisQueue';
import { readJiraIssue } from '../services/jiraIssue';
import { isRfiIssue } from '../services/rfiAnalysisEngine';
import { syncRfiProperty } from '../services/rfiProperty';
import { handler } from '../resolvers/jira-issue-panel';

describe('Jira issue panel resolver identity', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    readJiraIssue.mockResolvedValue({ fields: { summary: '[RFI-7] Slab detail' } });
    isRfiIssue.mockReturnValue(true);
    enqueueIssueAnalysis.mockResolvedValue({ queued: true });
    getRfiRecord.mockResolvedValue({
      status: 'awaiting_clarification',
      analysis: { clarifications: [] },
    });
    getAppSettings.mockResolvedValue({});
    listClockEvents.mockResolvedValue([]);
    saveRfiAnalysis.mockResolvedValue(undefined);
    claimRfiApproval.mockResolvedValue(true);
    syncRfiProperty.mockResolvedValue({});
  });

  it('passes resolver context.accountId into the analysis queue', async () => {
    await handler.enqueueRfiAnalysis({
      context: {
        accountId: 'account-123',
        extension: { issue: { key: 'CLSD-17' } },
      },
    });

    expect(enqueueIssueAnalysis).toHaveBeenCalledWith(
      'CLSD-17',
      { force: true, userId: 'account-123' },
    );
  });

  it('uses resolver context.accountId when submitting a clarification', async () => {
    await handler.submitRfiClarification({
      context: {
        accountId: 'account-123',
        extension: { issue: { key: 'CLSD-17' } },
      },
      payload: { clarification: 'Level 3 Server Room, Grid B4' },
    });

    expect(syncRfiProperty).toHaveBeenCalledWith('CLSD-17', 'account-123');
    expect(enqueueIssueAnalysis).toHaveBeenCalledWith(
      'CLSD-17',
      { force: true, userId: 'account-123' },
    );
  });

  it('reports whether the current viewer is the assigned reviewer', async () => {
    getRfiRecord.mockResolvedValue({
      status: 'awaiting_review',
      analysis: { assignedReviewer: { accountId: 'reviewer-1' } },
    });
    readJiraIssue.mockResolvedValue({ fields: { assignee: { accountId: 'reviewer-1' } } });

    const data = await handler.getRfiPanelData({
      context: {
        accountId: 'reviewer-1',
        extension: { issue: { key: 'CLSD-17' } },
      },
    });

    expect(data.canApprove).toBe(true);
  });

  it('returns the illustrative drawing preview and contract response window', async () => {
    readJiraIssue.mockResolvedValue({
      fields: {
        assignee: { accountId: 'reviewer-1' },
        attachment: [{
          filename: 'gridproof-s204-slab-section.svg',
        }],
      },
    });
    listClockEvents.mockResolvedValue([
      { type: 'started', at: '2026-12-10 10:00:00', details: { responseDays: 5 } },
    ]);

    const data = await handler.getRfiPanelData({
      context: {
        accountId: 'reviewer-1',
        extension: { issue: { key: 'CLSD-17' } },
      },
    });

    expect(readJiraIssue).toHaveBeenCalledWith(
      'CLSD-17',
      ['assignee', 'attachment', 'summary', 'issuetype', 'project', 'labels'],
      'reviewer-1',
    );
    expect(data.drawingPreview).toEqual({ filename: 'gridproof-s204-slab-section.svg' });
    expect(data.clockSummary.responseDays).toBe(5);
  });

  it('publishes an official reply, closes the clock, and saves approved precedent for the assigned reviewer', async () => {
    const requestJira = jest.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ id: 'comment-99' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ id: 'audit-100' }),
      });
    api.asUser.mockReturnValue({ requestJira });
    readJiraIssue.mockResolvedValue({
      fields: {
        assignee: { accountId: 'reviewer-1' },
        project: { key: 'CLSD', projectTypeKey: 'service_desk' },
      },
    });
    getRfiRecord.mockResolvedValue({
      status: 'awaiting_review',
      analysis: {
        questionText: 'Drawing S-204 slab thickness at Grid B4',
        draft: '250 mm governs [CLSD-16].',
        verifiedCitations: [{ marker: 'CLSD-16', title: 'CO-04', text: 'Use 250 mm slab.', sourceType: 'jira', issueKey: 'CLSD-16' }],
      },
    });
    listClockEvents.mockResolvedValue([{ type: 'started', at: '2026-12-10 10:00:00', details: { responseDays: 5 } }]);

    const result = await handler.approveAndPublishRfi({
      context: {
        accountId: 'reviewer-1',
        extension: { issue: { key: 'CLSD-17' } },
      },
      payload: { officialReply: '250 mm governs per CO-04 [CLSD-16].' },
    });

    expect(result).toMatchObject({
      published: true,
      issueKey: 'CLSD-17',
      status: 'replied',
      replyMode: 'jsm_public_comment',
      replyCommentId: 'comment-99',
      auditCommentId: 'audit-100',
    });
    expect(requestJira).toHaveBeenCalledTimes(2);
    expect(saveClockEvent).toHaveBeenCalledWith(expect.objectContaining({ issueKey: 'CLSD-17', type: 'closed' }));
    expect(saveApprovedClarification).toHaveBeenCalledWith(expect.objectContaining({
      issueKey: 'CLSD-17',
      answer: '250 mm governs per CO-04 [CLSD-16].',
      approvedBy: 'reviewer-1',
    }));
  });

  it('refuses approval when the caller is not the assigned reviewer', async () => {
    readJiraIssue.mockResolvedValue({
      fields: {
        assignee: { accountId: 'reviewer-1' },
        project: { key: 'CLSD', projectTypeKey: 'service_desk' },
      },
    });
    getRfiRecord.mockResolvedValue({
      status: 'awaiting_review',
      analysis: {
        questionText: 'Drawing S-204 slab thickness at Grid B4',
        draft: '250 mm governs [CLSD-16].',
      },
    });

    await expect(handler.approveAndPublishRfi({
      context: {
        accountId: 'non-reviewer-99',
        extension: { issue: { key: 'CLSD-17' } },
      },
      payload: { officialReply: '250 mm governs per CO-04 [CLSD-16].' },
    })).rejects.toThrow('Only the assigned reviewer can approve and publish an official reply.');
  });

  it('refuses reviewer assignment when caller is not in configured coordinatorGroup', async () => {
    const requestJira = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ([{ name: 'jira-users' }]),
    });
    api.asUser.mockReturnValue({ requestJira });
    getAppSettings.mockResolvedValue({ coordinatorGroup: 'rfi-coordinators' });

    await expect(handler.assignRfiReviewer({
      context: {
        accountId: 'non-coord-1',
        extension: { issue: { key: 'CLSD-17' } },
      },
      payload: { accountId: 'reviewer-1' },
    })).rejects.toThrow('Only members of coordinator group "rfi-coordinators" can assign reviewers.');
  });

  it('resumes publishing after the public reply succeeds but the internal audit comment fails', async () => {
    const requestJira = jest.fn()
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'public-1' }) })
      .mockResolvedValueOnce({ ok: false, status: 403, text: async () => 'audit not permitted' })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ comments: [], total: 0 }) })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'audit-1' }) });
    api.asUser.mockReturnValue({ requestJira });
    readJiraIssue.mockResolvedValue({
      fields: {
        assignee: { accountId: 'reviewer-1' },
        project: { key: 'CLSD', projectTypeKey: 'service_desk' },
      },
    });
    const originalRecord = {
      status: 'awaiting_review',
      analysis: { draft: 'Answer [CLSD-16].', questionText: 'Question' },
    };
    getRfiRecord.mockResolvedValue(originalRecord);
    listClockEvents.mockResolvedValue([{ type: 'started', at: '2026-12-10 10:00:00', details: { responseDays: 5 } }]);
    const request = {
      context: {
        accountId: 'reviewer-1',
        extension: { issue: { key: 'CLSD-17' } },
      },
      payload: { officialReply: 'Answer [CLSD-16].', overrideReason: 'Confirmed on signed drawing' },
    };

    await expect(handler.approveAndPublishRfi(request))
      .rejects.toThrow('The official reply is already posted; retry to resume publishing.');
    expect(saveRfiAnalysis).toHaveBeenCalledWith(expect.objectContaining({
      status: 'publishing',
      analysis: expect.objectContaining({ replyCommentId: 'public-1' }),
    }));

    getRfiRecord.mockResolvedValue({
      status: 'publishing',
      analysis: {
        ...saveRfiAnalysis.mock.calls.at(-1)[0].analysis,
      },
    });
    delete request.payload.overrideReason;
    const result = await handler.approveAndPublishRfi(request);

    expect(result.status).toBe('replied');
    expect(requestJira).toHaveBeenCalledTimes(4);
    expect(requestJira.mock.calls[2][0]).toContain('/issue/CLSD-17/comment?startAt=0');
    expect(requestJira.mock.calls[3][0]).toContain('/issue/CLSD-17/comment');
    expect(saveRfiAnalysis).toHaveBeenLastCalledWith(expect.objectContaining({
      status: 'replied',
      analysis: expect.objectContaining({ replyCommentId: 'public-1', auditCommentId: 'audit-1', overrideUsed: true, publishVerificationPassed: false, originalVerificationState: 'insufficient_evidence', overrideReason: 'Confirmed on signed drawing' }),
    }));
  });

  it('routes a reviewer and persists the suggestion', async () => {
    getRfiRecord.mockResolvedValue({
      status: 'awaiting_review',
      analysis: { discipline: 'structural' },
    });
    readJiraIssue.mockResolvedValue({ fields: { project: { key: 'CLSD' }, summary: 'Slab' } });
    suggestReviewer.mockResolvedValue({
      accountId: 'eng-1',
      displayName: 'Priya Structural',
      openWorkCount: 2,
      reasons: ['Handled 2 similar structural RFI(s) in CLSD.'],
      source: 'teamwork-graph',
    });

    const result = await handler.suggestRfiReviewer({
      context: {
        accountId: 'account-123',
        extension: { issue: { key: 'CLSD-17' } },
      },
    });

    expect(result.suggestedReviewer.displayName).toBe('Priya Structural');
    expect(saveRfiAnalysis).toHaveBeenCalled();
    expect(syncRfiProperty).toHaveBeenCalledWith('CLSD-17', 'account-123');
  });

  it('loads user-attached PNG images as base64 data URLs and flags non-image PDFs', async () => {
    const requestJira = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      arrayBuffer: async () => Uint8Array.from(Buffer.from('fakepng')).buffer,
    });
    api.asUser.mockReturnValue({ requestJira });
    readJiraIssue.mockResolvedValue({
      fields: {
        assignee: { accountId: 'reviewer-1' },
        attachment: [
          { id: 'att-1', filename: 'site-photo.png', mimeType: 'image/png', size: 1024 },
          { id: 'att-2', filename: 'sheet-s204.pdf', mimeType: 'application/pdf', size: 2048 },
        ],
      },
    });
    listClockEvents.mockResolvedValue([]);

    const data = await handler.getRfiPanelData({
      context: {
        accountId: 'reviewer-1',
        extension: { issue: { key: 'CLSD-17' } },
      },
    });

    expect(data.imageAttachments).toHaveLength(2);
    expect(data.imageAttachments[0]).toMatchObject({
      filename: 'site-photo.png',
      dataUrl: `data:image/png;base64,${Buffer.from('fakepng').toString('base64')}`,
    });
    expect(data.imageAttachments[1]).toMatchObject({
      filename: 'sheet-s204.pdf',
      dataUrl: null,
    });
    expect(data.imageAttachments[1].note).toContain('Open "sheet-s204.pdf" in Jira Attachments');
  });

  it('re-verifies edited reply on publish and blocks unverified measurement edits without overrideReason', async () => {
    readJiraIssue.mockResolvedValue({
      fields: {
        assignee: { accountId: 'reviewer-1', displayName: 'Priya Structural' },
        project: { key: 'CLSD', projectTypeKey: 'service_desk' },
      },
    });
    getRfiRecord.mockResolvedValue({
      status: 'awaiting_review',
      analysis: {
        draft: 'Use 225 mm slab thickness [SPEC-03-30-00].',
        questionText: 'Slab thickness at Grid B4?',
        verifiedCitations: [{
          marker: 'SPEC-03-30-00',
          sourceType: 'confluence',
          pageId: 'page-1',
          pageTitle: 'Spec Book',
          versionNumber: 2,
          sectionNumber: '03 30 00',
          text: 'Typical Level 3 floor slabs are 225 mm thick.',
        }],
      },
    });

    await expect(handler.approveAndPublishRfi({
      context: { accountId: 'reviewer-1', extension: { issue: { key: 'CLSD-17' } } },
      payload: { officialReply: 'Use 25 mm slab thickness [SPEC-03-30-00].' },
    })).rejects.toThrow('Edited reply failed citation verification');
  });

  it('returns live verification preview status via verifyDraftPreview without publishing', async () => {
    getRfiRecord.mockResolvedValue({
      status: 'awaiting_review',
      analysis: {
        discrepancy: {
          detected: true,
          rows: [
            { source: 'CO-04', value: '250 mm', isGoverning: true },
            { source: '03 30 00', value: '225 mm', isGoverning: false },
          ],
        },
        verifiedCitations: [{
          marker: 'CLSD-16',
          sourceType: 'jira',
          issueKey: 'CLSD-16',
          title: 'CO-04',
          text: 'Use a 250 mm slab.',
        }],
      },
    });

    const blocked = await handler.verifyDraftPreview({
      context: { accountId: 'reviewer-1', extension: { issue: { key: 'CLSD-17' } } },
      payload: { officialReply: 'Use a 225 mm slab [CLSD-16].' },
    });
    expect(blocked.verified).toBe(false);
    expect(blocked.summary).toContain('Blocked');

    const ok = await handler.verifyDraftPreview({
      context: { accountId: 'reviewer-1', extension: { issue: { key: 'CLSD-17' } } },
      payload: { officialReply: 'Use a 250 mm slab [CLSD-16].' },
    });
    expect(ok.verified).toBe(true);
    expect(ok.summary).toContain('Verified');
  });

  it('logs an approved ruling to the Confluence Decision Register via publishRulingToConfluence', async () => {
    getRfiRecord.mockResolvedValue({
      status: 'replied',
      analysis: {
        governingSource: 'CO-04',
        officialReply: 'Use a 250 mm slab [CLSD-16].',
        approvedByName: 'Kevin Campbell',
        approvedAt: '2026-12-17T10:00:00Z',
        specPageTitle: 'Spec Book',
        specVersion: 2,
      },
    });
    getAppSettings.mockResolvedValue({ targetSpaceId: 'space-1' });
    const requestConfluence = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ results: [] }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'reg-1', _links: { webui: '/pages/reg-1' } }),
      });
    api.asUser.mockReturnValue({ requestConfluence });

    const res = await handler.publishRulingToConfluence({
      context: { accountId: 'reviewer-1', extension: { issue: { key: 'CLSD-17' } } },
    });

    expect(res).toEqual({
      logged: true,
      pageId: 'reg-1',
      pageUrl: '/wiki/pages/reg-1',
      title: 'gridproof RFI Decision Register',
    });
    expect(saveRfiAnalysis).toHaveBeenCalledWith(expect.objectContaining({
      issueKey: 'CLSD-17',
      analysis: expect.objectContaining({ decisionLogPageId: 'reg-1' }),
    }));
  });

  it('verifyDraftPreview accepts cited fresh matchedPrecedents and blocks restricted Confluence citations', async () => {
    getRfiRecord.mockResolvedValue({
      status: 'awaiting_review',
      analysis: {
        matchedPrecedents: [{
          issueKey: 'CLSD-90',
          stale: false,
          answer: 'Maintain 50 mm cover over reinforcement.',
        }],
        verifiedCitations: [{
          marker: 'SPEC-03-30-00',
          sourceType: 'confluence',
          pageId: 'secret-page',
          pageTitle: 'Secret Spec',
          versionNumber: 2,
          sectionNumber: '03 30 00',
          text: 'Use 225 mm slab.',
        }],
      },
    });
    api.asUser.mockReturnValue({
      requestConfluence: jest.fn().mockResolvedValue({ ok: false, status: 403 }),
    });

    const precedentOk = await handler.verifyDraftPreview({
      context: { accountId: 'reviewer-1', extension: { issue: { key: 'CLSD-17' } } },
      payload: { officialReply: 'Maintain 50 mm cover over reinforcement [CLSD-90].' },
    });
    expect(precedentOk.verified).toBe(true);

    const restrictedBlocked = await handler.verifyDraftPreview({
      context: { accountId: 'reviewer-1', extension: { issue: { key: 'CLSD-17' } } },
      payload: { officialReply: 'Use 225 mm slab [SPEC-03-30-00].' },
    });
    expect(restrictedBlocked.verified).toBe(false);
  });
  it('requires an explicit audited override when no source text is available', async () => {
    readJiraIssue.mockResolvedValue({ fields: { assignee: { accountId: 'r1' } } });
    getRfiRecord.mockResolvedValue({ status: 'awaiting_review', analysis: { draft: 'Use 250 mm.' } });
    const req = { context: { accountId: 'r1', extension: { issue: { key: 'CLSD-17' } } },
      payload: { officialReply: 'Use 225 mm.' } };
    expect(await handler.verifyDraftPreview(req)).toMatchObject({ verified: false, state: 'insufficient_evidence' });
    await expect(handler.approveAndPublishRfi(req)).rejects.toThrow('Insufficient evidence');
    expect(claimRfiApproval).not.toHaveBeenCalled();
  });

  it('prevents a reassigned reviewer from resuming another reviewer’s claim', async () => {
    readJiraIssue.mockResolvedValue({ fields: { assignee: { accountId: 'new' } } });
    getRfiRecord.mockResolvedValue({ status: 'publishing', analysis: {
      pendingOfficialReply: 'Use 250 mm.', publishReviewer: 'original', replyMode: 'jira_public_comment',
    } });
    await expect(handler.approveAndPublishRfi({
      context: { accountId: 'new', extension: { issue: { key: 'CLSD-17' } } },
      payload: { officialReply: 'Use 250 mm.' },
    })).rejects.toThrow('original reviewer');
  });

  it('blocks publication when the pinned Confluence specification version has been superseded', async () => {
    const api = require('@forge/api').default;
    api.asUser.mockReturnValue({
      requestConfluence: jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ id: 'page-1', title: 'Concrete Spec', version: { number: 3 } }),
      }),
    });
    readJiraIssue.mockResolvedValue({ fields: { assignee: { accountId: 'r1' } } });
    getRfiRecord.mockResolvedValue({
      status: 'awaiting_review',
      analysis: {
        specPageId: 'page-1',
        specPageTitle: 'Concrete Spec',
        specVersion: 2,
        draft: 'Use 225 mm slab [SPEC-03-30-00].',
        verifiedCitations: [{
          marker: 'SPEC-03-30-00',
          pageId: 'page-1',
          pageTitle: 'Concrete Spec',
          versionNumber: 2,
          text: 'Use 225 mm slab.',
        }],
      },
    });
    await expect(handler.approveAndPublishRfi({
      context: { accountId: 'r1', extension: { issue: { key: 'CLSD-17' } } },
      payload: { officialReply: 'Use 225 mm slab [SPEC-03-30-00].' },
    })).rejects.toThrow('updated from v2 to v3');
    expect(claimRfiApproval).not.toHaveBeenCalled();
  });

  it('blocks concurrent resume retries from duplicating Jira comments', async () => {
    const { claimRfiResume } = require('../services/rfiStore');
    claimRfiResume.mockResolvedValue(false);
    readJiraIssue.mockResolvedValue({ fields: { assignee: { accountId: 'r1' } } });
    getRfiRecord.mockResolvedValue({
      status: 'publishing',
      updated_at: '2026-12-20 10:00:00',
      analysis: {
        pendingOfficialReply: 'Use 250 mm.',
        publishReviewer: 'r1',
        replyMode: 'jira_public_comment',
        publishInFlight: false,
      },
    });
    await expect(handler.approveAndPublishRfi({
      context: { accountId: 'r1', extension: { issue: { key: 'CLSD-17' } } },
      payload: { officialReply: 'Use 250 mm.' },
    })).rejects.toThrow('Another publish action has already started');
  });
});
