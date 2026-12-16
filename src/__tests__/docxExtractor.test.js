import { deflateRawSync } from 'zlib';
import { extractDocxText } from '../services/docxExtractor';

function buildMinimalDocx(xmlContent) {
  const filename = Buffer.from('word/document.xml', 'utf8');
  const compressed = deflateRawSync(Buffer.from(xmlContent, 'utf8'));
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(8, 8);
  header.writeUInt32LE(compressed.length, 18);
  header.writeUInt32LE(Buffer.byteLength(xmlContent, 'utf8'), 22);
  header.writeUInt16LE(filename.length, 26);
  header.writeUInt16LE(0, 28);
  return Buffer.concat([header, filename, compressed]);
}

describe('docxExtractor', () => {
  test('extracts paragraphs from word/document.xml inside a compressed DOCX archive', () => {
    const xml = '<w:document><w:body><w:p><w:r><w:t>03 30 00 Cast-in-Place Concrete</w:t></w:r></w:p><w:p><w:r><w:t>Slab thickness is 225 mm &amp; 35 MPa.</w:t></w:r></w:p></w:body></w:document>';
    const buf = buildMinimalDocx(xml);
    const res = extractDocxText(buf);
    expect(res.hasText).toBe(true);
    expect(res.text).toContain('03 30 00 Cast-in-Place Concrete');
    expect(res.text).toContain('Slab thickness is 225 mm & 35 MPa.');
  });

  test('returns error cleanly for non-DOCX buffer', () => {
    const res = extractDocxText(Buffer.from('plain text'));
    expect(res.hasText).toBe(false);
    expect(res.error).toContain('Not a valid DOCX');
  });
});
