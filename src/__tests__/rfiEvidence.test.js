jest.mock('@forge/llm', () => ({
  chat: jest.fn(),
}));

jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

jest.mock('../services/rfiStore', () => ({
  listSpecChunks: jest.fn(),
}));

jest.mock('../services/confluencePages', () => ({
  listConfluencePagesInSpace: jest.fn(),
}));

import api from '@forge/api';
import { listSpecChunks } from '../services/rfiStore';
import { listConfluencePagesInSpace } from '../services/confluencePages';
import { verifyReply } from '../services/citationVerifier';
import { buildStyledPdfString } from '../frontend/rfi-report-frame/rfiReportBuilder';
import { retrieveRfiEvidence } from '../services/rfiEvidence';

const specPage = {
  id: 'page-1',
  title: 'Project Spec Book',
  status: 'current',
  spaceId: 'space-1',
  version: { number: 4 },
  body: {
    atlas_doc_format: {
      value: JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'heading',
            content: [{ type: 'text', text: '03 30 00 — Cast-in-Place Concrete' }],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Typical Level 3 floor slabs are 225 mm thick and use concrete with a specified compressive strength of 35 MPa.' }],
          },
        ],
      }),
    },
  },
};

function response(data) {
  return { ok: true, status: 200, json: async () => data };
}

