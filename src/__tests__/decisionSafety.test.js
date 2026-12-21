import { verifyReply } from '../services/citationVerifier';
import { analyzeDiscrepancies } from '../services/discrepancyEngine';
import { nextSampleStep, selectSampleTransition } from '../services/sampleTransition';
import { compareRuling } from '../services/rulingImpact';
import { analyzeRfiQuestion } from '../services/rfiAnalysisEngine';

const change = {
  marker: 'BLD-82', sourceType: 'jira', issueKey: 'BLD-82', title: 'Revision 6',
  text: 'At Level 7 Grid D8, replace the 45 mm cover with 60 mm cover.',
};
const analysis = {
  verifiedCitations: [change],
  discrepancy: analyzeDiscrepancies([change, { title: 'Detail', text: 'Cover 45 mm' }], { governingSource: change.marker }),
};

test.each([
  ['Use 60 mm cover at Grid D8', true],
  ['Use 60 mm instead of 45 mm', true],
  ['Replace 45 mm with 60 mm', true],
  ['Use 45 mm instead of 60 mm', false],
  ['Use 45 mm', false],
  ['Use 6 mm', false],
  ['Do not use 60 mm', false],
  ['Use 60 mm cover at Grid D9', false],
  ['Use 60 mm cover at Level 8', false],
  ['Use 60 mm slab thickness', false],
  ['Use 60 mm [FAKE-1]', false],
  ['Use 45 mm or 60 mm', false],
])('non-seeded cover check %s', (claim, expected) => {
  expect(verifyReply(claim + ' [BLD-82].', analysis).verified).toBe(expected);
});

test('absent evidence and raster drawings require manual review', () => {
  expect(verifyReply('Proceed', {}).state).toBe('insufficient_evidence');
  expect(verifyReply('Use 60 mm [BLD-82]', { ...analysis, pdfParseSummary: { scannedFiles: ['A.pdf'] } }).state).toBe('insufficient_evidence');
});

test('two possible replacements require review', () => {
  const result = analyzeDiscrepancies([{ title: 'A', text: 'Cover 45 mm or 60 mm' },
    { title: 'B', text: 'Cover 40 mm' }], { governingSource: 'A' });
  expect(result.rows.filter(r => r.governing)).toHaveLength(0);
});

test('a cancelled transition in the Done category never approves a sample', () => {
  const cancelled = { to: { name: 'Cancelled', statusCategory: { key: 'done' } } };
  const done = { to: { name: 'Done' } };
  expect(selectSampleTransition([cancelled, done])).toBe(done);
  expect(selectSampleTransition([cancelled])).toBeNull();
});

test('a bare digit cannot resolve an explicitly missing grid', () => {
  const summary = 'Level 3 slab. Grid/zone intentionally omitted.';
  expect(analyzeRfiQuestion({ summary, description: '4' }).status).toBe('awaiting_clarification');
  expect(analyzeRfiQuestion({ summary, description: 'Grid B4' }).status).toBe('evidence_pending');
});

test('compares only the exact prior version and section', () => {
  const ruling = { issueKey: 'A-5', sourceVersion: 2 };
  const prior = { issueKey: 'A-5', versionNumber: 2, sectionNumber: '07 84 00', text: '2 hr assembly' };
  expect(compareRuling(ruling, [prior], [{ ...prior, text: '3 hr assembly' }]).reason).toContain('2 hr → 3 hr');
  expect(compareRuling(ruling, [prior], [prior]).reason).toContain('unchanged');
  expect(compareRuling(ruling, [], [prior]).reason).toContain('unavailable');
});

test('matches values to separate attributes in one clause', () => {
  const source = { ...change, text: 'Use 250 mm slab thickness and 45 mm cover.' };
  const check = text => verifyReply(text + ' [BLD-82].', { verifiedCitations: [source] });
  expect(check('Use 45 mm cover').verified).toBe(true);
  expect(check('Use 250 mm cover').verified).toBe(false);
  expect(check('Use 45 mm slab thickness').verified).toBe(false);
});

test('both slab questions are structural even with electrical coordination terms', () => {
  for (const summary of ['Drawing S-204 slab thickness discrepancy', 'Slab edge reinforcement']) {
    expect(analyzeRfiQuestion({ summary, description: 'Coordinate conduit at Grid C2' }).discipline).toBe('structural');
  }
});

test('only configured final states complete a multi-step sample workflow', () => {
  const start = { id: '1', to: { name: 'In Progress' } };
  const finish = { id: '2', to: { name: 'Done' } };
  expect(nextSampleStep([start], null, new Set())).toEqual({ id: '1', complete: false });
  expect(nextSampleStep([start], null, new Set(['1']))).toBeNull();
  expect(nextSampleStep([start, finish], null, new Set())).toEqual({ id: '2', complete: true });
});

test('legacy site unit filters cannot let an outdated fire rating pass', () => {
  const text = 'Seal penetrations through fire-resistance-rated assemblies with a 3 hr tested system per UL 1479 and ASTM E814 suitable for mixed copper and PVC services.';
  const record = { verifiedCitations: [{ marker: 'SPEC-07-84-00', pageId: '123', versionNumber: 3, text }] };
  const check = candidate => verifyReply(candidate + ' [SPEC-07-84-00].', record, [], { units: ['mm', 'cm'] });
  expect(check(text.slice(0, -1))).toMatchObject({ verified: true, measurements: ['3 hr'] });
  expect(check(text.slice(0, -1).replace('3 hr', '2 hr'))).toMatchObject({ verified: false, measurements: ['2 hr'] });
});
