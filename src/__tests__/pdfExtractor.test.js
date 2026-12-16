import { deflateSync } from 'zlib';
import { extractPdfText } from '../services/pdfExtractor';

describe('pdfExtractor', () => {
  test('extracts text and measurements from uncompressed vector PDF stream', () => {
    const stream = 'BT /F1 12 Tf 72 720 Td (Drawing S-204 slab 200 mm at Grid B4) Tj ET';
    const pdf = Buffer.from(
      `%PDF-1.4\n1 0 obj << /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj`,
      'latin1',
    );
    const result = extractPdfText(pdf);
    expect(result.hasText).toBe(true);
    expect(result.isScannedLikely).toBe(false);
    expect(result.text).toContain('Drawing S-204 slab 200 mm at Grid B4');
  });

  test('extracts text from FlateDecode compressed PDF stream', () => {
    const inner = 'BT /F1 12 Tf [(Spec 03 30 00 ) -10 (slab 225 mm)] TJ ET';
    const compressed = deflateSync(Buffer.from(inner, 'latin1'));
    const header = Buffer.from(`%PDF-1.4\n1 0 obj << /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`, 'latin1');
    const footer = Buffer.from('\nendstream\nendobj', 'latin1');
    const pdf = Buffer.concat([header, compressed, footer]);

    const result = extractPdfText(pdf);
    expect(result.hasText).toBe(true);
    expect(result.text).toContain('Spec 03 30 00 slab 225 mm');
  });

  test('flags image-only/scanned PDF as having no extractable text', () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Filter /DCTDecode /Length 4 >>\nstream\nabcd\nendstream\nendobj', 'latin1');
    const result = extractPdfText(pdf);
    expect(result.hasText).toBe(false);
    expect(result.isScannedLikely).toBe(true);
  });

  test('returns empty result for non-PDF buffers', () => {
    const result = extractPdfText(Buffer.from('not a pdf'));
    expect(result).toEqual({
      text: '',
      hasText: false,
      isScannedLikely: false,
      unsupportedReason: 'Not a valid PDF header.',
    });
  });
});
