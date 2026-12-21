import { extractMeasurementFacts } from './citationVerifier';

function values(text) {
  return extractMeasurementFacts(text).map(f => f.value + ' ' + f.unit).sort().join(', ');
}

export function compareRuling(ruling, citations, sections) {
  const base = { issueKey: ruling.issueKey, version: ruling.sourceVersion };
  const snapshots = citations.filter(c => c.issueKey === ruling.issueKey
    && Number(c.versionNumber) === Number(ruling.sourceVersion) && c.text && c.sectionNumber);
  if (!snapshots.length) {
    return { ...base, reason: /\b(?:CO-\d+|change order)\b/i.test(ruling.governingSource)
      ? 'Check change order scope against the new version' : 'Prior section unavailable. Review manually' };
  }
  const differences = [];
  for (const prior of snapshots) {
    const matches = sections.filter(s => s.sectionNumber === prior.sectionNumber);
    if (matches.length !== 1) return { ...base, reason: 'Section missing or ambiguous. Review manually' };
    const current = matches[0];
    if (prior.text.trim() === current.text.trim()) continue;
    const before = values(prior.text);
    const after = values(current.text);
    differences.push(prior.sectionNumber + (before !== after
      ? ' · ' + (before || 'none') + ' → ' + (after || 'none') : ' · wording changed'));
  }
  return { ...base, reason: differences.length ? 'Engineering review · ' + differences.join(' / ') : 'Cited section text unchanged' };
}
