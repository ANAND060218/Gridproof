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
    expect(isRfiIssue({ fields: { labels: ['gridproof-rfi'], summary: 'Slab question' } })).toBe(true);
    expect(isRfiIssue({ fields: { issuetype: { name: 'Task' }, summary: 'Update drawing register' } })).toBe(false);
  });

  it('applies configured project and issue-type boundaries', () => {
    const config = {
      rfiProjects: ['CLSD'],
      rfiIssueTypes: ['Request for Information'],
      rfiLabel: 'gridproof-rfi',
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
      summary: '[RFI-7] Slab drawing discrepancy',
      description: 'The room to 5 slab on the structural drawing is 225 mm.',
    });
    expect(analysis.missingInformation).toContain('Exact grid/zone or room location');
    expect(analysis.missingInformation).toContain('Affected drawing sheet or detail');
  });

  it('accepts named building zones without digits and skips drawing requirement for spec-only RFIs', () => {
    const specOnly = analyzeRfiQuestion({
      summary: '[RFI-20] Firestop submittal at stairwell',
      description: 'Confirm UL 1479 2 hr firestop system for the north stairwell against Section 07 84 00.',
    });
    expect(specOnly.missingInformation).toEqual([]);
    expect(specOnly.status).toBe('evidence_pending');

    expect(getUnverifiedDrawings('See CLSD-17 and UL-1479 tested system.')).toEqual([]);
    const drawingWithoutSheet = analyzeRfiQuestion({
      summary: '[RFI-21] Firestop detail on drawing at Grid B2',
      description: 'Confirm UL-1479 firestop system shown on the mechanical drawing at Grid B2.',
    });
    expect(drawingWithoutSheet.missingInformation).toContain('Affected drawing sheet or detail');
  });

  it('handles unseen natural-language electrical, MEP, and structural RFIs without dead-ends', () => {
    const elec = analyzeRfiQuestion({
      summary: '[RFI-31] Panelboard clearance in electrical room',
      description: 'Confirm 42 in working clearance in front of 400A panelboard on 2nd floor.',
    });
    expect(elec.discipline).toBe('electrical');
    expect(elec.status).toBe('evidence_pending');
    expect(elec.missingInformation).toEqual([]);

    const mep = analyzeRfiQuestion({
      summary: '[RFI-32] Chiller piping support at boiler room',
      description: 'Confirm hanger spacing for 10 in chilled water pipe in the boiler room.',
    });
    expect(mep.discipline).toBe('mechanical');
    expect(mep.status).toBe('evidence_pending');
  });
});
