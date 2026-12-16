import { analyzeDiscrepancies } from '../services/discrepancyEngine';

describe('analyzeDiscrepancies', () => {
  it('detects conflicting slab thicknesses across drawing, spec, and change order', () => {
    const result = analyzeDiscrepancies([
      { type: 'Drawing Note', title: 'RFI Question', text: 'Drawing S-204 shows 200 mm slab.' },
      { type: 'Specification Section', title: '03 30 00', versionNumber: 2, text: 'Spec says 225 mm.' },
      { type: 'Approved Change Order', title: 'CO-04', issueKey: 'CLSD-16', text: 'Use 250 mm slab.' },
    ], { governingSource: 'CO-04' });

    expect(result.hasDiscrepancy).toBe(true);
    expect(result.rows).toHaveLength(3);
    expect(result.rows.find((r) => r.governing)?.value).toBe('250 mm');
  });

  it('converts imperial units to mm for comparison', () => {
    const result = analyzeDiscrepancies([
      { type: 'Drawing Note', title: 'Drawing', text: 'Slab thickness 10 inch.' },
      { type: 'Specification Section', title: 'Spec', versionNumber: 1, text: 'Slab thickness 225 mm.' },
    ], { governingSource: 'Spec' });

    expect(result.hasDiscrepancy).toBe(true);
    expect(result.rows[0].convertedValue).toBe('254 mm');
  });

  it('returns no discrepancy when values match or only one measurement exists', () => {
    const result = analyzeDiscrepancies([
      { type: 'Drawing Note', title: 'Drawing', text: 'Slab thickness 225 mm.' },
      { type: 'Specification Section', title: 'Spec', versionNumber: 1, text: 'Slab thickness 225 mm.' },
    ]);

    expect(result.hasDiscrepancy).toBe(false);
    expect(result.rows).toEqual([]);
  });

  it('ignores units not in the configured allowedUnits list', () => {
    const result = analyzeDiscrepancies([
      { type: 'Drawing Note', title: 'Drawing', text: 'Slab thickness 10 in.' },
      { type: 'Specification Section', title: 'Spec', versionNumber: 1, text: 'Slab thickness 225 mm.' },
    ], { allowedUnits: ['mm'] });

    expect(result.hasDiscrepancy).toBe(false);
  });

  it('reports 25.4 mm and 1 inch as equivalent rather than a conflict', () => {
    const result = analyzeDiscrepancies([
      { type: 'Drawing Note', title: 'Drawing', text: 'Embedment 1 inch.' },
      { type: 'Specification Section', title: 'Spec', versionNumber: 2, text: 'Embedment 25.4 mm.' },
    ]);

    expect(result.hasDiscrepancy).toBe(false);
    expect(result.hasEquivalence).toBe(true);
    expect(result.summary).toContain('Equivalent values');
  });

  it('does not compare unrelated attributes like 225 mm slab thickness vs 150 mm lap splice', () => {
    const result = analyzeDiscrepancies([
      { type: 'Drawing Note', title: 'S-204', text: 'Rebar lap splice length shall be 150 mm minimum.' },
      { type: 'Specification Section', title: '03 30 00', versionNumber: 2, text: 'Concrete slab thickness is 225 mm.' },
    ]);

    expect(result.hasDiscrepancy).toBe(false);
    expect(result.rows).toEqual([]);
  });
});
