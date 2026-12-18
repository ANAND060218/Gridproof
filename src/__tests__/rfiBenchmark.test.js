import { deflateSync } from 'zlib';
import fs from 'fs';
import path from 'path';
import { verifyDraftCitations } from '../services/citationVerifier';
import { resolvePrecedence } from '../services/precedenceEngine';
import { analyzeDiscrepancies } from '../services/discrepancyEngine';
import { analyzeRfiQuestion, getUnverifiedDrawings } from '../services/rfiAnalysisEngine';
import { extractPdfText } from '../services/pdfExtractor';
import { chunkSpecPage } from '../services/specChunker';
import { redactInaccessibleConfluenceData } from '../services/confluenceAccess';

// Deterministic verification test suite covering 27 labelled positive and negative ground-truth cases.
const CITATION_DATASET = [
  { id: 'CV-01', labelShouldPass: true, draft: 'Use 225 mm slab thickness [SPEC-03].' },
  { id: 'CV-02', labelShouldPass: false, draft: 'Use 25 mm slab thickness [SPEC-03].' },
  { id: 'CV-03', labelShouldPass: false, draft: 'Use 5 MPa concrete [SPEC-03].' },
  { id: 'CV-04', labelShouldPass: true, draft: 'Level 3 in the server room uses 225 mm slab [SPEC-03].' },
  { id: 'CV-05', labelShouldPass: true, draft: 'Use 1,200 mm embedment [CO-04].' },
  { id: 'CV-06', labelShouldPass: false, draft: 'Use 1.2 mm embedment [CO-04].' },
  { id: 'CV-07', labelShouldPass: false, draft: 'Use 250 mm slab at Grid B4.' },
  { id: 'CV-08', labelShouldPass: true, draft: 'Use 35 MPa concrete [SPEC-03]. Use 250 mm at Grid B4 [CO-04].' },
  { id: 'CV-09', labelShouldPass: false, draft: 'Use 225 cm slab thickness [SPEC-03].' },
  { id: 'CV-10', labelShouldPass: true, draft: 'Section 03 30 00 requires 35 MPa concrete [SPEC-03].' },
  { id: 'CV-11', labelShouldPass: false, draft: 'Section 07 84 00 requires 225 mm slab [SPEC-03].' },
  { id: 'CV-12', labelShouldPass: false, draft: 'Use 250 mm slab [UNKNOWN-99].' },
];

