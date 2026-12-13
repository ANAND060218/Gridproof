import { resolvePrecedence } from '../services/precedenceEngine';

describe('resolvePrecedence', () => {
  it('selects an approved change order over the specification and drawing', () => {
    const drawing = { type: 'Drawing Note', key: 'S-204' };
    const spec = { type: 'Specification Section', key: '03 30 00' };
    const changeOrder = { type: 'Approved Change Order', key: 'CO-04' };

    expect(resolvePrecedence([drawing, spec, changeOrder])).toEqual({
      winner: changeOrder,
      overridden: [spec, drawing],
      tied: false,
      reason: 'Approved Change Order governs over lower-authority sources, including Specification Section, Drawing Note.',
    });
  });

  it('reports ties explicitly when two sources share the highest authority type', () => {
    const specA = { type: 'Specification Section', key: '03 30 00' };
    const specB = { type: 'Specification Section', key: '03 31 00' };
    const result = resolvePrecedence([specA, specB]);
    expect(result.tied).toBe(true);
    expect(result.reason).toContain('Two or more Specification Section sources apply');
  });

  it('does not silently accept unsupported source types', () => {
    expect(() => resolvePrecedence([{ type: 'Email' }])).toThrow('Unsupported authority type');
  });
});
