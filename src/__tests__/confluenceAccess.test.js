jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

import { redactInaccessibleConfluenceData } from '../services/confluenceAccess';

describe('confluenceAccess', () => {
  test('redacts Confluence excerpts and draft when user lacks page access', async () => {
    const analysis = {
      specPageId: 'page-secret',
      draft: 'Typical slabs are 225 mm thick [SPEC-1].',
      verifiedCitations: [
        { marker: 'SPEC-1', pageId: 'page-secret', sourceType: 'confluence', text: '225 mm slab' },
        { marker: 'CO-04', issueKey: 'CLSD-16', sourceType: 'jira', text: '250 mm slab' },
      ],
      evidenceRows: [
        { marker: 'SPEC-1', pageId: 'page-secret', sourceType: 'confluence', extractedValue: '225 mm slab' },
      ],
      matchedPrecedents: [
        { issueKey: 'CLSD-10', sourcePageId: 'page-secret', answer: 'Secret spec answer' },
      ],
    };
    const citations = [
      { pageId: 'page-secret', sourceType: 'confluence', text: '225 mm slab' },
    ];

    const result = await redactInaccessibleConfluenceData({
      analysis,
      citations,
      checkPageAccess: async (pageId) => pageId !== 'page-secret',
    });

    expect(result.restrictedPageIds).toEqual(['page-secret']);
    expect(result.analysis.draft).toContain('Restricted source');
    expect(result.analysis.verifiedCitations[0].text).toBe('Restricted source');
    expect(result.analysis.verifiedCitations[0].restricted).toBe(true);
    expect(result.analysis.verifiedCitations[1].text).toBe('250 mm slab');
    expect(result.analysis.evidenceRows[0].extractedValue).toBe('Restricted source');
    expect(result.analysis.matchedPrecedents[0].answer).toBe('Restricted source');
    expect(result.citations[0].text).toBe('Restricted source');
  });

  test('leaves excerpts intact when user has access', async () => {
    const analysis = {
      specPageId: 'page-open',
      draft: 'Typical slabs are 225 mm thick [SPEC-1].',
      verifiedCitations: [{ marker: 'SPEC-1', pageId: 'page-open', text: '225 mm slab' }],
    };

    const result = await redactInaccessibleConfluenceData({
      analysis,
      citations: [],
      checkPageAccess: async () => true,
    });

    expect(result.restrictedPageIds).toEqual([]);
    expect(result.analysis.draft).toBe('Typical slabs are 225 mm thick [SPEC-1].');
    expect(result.analysis.verifiedCitations[0].text).toBe('225 mm slab');
  });
  test('suppresses legacy duplicate governing decisions without rewriting history', async () => {
    const analysis = { governingSource: 'CO-04', discrepancy: { rows: [
      { governing: true, value: '225 mm' }, { governing: true, value: '250 mm' },
    ] } };
    const result = await redactInaccessibleConfluenceData({ analysis });
    expect(result.analysis.discrepancy).toBeNull();
    expect(result.analysis.evidenceComplete).toBe(false);
    expect(analysis.discrepancy.rows).toHaveLength(2);
  });
});