describe('gridproof deterministic verification test suite', () => {
  const outcomes = [];

  function evaluate(suite, caseId, expected, actual) {
    outcomes.push({ suite, caseId, expected, actual, match: expected === actual });
    expect(actual).toBe(expected);
  }

  afterAll(() => {
    const cvCases = outcomes.filter((o) => o.suite === 'CitationVerifier');
    let tp = 0;
    let fp = 0;
    let tn = 0;
    let fn = 0;
    for (const c of cvCases) {
      if (c.expected && c.actual) tp += 1;
      else if (!c.expected && c.actual) fp += 1;
      else if (!c.expected && !c.actual) tn += 1;
      else if (c.expected && !c.actual) fn += 1;
    }
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const total = outcomes.length;
    const correct = outcomes.filter((o) => o.match).length;

    const bySuite = {};
    for (const o of outcomes) {
      bySuite[o.suite] = bySuite[o.suite] ?? { correct: 0, total: 0 };
      bySuite[o.suite].total += 1;
      if (o.match) bySuite[o.suite].correct += 1;
    }

    const md = [
      '# gridproof Deterministic Verification Test Suite',
      '',
      `Measured dynamically from **${total} labelled positive/negative ground-truth cases** in \`src/__tests__/rfiBenchmark.test.js\`.`,
      '',
      `- **Overall Accuracy:** ${correct} / ${total} (${((correct / total) * 100).toFixed(1)}%)`,
      `- **Citation Verifier Confusion Matrix (${cvCases.length} cases):** TP=${tp}, TN=${tn}, FP=${fp}, FN=${fn}`,
      `- **Citation Verifier Precision:** ${(precision * 100).toFixed(1)}% | **Recall:** ${(recall * 100).toFixed(1)}%`,
      '',
      '| Evaluation Suite | Correct | Total | Accuracy |',
      '|---|---:|---:|---:|',
      ...Object.entries(bySuite).map(([s, st]) => (
        `| ${s} | ${st.correct} | ${st.total} | ${((st.correct / st.total) * 100).toFixed(1)}% |`
      )),
      '',
    ];
    if (process.env.UPDATE_BENCHMARK_DOC === '1') {
      fs.writeFileSync(path.resolve(__dirname, '../../docs/BENCHMARK.md'), md.join('\n'), 'utf8');
    }
  });

  test('CitationVerifier confusion matrix over labelled valid and invalid claims', () => {
    const sources = [
      {
        marker: 'SPEC-03',
        pageId: 'page-1',
        pageTitle: 'Spec Book',
        versionNumber: 2,
        text: 'Section 03 30 00 specifies Typical Level 3 floor slabs are 225 mm thick with 35 MPa concrete in the server room.',
      },
      {
        marker: 'CO-04',
        sourceType: 'jira',
        issueKey: 'CLSD-16',
        title: 'CO-04',
        text: 'For Grid B4 only, use 250 mm slab thickness and 1,200 mm embedment.',
      },
    ];

    for (const item of CITATION_DATASET) {
      const res = verifyDraftCitations(item.draft, sources);
      evaluate('CitationVerifier', item.id, item.labelShouldPass, res.verified);
    }
  });

  test('Precedence & Attribute-Aware Discrepancy labelled cases', () => {
    const co = { marker: 'CO-04', type: 'Approved Change Order', title: 'CO-04' };
    const add = { marker: 'ADD-1', type: 'Addendum', title: 'Addendum 1' };
    const spec = { marker: 'SPEC-1', type: 'Specification Section', title: 'Spec 03 30 00' };
    const dwg = { marker: 'DWG-1', type: 'Drawing Note', title: 'Drawing S-204' };

    evaluate('Precedence', 'P-01 CO beats all', 'CO-04', resolvePrecedence([dwg, spec, add, co]).winner.marker);
    evaluate('Precedence', 'P-02 Addendum beats Spec', 'ADD-1', resolvePrecedence([dwg, spec, add]).winner.marker);
    evaluate('Precedence', 'P-03 Spec beats Drawing', 'SPEC-1', resolvePrecedence([dwg, spec]).winner.marker);
    evaluate('Precedence', 'P-04 Spec tie flagged', true, resolvePrecedence([spec, { ...spec, marker: 'SPEC-2' }]).tied);

    evaluate(
      'Discrepancy',
      'D-01 Same attribute conflict (200 mm vs 225 mm slab)',
      true,
      analyzeDiscrepancies([
        { type: 'Drawing Note', title: 'S-204', text: 'Concrete slab thickness is 200 mm.' },
        { type: 'Specification Section', title: '03 30 00', versionNumber: 2, text: 'Concrete slab thickness is 225 mm.' },
      ]).hasDiscrepancy,
    );
    evaluate(
      'Discrepancy',
      'D-02 Unrelated attributes (225 mm slab vs 150 mm lap)',
      false,
      analyzeDiscrepancies([
        { type: 'Drawing Note', title: 'S-204', text: 'Rebar lap splice length is 150 mm.' },
        { type: 'Specification Section', title: '03 30 00', versionNumber: 2, text: 'Concrete slab thickness is 225 mm.' },
      ]).hasDiscrepancy,
    );
    evaluate(
      'Discrepancy',
      'D-03 Unit equivalence (25.4 mm == 1 inch)',
      true,
      analyzeDiscrepancies([
        { type: 'Drawing Note', title: 'S-204', text: 'Embedment depth 1 inch.' },
        { type: 'Specification Section', title: '03 30 00', versionNumber: 2, text: 'Embedment depth 25.4 mm.' },
      ]).hasEquivalence,
    );
    evaluate(
      'Discrepancy',
      'D-04 Unit equivalence does not trigger conflict',
      false,
      analyzeDiscrepancies([
        { type: 'Drawing Note', title: 'S-204', text: 'Embedment depth 1 inch.' },
        { type: 'Specification Section', title: '03 30 00', versionNumber: 2, text: 'Embedment depth 25.4 mm.' },
      ]).hasDiscrepancy,
    );
  });

  test('Gate, Chunker, PDF & Permission Redaction labelled cases', async () => {
    evaluate(
      'GateAndChunker',
      'G-01 Flags missing location',
      true,
      analyzeRfiQuestion({ summary: '[RFI-7]', description: 'Drawing S-204 shows 200 mm slab.' }).missingInformation.includes('Exact grid/zone or room location'),
    );
    evaluate(
      'GateAndChunker',
      'G-02 Rejects UL-1479 as drawing sheet',
      0,
      getUnverifiedDrawings('Use UL-1479 firestop system from CLSD-17.').length,
    );
    evaluate(
      'GateAndChunker',
      'G-03 Chunker ignores "1.5 m clearance" false heading',
      1,
      chunkSpecPage({
        pageId: 'p1',
        pageTitle: 'HVAC',
        versionNumber: 1,
        body: '23 05 00 — HVAC Ducts\n1.5 m clearance required.',
      }).length,
    );

    const stream = 'BT /F1 12 Tf (Drawing S-204 Grid B4 200 mm slab) Tj ET';
    const pdf1 = Buffer.from(`%PDF-1.4\n1 0 obj << /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj`, 'latin1');
    evaluate('PDFAndSecurity', 'PS-01 Vector PDF parsed', true, extractPdfText(pdf1).hasText);

    const scanned = Buffer.from('%PDF-1.4\n1 0 obj << /Filter /DCTDecode /Length 4 >>\nstream\nabcd\nendstream\nendobj', 'latin1');
    evaluate('PDFAndSecurity', 'PS-02 Scanned PDF flagged unparsed', true, extractPdfText(scanned).isScannedLikely && !extractPdfText(scanned).hasText);

    const encrypted = Buffer.from('%PDF-1.4\n/Encrypt 2 0 R', 'latin1');
    evaluate('PDFAndSecurity', 'PS-03 Encrypted PDF distinguished from scanned', false, extractPdfText(encrypted).isScannedLikely);

    const redacted = await redactInaccessibleConfluenceData({
      analysis: {
        specPageId: 'secret-page',
        draft: 'Secret 225 mm [SPEC-1].',
        verifiedCitations: [{ marker: 'SPEC-1', pageId: 'secret-page', text: 'Secret 225 mm' }],
      },
      citations: [{ pageId: 'secret-page', text: 'Secret 225 mm' }],
      checkPageAccess: async () => false,
    });
    evaluate('PDFAndSecurity', 'PS-04 Redacts restricted page excerpt', true, redacted.analysis.draft.includes('Restricted source'));
  });
});
