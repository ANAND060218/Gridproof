import {
  extractMeasurementFacts,
  findSupersededValueConflicts,
  verifyDraftCitations,
} from '../services/citationVerifier';
import { analyzeDiscrepancies } from '../services/discrepancyEngine';

describe('verifyDraftCitations', () => {
  const citations = [{
    id: 'SPEC-03-30-00',
    pageId: 'page-1',
    pageTitle: 'Spec Book',
    versionNumber: 2,
    text: 'Section 03 30 00 specifies a typical 225 mm slab with 35 MPa concrete.',
  }];

  it('verifies numeric facts and section references against a versioned citation', () => {
    const result = verifyDraftCitations(
      'Use a 225 mm slab of 35 MPa concrete per Section 03 30 00 [SPEC-03-30-00].',
      citations,
    );

    expect(result.verified).toBe(true);
    expect(result.verifiedCitations[0]).toMatchObject({
      pageId: 'page-1',
      pageTitle: 'Spec Book',
      versionNumber: 2,
    });
    expect(result.unverifiedSentences).toHaveLength(0);
  });

  it('flags a numeric claim absent from its cited source', () => {
    const result = verifyDraftCitations(
      'Use a 250 mm slab per Section 03 30 00 [SPEC-03-30-00].',
      citations,
    );

    expect(result.verified).toBe(false);
    expect(result.unverifiedSentences[0].reason).toContain('250 mm');
  });

  it('flags a sentence that has no source marker', () => {
    const result = verifyDraftCitations('Use a 225 mm slab.', citations);

    expect(result.verified).toBe(false);
    expect(result.unverifiedSentences[0].reason).toContain('No matching source citation');
  });

  it('keeps decimal measurements intact while splitting sentences', () => {
    const decimalCitation = [{
      id: 'DETAIL',
      pageId: 'page-2',
      pageTitle: 'Detail',
      versionNumber: 1,
      text: 'Provide a 12.5 mm separation.',
    }];

    expect(verifyDraftCitations('Provide a 12.5 mm separation [DETAIL].', decimalCitation).verified).toBe(true);
  });

  it('verifies a Jira change-order citation by issue key', () => {
    const result = verifyDraftCitations(
      'Use the approved 250 mm slab at Grid B4 [CLSD-42].',
      [{
        marker: 'CLSD-42',
        sourceType: 'jira',
        issueKey: 'CLSD-42',
        title: 'CO-04 approved change',
        text: 'Approved change order CO-04 sets a 250 mm slab at Grid B4.',
      }],
    );

    expect(result.verified).toBe(true);
    expect(result.verifiedCitations[0]).toMatchObject({
      sourceType: 'jira',
      issueKey: 'CLSD-42',
    });
  });

  it('rejects substring measurement matches like 5 mm, 25 mm, or 5 MPa against 225 mm / 35 MPa', () => {
    expect(verifyDraftCitations('Use a 5 mm slab [SPEC-03-30-00].', citations).verified).toBe(false);
    expect(verifyDraftCitations('Use a 25 mm slab [SPEC-03-30-00].', citations).verified).toBe(false);
    expect(verifyDraftCitations('Use 5 MPa concrete [SPEC-03-30-00].', citations).verified).toBe(false);
  });

  it('does not treat "3 in" in ordinary text as an inch measurement', () => {
    const facts = extractMeasurementFacts('Level 3 in the server room has 2 n items.');
    expect(facts).toEqual([]);
  });

  it('treats 1,200 mm as 1200 mm with default decimalSeparator and 12,5 mm as 12.5 mm with comma separator', () => {
    const thousandsCitation = [{
      id: 'SPEC-1',
      pageId: 'p1',
      pageTitle: 'Spec',
      versionNumber: 1,
      text: 'Provide a 1200 mm clearance.',
    }];
    expect(verifyDraftCitations('Provide a 1,200 mm clearance [SPEC-1].', thousandsCitation).verified).toBe(true);

    const commaDecimalCitation = [{
      id: 'SPEC-2',
      pageId: 'p2',
      pageTitle: 'Spec',
      versionNumber: 1,
      text: 'Provide a 12,5 mm joint.',
    }];
    expect(
      verifyDraftCitations('Provide a 12,5 mm joint [SPEC-2].', commaDecimalCitation, { decimalSeparator: ',' }).verified,
    ).toBe(true);
  });

  it('flags an edited reply that asserts a superseded value without the governing value', () => {
    const discrepancy = {
      detected: true,
      rows: [
        { source: 'CO-04', value: '250 mm', isGoverning: true },
        { source: '03 30 00', value: '225 mm', isGoverning: false },
      ],
    };

    expect(findSupersededValueConflicts('Use a 225 mm slab [SPEC-03-30-00].', discrepancy)).toHaveLength(1);
    expect(findSupersededValueConflicts('Supersede 225 mm with a 250 mm slab [CLSD-16].', discrepancy)).toEqual([]);

    // Also blocks 225 mm when CO-04 row itself mentions both 225 mm and 250 mm (real discrepancyEngine shape with `governing`)
    const coDiscrepancy = {
      detected: true,
      hasDiscrepancy: true,
      rows: [
        { reference: 'CO-04', value: '225 mm, 250 mm', governing: true },
        { reference: '03 30 00', value: '225 mm', governing: false },
      ],
    };
    expect(findSupersededValueConflicts('Use a 225 mm slab [SRFI-1].', coDiscrepancy)).toHaveLength(1);
    expect(findSupersededValueConflicts('Supersede 225 mm with 250 mm [SRFI-1].', coDiscrepancy)).toEqual([]);
  });

  it('blocks superseded 225 mm using the real output of analyzeDiscrepancies() (hasDiscrepancy without detected)', () => {
    const realDiscrepancy = analyzeDiscrepancies([
      {
        type: 'Approved Change Order',
        title: 'CO-04 slab revision',
        issueKey: 'SRFI-1',
        text: 'Supersede the typical 225 mm slab thickness with a 250 mm slab.',
      },
      {
        type: 'Specification Section',
        title: '03 30 00 Cast-in-Place Concrete',
        versionNumber: 2,
        text: 'Typical Level 3 floor slabs are 225 mm thick.',
      },
      {
        type: 'Drawing Note',
        title: 'RFI Question',
        text: 'Drawing S-204 shows a 200 mm slab.',
      },
    ], { governingSource: 'CO-04 slab revision' });

    expect(realDiscrepancy.hasDiscrepancy).toBe(true);
    expect(realDiscrepancy.detected).toBeUndefined();
    expect(findSupersededValueConflicts('Use a 225 mm slab [SRFI-1].', realDiscrepancy)).toHaveLength(1);
    expect(findSupersededValueConflicts('Use a 250 mm slab [SRFI-1].', realDiscrepancy)).toEqual([]);
  });

  it('verifies fire-rating hours and UL/ASTM standard codes against cited sources', () => {
    const fireCitations = [{
      id: 'SPEC-07-84-00',
      pageId: 'p-fire',
      pageTitle: 'Firestopping Spec',
      versionNumber: 2,
      text: 'Provide a 2 hr tested system per UL 1479 and ASTM E814.',
    }];
    expect(verifyDraftCitations('Install a 2 hours assembly per UL 1479 [SPEC-07-84-00].', fireCitations).verified).toBe(true);
    expect(verifyDraftCitations('Install a 3 hr assembly per UL 1479 [SPEC-07-84-00].', fireCitations).verified).toBe(false);
    expect(verifyDraftCitations('Install a 2 hr assembly per UL 9999 [SPEC-07-84-00].', fireCitations).verified).toBe(false);
  });

  it('rejects a measurement applied to the wrong grid within the same cited section', () => {
    const gridCitations = [{
      id: 'SPEC-03-30-00',
      pageId: 'p-slab',
      pageTitle: 'Concrete Slab Spec',
      versionNumber: 1,
      text: 'Provide 225 mm slab at B4 and 250 mm slab at C2.',
    }];
    expect(verifyDraftCitations('Provide 250 mm slab at Grid B4 [SPEC-03-30-00].', gridCitations).verified).toBe(false);
    expect(verifyDraftCitations('Provide 225 mm slab at Grid B4 [SPEC-03-30-00].', gridCitations).verified).toBe(true);
  });

  it('does not verify -25 mm against 25 mm or 12,5 mm against 125 mm', () => {
    const slabCitations = [{
      id: 'S',
      pageId: 'p-1',
      pageTitle: 'Spec',
      versionNumber: 1,
      text: 'Provide 25 mm cover and 125 mm embedment.',
    }];
    expect(verifyDraftCitations('Provide -25 mm cover [S].', slabCitations).verified).toBe(false);
    expect(verifyDraftCitations('Provide 12,5 mm embedment [S].', slabCitations).verified).toBe(false);
    expect(verifyDraftCitations('Provide 25 mm cover and 125 mm embedment [S].', slabCitations).verified).toBe(true);
  });

  it('rejects unsupported prose sentences even when paired with a verified measurement sentence', () => {
    const citations = [{
      id: 'S',
      pageId: 'p-1',
      pageTitle: 'Concrete Spec',
      versionNumber: 1,
      text: 'Provide 225 mm slab thickness.',
    }];
    const res = verifyDraftCitations('Pour without engineer approval [S]. Provide 225 mm slab thickness [S].', citations);
    expect(res.verified).toBe(false);
    expect(res.unverifiedSentences).toHaveLength(1);
    expect(res.unverifiedSentences[0].sentence).toContain('Pour without engineer approval');
  });
});
