import { buildEvidenceRows } from '../services/evidencePresenter';

describe('buildEvidenceRows', () => {
  it('marks governing, superseded, and restricted sources cleanly', () => {
    const rows = buildEvidenceRows({
      governingSource: 'CO-04 Approved change',
      sources: [
        {
          marker: 'CLSD-16',
          type: 'Approved Change Order',
          sourceType: 'jira',
          issueKey: 'CLSD-16',
          title: 'CO-04 Approved change',
          text: 'Supersede 225 mm with 250 mm.',
        },
        {
          marker: 'SPEC-03-30-00',
          type: 'Specification Section',
          sourceType: 'confluence',
          pageId: 'page-1',
          pageTitle: 'Spec Book',
          versionNumber: 2,
          sectionNumber: '03 30 00',
          title: '03 30 00 Cast-in-Place Concrete',
          text: 'Typical slab is 225 mm thick.',
        },
      ],
      restrictedSources: [{ marker: 'SPEC-RESTRICTED', type: 'Specification Section', reference: 'Restricted Page' }],
    });

    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ sourceType: 'jira', pageId: null, isGoverning: true, isOverridden: false, href: '/browse/CLSD-16' });
    expect(rows[1]).toMatchObject({ sourceType: 'confluence', pageId: 'page-1', isGoverning: false, isOverridden: true, versionOrDate: 'v2' });
    expect(rows[2]).toMatchObject({ restricted: true, title: 'restricted source' });
  });
});