describe('retrieveRfiEvidence', () => {
  const requestConfluence = jest.fn();
  const requestJira = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    api.asUser.mockReturnValue({ requestConfluence, requestJira });
    requestConfluence.mockResolvedValue(response(specPage));
    requestJira.mockResolvedValue(response({ total: 0, issues: [] }));
    listSpecChunks.mockResolvedValue([]);
    listConfluencePagesInSpace.mockResolvedValue({ pages: [], incomplete: false });
  });

  it('pins the verified draft to the current Confluence page version', async () => {
    const result = await retrieveRfiEvidence({
      questionText: 'Drawing S-204 shows a 200 mm concrete slab at Grid B4, but the spec says 225 mm.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1' },
    });

    expect(result.status).toBe('awaiting_review');
    expect(result.analysis).toMatchObject({
      evidenceComplete: true,
      specPageId: 'page-1',
      specPageTitle: 'Project Spec Book',
      specVersion: 4,
    });
    expect(result.analysis.draft).toContain('225 mm');
    expect(result.analysis.verifiedCitations[0]).toMatchObject({
      sourceType: 'confluence',
      pageId: 'page-1',
      versionNumber: 4,
    });
    expect(result.citations).toHaveLength(1);
  });

  it('searches configured indexed pages while keeping each citation pinned to its own version', async () => {
    const firePage = {
      id: 'page-2',
      title: 'Firestopping Specification',
      status: 'current',
      spaceId: 'space-2',
      version: { number: 7 },
      body: {
        atlas_doc_format: {
          value: {
            type: 'doc',
            content: [
              {
                type: 'heading',
                content: [{ type: 'text', text: '07 84 00 — Firestopping' }],
              },
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Seal firestop penetrations through rated assemblies with a tested system.' }],
              },
            ],
          },
        },
      },
    };
    requestConfluence.mockImplementation((path) => response(
      path.includes('/pages/page-2?') ? firePage : specPage,
    ));

    const result = await retrieveRfiEvidence({
      questionText: 'How should firestop penetrations through the rated wall be sealed?',
      projectKey: 'ENG',
      config: { specPageIds: ['page-1', 'page-2'], units: ['mm'] },
    });

    expect(result.status).toBe('awaiting_review');
    expect(result.analysis.specPageId).toBe('page-2');
    expect(result.analysis.specVersion).toBe(7);
    expect(result.analysis.verifiedCitations).toEqual(expect.arrayContaining([
      expect.objectContaining({ pageId: 'page-2', versionNumber: 7, sectionNumber: '07 84 00' }),
    ]));
  });

  it('resolves current pages from indexed chunks when the configured space listing is empty', async () => {
    const indexedPage = { ...specPage, spaceId: 'space-1' };
    listSpecChunks.mockResolvedValue([{ pageId: 'page-1' }]);
    requestConfluence.mockImplementation((path) => response(
      path.includes('/pages/page-1?') ? indexedPage : {},
    ));

    const result = await retrieveRfiEvidence({
      questionText: 'Drawing S-204 shows a 200 mm concrete slab at Grid B4, but the spec says 225 mm.',
      projectKey: 'ENG',
      config: { targetSpaceId: 'space-1' },
      userId: 'user-1',
    });

    expect(listConfluencePagesInSpace).toHaveBeenCalledWith('space-1', 'user-1');
    expect(listSpecChunks).toHaveBeenCalledWith(200);
    expect(result.status).toBe('awaiting_review');
    expect(result.analysis).toMatchObject({
      specPageId: 'page-1',
      specVersion: 4,
      evidenceComplete: true,
    });
    expect(result.analysis.incompleteNotices[0]).toContain('Forge SQL spec index');
  });

  it('does not use an indexed page from outside the configured Confluence space', async () => {
    listSpecChunks.mockResolvedValue([{ pageId: 'page-2' }]);
    requestConfluence.mockImplementation((path) => response(
      path.includes('/pages/page-2?') ? { ...specPage, id: 'page-2', spaceId: 'other-space' } : {},
    ));

    const result = await retrieveRfiEvidence({
      questionText: 'Concrete slab thickness at Grid B4.',
      projectKey: 'ENG',
      config: { targetSpaceId: 'space-1' },
      userId: 'user-1',
    });

    expect(result.status).toBe('evidence_pending');
    expect(result.analysis.note).toContain('outside the configured space');
    expect(result.analysis.evidenceComplete).toBe(false);
  });

  it('uses an approved, location-matched change order ahead of the specification', async () => {
    requestJira.mockResolvedValue(response({
      fields: {
        summary: 'CO-04 Approved change: Grid B4 slab thickness',
        description: {
          type: 'doc',
          content: [{
            type: 'paragraph',
            content: [{
              type: 'text',
              text: 'APPROVED CHANGE ORDER CO-04. At Grid B4 only, supersede the 225 mm slab in Section 03 30 00 with a 250 mm slab.',
            }],
          }],
        },
        status: { statusCategory: { key: 'done' } },
      },
    }));

    const result = await retrieveRfiEvidence({
      questionText: 'Drawing S-204 shows a 200 mm concrete slab at Grid B4, but the spec says 225 mm.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1', changeOrderKey: 'ENG-42' },
    });

    expect(result.status).toBe('awaiting_review');
    expect(result.analysis.governingSource).toContain('CO-04');
    expect(result.analysis.draft).toContain('250 mm');
    expect(result.analysis.verifiedCitations).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceType: 'jira', issueKey: 'ENG-42' }),
    ]));
    expect(result.citations).toHaveLength(0);
  });

  it('discovers and applies a location-matched approved change order when the RFI has no preselected key', async () => {
    requestJira.mockResolvedValue(response({
      total: 1,
      issues: [{
        key: 'ENG-42',
        fields: {
          summary: 'CO-04 approved change order for Grid B4',
          description: 'APPROVED CHANGE ORDER. At Grid B4, supersede the 225 mm slab with a 250 mm slab.',
          status: { statusCategory: { key: 'done' } },
        },
      }],
    }));

    const result = await retrieveRfiEvidence({
      questionText: 'Concrete slab thickness at Grid B4, Drawing S-204.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1' },
      userId: 'user-1',
    });

    expect(result.status).toBe('awaiting_review');
    expect(result.analysis.governingSource).toContain('CO-04');
    expect(result.analysis.draft).toContain('250 mm');
    expect(result.analysis.verifiedCitations).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceType: 'jira', issueKey: 'ENG-42' }),
    ]));
  });

  it('discloses change-order search failure while keeping the verified specification draft', async () => {
    requestJira.mockResolvedValue({ ok: false, status: 403, text: async () => 'no project search access' });

    const result = await retrieveRfiEvidence({
      questionText: 'Concrete slab thickness at Grid B4, Drawing S-204.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1' },
      userId: 'user-1',
    });

    expect(result.status).toBe('awaiting_review');
    expect(result.analysis.draft).toContain('225 mm');
    expect(result.analysis.evidenceNote).toContain('results may be incomplete');
  });

  it('does not treat an unapproved Jira change order as governing', async () => {
    requestJira.mockResolvedValue(response({
      fields: {
        summary: 'CO-04 change: Grid B4 slab thickness',
        description: 'APPROVED CHANGE ORDER CO-04. At Grid B4 only, use a 250 mm slab.',
        status: { statusCategory: { key: 'new' } },
      },
    }));

    const result = await retrieveRfiEvidence({
      questionText: 'Concrete slab at Grid B4, Drawing S-204.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1', changeOrderKey: 'ENG-42' },
    });

    expect(result.status).toBe('awaiting_review');
    expect(result.analysis.governingSource).toContain('03 30 00');
    expect(result.analysis.evidenceNote).toContain('is not in approvedStatusNames');
    expect(result.analysis.draft).not.toContain('250 mm');
  });

  it('marks similar approved rulings as stale when the cited Confluence page version changed', async () => {
    const result = await retrieveRfiEvidence({
      questionText: 'Concrete slab thickness at Grid B4, Drawing S-204.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1' },
      approvedPrecedents: [
        {
          issueKey: 'ENG-10',
          discipline: 'structural',
          governingSource: '03 30 00',
          sourcePageId: 'page-1',
          sourceVersion: 3,
          question: 'Concrete slab thickness at Grid B2.',
          answer: 'Use 225 mm concrete slab per Section 03 30 00.',
          approvedBy: 'reviewer-1',
          approvedAt: '2026-12-01 10:00:00',
        },
      ],
    });

    expect(result.analysis.matchedPrecedents).toHaveLength(1);
    expect(result.analysis.matchedPrecedents[0]).toMatchObject({
      issueKey: 'ENG-10',
      stale: true,
    });
    expect(result.analysis.matchedPrecedents[0].reviewNote).toContain('Source updated since this ruling');
  });

  it('rejects a change order whose status name is Rejected even if statusCategory is done', async () => {
    requestJira.mockResolvedValue(response({
      fields: {
        summary: 'CO-05 change: Grid B4 slab thickness',
        description: 'APPROVED CHANGE ORDER CO-05. At Grid B4 only, use a 275 mm slab.',
        status: { name: 'Rejected', statusCategory: { key: 'done' } },
      },
    }));

    const result = await retrieveRfiEvidence({
      questionText: 'Concrete slab at Grid B4, Drawing S-204.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1', changeOrderKey: 'ENG-43' },
    });

    expect(result.analysis.governingSource).toContain('03 30 00');
    expect(result.analysis.draft).not.toContain('275 mm');
  });

  it('does not apply a Level 3 Grid B4 change order to Level 3 Grid C2, and accepts status-approved CO without literal phrase', async () => {
    requestJira.mockResolvedValue(response({
      fields: {
        summary: 'CO-04 slab revision',
        description: 'At Level 3 Grid B4 only, use a 250 mm slab.',
        status: { name: 'Approved', statusCategory: { key: 'done' } },
      },
    }));

    const mismatched = await retrieveRfiEvidence({
      questionText: 'Concrete slab at Level 3 Grid C2, Drawing S-204.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1', changeOrderKey: 'ENG-44' },
    });
    expect(mismatched.analysis.governingSource).toContain('03 30 00');
    expect(mismatched.analysis.draft).toContain('225 mm');

    const matched = await retrieveRfiEvidence({
      questionText: 'Concrete slab at Level 3 Grid B4, Drawing S-204.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1', changeOrderKey: 'ENG-44' },
    });
    expect(matched.analysis.governingSource).toContain('CO-04');
  });

  it('matches seeded CO-04 for seeded TEST_RFI after submitting "Level 3 Server Room, Grid B4"', async () => {
    requestJira.mockResolvedValue(response({
      fields: {
        summary: 'CO-04 Approved change: Level 3 Server Room Grid B4 slab thickness',
        description: 'APPROVED CHANGE ORDER CO-04. For the Level 3 Server Room at Grid B4 only, supersede the typical 225 mm slab thickness in Specification Section 03 30 00 with a 250 mm slab. This change does not apply outside the stated zone.',
        status: { name: 'Done', statusCategory: { key: 'done' } },
      },
    }));

    const result = await retrieveRfiEvidence({
      questionText: '[RFI-7] Drawing S-204 slab thickness discrepancy\nDrawing S-204 shows a 200 mm concrete slab on Level 3, but Spec 03 30 00 says 225 mm. Which governs for pour next week?\n\nLocation (grid/zone) was intentionally omitted; request this clarification before recommending a governing detail.\nLevel 3 Server Room, Grid B4',
      projectKey: 'CLSD',
      existingAnalysis: { specPageId: 'page-1', changeOrderKey: 'CLSD-126' },
    });
    expect(result.analysis.discrepancy.rows.filter(r => r.governing).map(r => r.value)).toEqual(['250 mm']);
    const check = text => verifyReply(text + ' [CLSD-126].', result.analysis);
    expect(verifyReply(result.analysis.draft, result.analysis).verified).toBe(true);
    expect(check('Use 250 mm at Grid B4').verified).toBe(true);
    expect(check('Use 250 mm instead of 225 mm at Grid B4').verified).toBe(true);
    for (const phrase of ['Use 25 mm', 'Use 225 mm', 'Use 225 mm instead of 250 mm at Grid B4',
      'Use 250 mm at Grid C2', 'Use 250 mm [FABRICATED]', 'Use 250 mm cover', 'Do not use 250 mm']) {
      expect(check(phrase).verified).toBe(false);
    }
    const report = buildStyledPdfString({ issueKey: 'CLSD-127', record: result });
    expect(report).toContain('250 mm [Governing]');
    expect(report).not.toContain('225 mm [Governing]');
    expect(result.analysis.discrepancy.summary).toContain('(250 mm)');
    expect(result.analysis.governingSource).toContain('CO-04');
    expect(result.analysis.draft).toContain('250 mm');
  });

  it('does not apply a Level 2 Grid B4 change order to a Level 3 Grid B4 RFI', async () => {
    requestJira.mockResolvedValue(response({
      fields: {
        summary: 'CO-04 slab revision',
        description: 'At Level 2 Grid B4 only, use a 250 mm slab.',
        status: { name: 'Approved', statusCategory: { key: 'done' } },
      },
    }));

    const result = await retrieveRfiEvidence({
      questionText: 'Concrete slab at Level 3 Grid B4, Drawing S-204.',
      projectKey: 'ENG',
      existingAnalysis: { specPageId: 'page-1', changeOrderKey: 'ENG-45' },
    });

    expect(result.analysis.governingSource).toContain('03 30 00');
    expect(result.analysis.draft).not.toContain('250 mm');
  });

  it('keeps "review all tied sources" out of the subcontractor-facing draft when two spec sections tie', async () => {
    requestJira.mockResolvedValue(response({ issues: [] }));
    const secondSpecPage = {
      id: 'page-2',
      title: 'Mechanical Spec Book',
      status: 'current',
      spaceId: 'space-1',
      version: { number: 2 },
      body: {
        atlas_doc_format: {
          value: JSON.stringify({
            type: 'doc',
            content: [
              { type: 'heading', content: [{ type: 'text', text: '23 05 00 — Concrete Sleeve Requirements' }] },
              { type: 'paragraph', content: [{ type: 'text', text: 'Coordinate concrete slab sleeves at Level 3.' }] },
            ],
          }),
        },
      },
    };
    listConfluencePagesInSpace.mockResolvedValueOnce({ pages: [specPage, secondSpecPage], incomplete: false });
    const result = await retrieveRfiEvidence({
      questionText: 'Confirm concrete slab and sleeves at Level 3.',
      projectKey: 'ENG',
      config: { specSpaces: ['space-1'] },
    });

    expect(result.analysis.precedenceReason).toContain('review all tied sources');
    expect(result.analysis.draft).not.toContain('review all tied sources');
  });

  it('ranks a Confluence Addendum page above a Specification Section', async () => {
    requestJira.mockResolvedValue(response({ issues: [] }));
    const addendumPage = {
      id: 'page-add',
      title: 'Addendum 1 - Structural Revisions',
      status: 'current',
      spaceId: 'space-1',
      version: { number: 1 },
      body: {
        atlas_doc_format: {
          value: JSON.stringify({
            type: 'doc',
            content: [
              { type: 'heading', content: [{ type: 'text', text: '03 30 00 — Concrete Slab Addendum' }] },
              { type: 'paragraph', content: [{ type: 'text', text: 'Revise Level 3 concrete slab thickness to 240 mm.' }] },
            ],
          }),
        },
      },
    };
    listConfluencePagesInSpace.mockResolvedValueOnce({ pages: [specPage, addendumPage], incomplete: false });

    const result = await retrieveRfiEvidence({
      questionText: 'Level 3 concrete slab thickness?',
      projectKey: 'ENG',
      config: { specSpaces: ['space-1'] },
    });

    expect(result.analysis.governingSource).toContain('Concrete Slab Addendum');
    expect(result.analysis.draft).toContain('240 mm');
    expect(result.analysis.precedenceReason).toContain('Addendum governs');
  });

  it('retrieves relevant spec section via construction synonym expansion (rebar -> reinforcement)', async () => {
    requestJira.mockResolvedValue(response({ issues: [] }));
    const rebarPage = {
      id: 'page-rebar',
      title: 'Structural Spec Book',
      status: 'current',
      spaceId: 'space-1',
      version: { number: 1 },
      body: {
        atlas_doc_format: {
          value: JSON.stringify({
            type: 'doc',
            content: [
              { type: 'heading', content: [{ type: 'text', text: '03 20 00 — Concrete Reinforcing' }] },
              { type: 'paragraph', content: [{ type: 'text', text: 'Maintain 50 mm minimum cover over reinforcing steel.' }] },
            ],
          }),
        },
      },
    };
    listConfluencePagesInSpace.mockResolvedValueOnce({ pages: [rebarPage], incomplete: false });

    const result = await retrieveRfiEvidence({
      questionText: 'What cover is required for rebar?',
      projectKey: 'ENG',
      config: { specSpaces: ['space-1'] },
    });

    expect(result.status).toBe('awaiting_review');
    expect(result.analysis.governingSource).toContain('03 20 00');
    expect(result.analysis.draft).toContain('50 mm');
  });
  it('distinguishes identical section numbers on different pages and stops on conflicting text', async () => {
    const other = JSON.parse(JSON.stringify(specPage));
    other.id = 'page-2';
    const run = () => retrieveRfiEvidence({ questionText: 'Level 3 slab thickness at Grid C2',
      projectKey: 'ENG', config: { specSpaces: ['space-1'] } });
    listConfluencePagesInSpace.mockResolvedValue({ pages: [specPage, other], incomplete: false });
    const result = await run();
    expect(result.analysis.evidenceRows.filter(r => r.isGoverning)).toHaveLength(1);
    expect(new Set(result.analysis.evidenceRows.map(r => r.marker)).size).toBe(2);
    other.body.atlas_doc_format.value = other.body.atlas_doc_format.value.replace('225 mm', '240 mm');
    const disputed = await run();
    expect(disputed.status).toBe('evidence_pending');
    expect(disputed.analysis.draft).toBeNull();
  });
});
