import { chunkSpecPage } from '../services/specChunker';

describe('chunkSpecPage', () => {
  it('chunks numbered ADF sections and pins their source page version', () => {
    const body = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          content: [{ type: 'text', text: '03 30 00 — Cast-in-Place Concrete' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Typical slab thickness is 225 mm.' }],
        },
        {
          type: 'heading',
          content: [{ type: 'text', text: '07 84 00 — Firestopping' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Seal rated penetrations.' }],
        },
      ],
    };

    expect(chunkSpecPage({
      pageId: 'page-1',
      pageTitle: 'Spec Book',
      versionNumber: 4,
      body,
    })).toEqual([
      {
        sectionNumber: '03 30 00',
        title: 'Cast-in-Place Concrete',
        text: '03 30 00 — Cast-in-Place Concrete\nTypical slab thickness is 225 mm.',
        pageId: 'page-1',
        pageTitle: 'Spec Book',
        versionNumber: 4,
      },
      {
        sectionNumber: '07 84 00',
        title: 'Firestopping',
        text: '07 84 00 — Firestopping\nSeal rated penetrations.',
        pageId: 'page-1',
        pageTitle: 'Spec Book',
        versionNumber: 4,
      },
    ]);
  });

  it('chunks ADF documents returned as serialized JSON strings', () => {
    const body = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'heading',
          content: [{ type: 'text', text: '03 30 00 — Cast-in-Place Concrete' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Typical Level 3 floor slabs are 225 mm thick.' }],
        },
      ],
    });

    expect(chunkSpecPage({
      pageId: 'page-1',
      pageTitle: 'Spec Book',
      versionNumber: 1,
      body,
    })).toMatchObject([
      {
        sectionNumber: '03 30 00',
        title: 'Cast-in-Place Concrete',
        text: expect.stringContaining('225 mm'),
      },
    ]);
  });

  it('rejects source pages without a valid version', () => {
    expect(() => chunkSpecPage({
      pageId: 'page-1',
      pageTitle: 'Spec Book',
      versionNumber: 0,
      body: '',
    })).toThrow('positive page version');
  });

  it('does not split measurement lines like "1.5 m clearance" as headings', () => {
    const chunks = chunkSpecPage({
      pageId: 'page-2',
      pageTitle: 'MEP Spec',
      versionNumber: 1,
      body: '23 05 00 — HVAC Ducts\n1.5 m clearance is required below all main trunk ducts.',
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0].sectionNumber).toBe('23 05 00');
    expect(chunks[0].text).toContain('1.5 m clearance');
  });

  it('chunks free-form Confluence ADF pages by heading nodes when MasterFormat numbers are absent', () => {
    const body = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'heading', content: [{ type: 'text', text: 'Fireproofing Basis of Design' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Provide 2 hr UL 1479 tested penetration sealants.' }] },
        { type: 'heading', content: [{ type: 'text', text: 'Submittal Requirements' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Submit product data sheets prior to rough-in.' }] },
      ],
    });
    const chunks = chunkSpecPage({ pageId: 'page-free', pageTitle: 'Design Narrative', versionNumber: 1, body });
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toMatchObject({ sectionNumber: 'Section 1', title: 'Fireproofing Basis of Design' });
    expect(chunks[1]).toMatchObject({ sectionNumber: 'Section 2', title: 'Submittal Requirements' });
  });

  it('chunks headingless plain text into ~800-char Section chunks', () => {
    const paraA = 'A'.repeat(500);
    const paraB = 'B'.repeat(500);
    const chunks = chunkSpecPage({
      pageId: 'page-plain',
      pageTitle: 'Plain Spec',
      versionNumber: 1,
      body: `${paraA}\n\n${paraB}`,
    });
    expect(chunks).toHaveLength(2);
    expect(chunks[0].sectionNumber).toBe('Section 1');
    expect(chunks[1].sectionNumber).toBe('Section 2');
  });
});
