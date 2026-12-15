import { parseNumberToken } from './citationVerifier';

const LENGTH_TO_MM = Object.freeze({
  mm: 1,
  cm: 10,
  m: 1000,
  '"': 25.4,
  '″': 25.4,
  inch: 25.4,
  inches: 25.4,
  ft: 304.8,
  feet: 304.8,
});

const PRESSURE_TO_MPA = Object.freeze({
  mpa: 1,
  kpa: 0.001,
  psi: 0.00689476,
  ksi: 6.89476,
});

const VALUE_UNIT_PATTERN = /(?<![A-Za-z0-9.])(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:[.,]\d+)?)\s?(mm|cm|m|inches|inch|"|″|ft|feet|mpa|kpa|psi|ksi)(?![A-Za-z])/gi;

function parseMeasurements(text, { allowedUnits = null, decimalSeparator = '.' } = {}) {
  const allowedSet = Array.isArray(allowedUnits) && allowedUnits.length > 0
    ? new Set(allowedUnits.map((u) => u.toLowerCase()))
    : null;
  const results = [];
  for (const match of String(text ?? '').matchAll(VALUE_UNIT_PATTERN)) {
    const numeric = parseNumberToken(match[1], decimalSeparator);
    const unit = match[2].toLowerCase();
    if (!Number.isFinite(numeric)) {
      continue;
    }
    if (allowedSet && !allowedSet.has(unit)) {
      continue;
    }
    if (LENGTH_TO_MM[unit] !== undefined) {
      const mm = Math.round(numeric * LENGTH_TO_MM[unit] * 100) / 100;
      results.push({
        dimension: 'length',
        original: `${match[1]} ${match[2]}`,
        normalized: mm,
        converted: unit === 'mm' ? null : `${mm} mm`,
      });
    } else if (PRESSURE_TO_MPA[unit] !== undefined) {
      const mpa = Math.round(numeric * PRESSURE_TO_MPA[unit] * 1000) / 1000;
      results.push({
        dimension: 'pressure',
        original: `${match[1]} ${match[2]}`,
        normalized: mpa,
        converted: unit === 'mpa' ? null : `${mpa} MPa`,
      });
    }
  }
  return results;
}

export function analyzeDiscrepancies(sources = [], { governingSource = null, allowedUnits = null, decimalSeparator = '.' } = {}) {
  if (!Array.isArray(sources) || sources.length < 2) {
    return { hasDiscrepancy: false, rows: [], summary: null };
  }

  const byDimension = { length: [], pressure: [] };
  for (const source of sources) {
    const measurements = parseMeasurements(source.text, { allowedUnits, decimalSeparator });
    for (const measurement of measurements) {
      byDimension[measurement.dimension].push({
        source: source.type ?? 'Source',
        reference: source.title ?? source.issueKey ?? source.marker ?? 'Source',
        value: measurement.original,
        convertedValue: measurement.converted,
        normalized: measurement.normalized,
        versionOrDate: source.versionNumber ? `v${source.versionNumber}` : (source.issueKey ?? '—'),
        governing: Boolean(governingSource && (source.title === governingSource || source.marker === governingSource)),
      });
    }
  }

  const candidateGroup = [byDimension.length, byDimension.pressure]
    .find((group) => {
      const distinctValues = new Set(group.map((item) => item.normalized));
      return distinctValues.size >= 2;
    });

  if (!candidateGroup) {
    const equivalentGroup = [byDimension.length, byDimension.pressure].find((group) => {
      const distinctNormalized = new Set(group.map((item) => item.normalized));
      const distinctLabels = new Set(group.map((item) => item.value.toLowerCase().replace(/\s+/g, ' ')));
      return distinctNormalized.size === 1 && distinctLabels.size >= 2;
    });
    if (equivalentGroup) {
      const dedupedEq = [...new Map(
        equivalentGroup.map((row) => [`${row.reference}::${row.value}`, row]),
      ).values()];
      return {
        hasDiscrepancy: false,
        hasEquivalence: true,
        rows: [],
        equivalentRows: dedupedEq,
        summary: `Equivalent values across different units (${dedupedEq.map((r) => r.value).join(' = ')}).`,
      };
    }
    return { hasDiscrepancy: false, hasEquivalence: false, rows: [], equivalentRows: [], summary: null };
  }

  const deduped = [...new Map(
    candidateGroup.map((item) => [`${item.reference}:${item.normalized}`, item]),
  ).values()];

  const winner = deduped.find((row) => row.governing);
  const summary = winner
    ? `${winner.reference} (${winner.value}) governs over conflicting values.`
    : 'Conflicting values detected across sources; review governing authority.';

  return {
    hasDiscrepancy: true,
    rows: deduped,
    summary,
  };
}
