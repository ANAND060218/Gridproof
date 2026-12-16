import { analyzeRfiQuestion, getUnverifiedDrawings, isRfiIssue } from '../services/rfiAnalysisEngine';

describe('RFI analysis engine', () => {
  it('holds a concrete discrepancy for missing grid/zone details', () => {
    const analysis = analyzeRfiQuestion({
      summary: '[RFI-7] Drawing S-204 slab thickness discrepancy',
      description: {
        type: 'doc',
        content: [{
          type: 'paragraph',
          content: [{ type: 'text', text: 'Drawing S-204 shows a 200 mm slab, but the spec says 225 mm. Which governs for pour next week?' }],
        }],
      },
    });

    expect(analysis).toMatchObject({
      status: 'awaiting_clarification',
      discipline: 'structural',
      urgency: 'medium',
      missingInformation: ['Exact grid/zone or room location'],
      clarificationQuestion: 'Which exact grid, zone, or room is affected?',
    });
    expect(analysis.note).toContain('No answer has been drafted');
  });

  it('moves complete RFI details to evidence retrieval without inventing an answer', () => {
    const analysis = analyzeRfiQuestion({
      summary: 'RFI-12: slab detail at Grid B4',
      description: 'Drawing S-204 shows a 200 mm slab at Grid B4. Please confirm the governing requirement.',
    });

    expect(analysis).toMatchObject({
      status: 'evidence_pending',
      missingInformation: [],
    });
  });

  it('recognizes RFI issue types and labels without matching ordinary work', () => {
    expect(isRfiIssue({ fields: { issuetype: { name: 'RFI' }, summary: 'Slab question' } })).toBe(true);
    expect(isRfiIssue({ fields: { labels: ['plumbline-rfi'], summary: 'Slab question' } })).toBe(true);
    expect(isRfiIssue({ fields: { issuetype: { name: 'Task' }, summary: 'Update drawing register' } })).toBe(false);
  });

  it('applies configured project and issue-type boundaries', () => {
    const config = {
      rfiProjects: ['CLSD'],
      rfiIssueTypes: ['Request for Information'],
      rfiLabel: 'plumbline-rfi',
    };
    expect(isRfiIssue({
      fields: {
        project: { key: 'clsd' },
        issuetype: { name: 'Request for Information' },
        summary: 'Slab question',
      },
    }, config)).toBe(true);
    expect(isRfiIssue({
      fields: {
        project: { key: 'OTHER' },
        issuetype: { name: 'Request for Information' },
        summary: 'Slab question',
      },
    }, config)).toBe(false);
    expect(isRfiIssue({
      fields: {
        project: { key: 'CLSD' },
        issuetype: { name: 'Task' },
        summary: 'Update drawing register',
      },
    }, config)).toBe(false);
  });

  it('does not treat "is 225" as a drawing sheet or "room to 5" as a location', () => {
    expect(getUnverifiedDrawings('Slab is 225 mm at 35 MPa to 250 mm.')).toEqual([]);
    const analysis = analyzeRfiQuestion({
      summary: '[RFI-7] Slab question',
      description: 'The room to 5 slab is 225 mm.',
    });
    expect(analysis.missingInformation).toContain('Exact grid/zone or room location');
    expect(analysis.missingInformation).toContain('Affected drawing sheet or detail');
  });

  it('excludes issue/code prefixes like CLSD-17 and UL-1479 from drawing sheets', () => {
    expect(getUnverifiedDrawings('See CLSD-17 and UL-1479 tested system.')).toEqual([]);
    const analysis = analyzeRfiQuestion({
      summary: '[RFI-20] Firestop at Grid B2',
      description: 'Confirm UL-1479 firestop system referenced in CLSD-17 at Grid B2.',
    });
    expect(analysis.missingInformation).toContain('Affected drawing sheet or detail');
  });
});
