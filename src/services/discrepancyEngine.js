import { measurementTokens, parseNumberToken } from './citationVerifier';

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

const TIME_TO_HR = Object.freeze({
  hr: 1,
  hrs: 1,
  hour: 1,
  hours: 1,
});

const FORCE_TO_KN = Object.freeze({
  kn: 1,
  lb: 0.00444822,
  lbs: 0.00444822,
  kg: 0.00980665,
});

const VALUE_UNIT_PATTERN = /(?<![A-Za-z0-9.])(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:[.,]\d+)?)\s?(mm|cm|m|inches|inch|"|″|ft|feet|mpa|kpa|psi|ksi|hr|hrs|hour|hours|kn|lb|lbs|kg)(?![A-Za-z])/gi;

const ATTRIBUTE_RULES = [
  { key: 'slab_thickness', label: 'Slab Thickness', pattern: /\b(slab|thickness|thick|depth)\b/i },
  { key: 'compressive_strength', label: 'Compressive Strength', pattern: /\b(strength|compressive|psi|mpa|fc'?)\b/i },
  { key: 'embedment', label: 'Embedment / Anchor', pattern: /\b(embedment|anchor|bolt|dowel)\b/i },
  { key: 'lap_splice', label: 'Lap / Splice', pattern: /\b(lap|splice|overlap)\b/i },
  { key: 'concrete_cover', label: 'Concrete Cover', pattern: /\b(cover|reinforcement\s+cover)\b/i },
  { key: 'clearance', label: 'Clearance / Opening / Spacing', pattern: /\b(clearance|opening|headroom|spacing|on\s+center|o\.c\.)\b/i },
  { key: 'pipe_duct_size', label: 'Pipe / Duct / Sleeve Size', pattern: /\b(pipe|conduit|duct|sleeve|diameter)\b/i },
  { key: 'fire_rating', label: 'Fire Resistance Rating', pattern: /\b(fire\s?stop|fire-resistance|rated|rating|ul\s?1479|astm\s?e814)\b/i },
  { key: 'load_capacity', label: 'Structural Load / Capacity', pattern: /\b(load|capacity|shear|tension|uplift|kn|lbs?)\b/i },
  { key: 'height_elevation', label: 'Height / Elevation', pattern: /\b(height|elevation|ceiling|soffit|parapet|curb)\b/i },
];

function detectAttribute(sentence, fullText = '') {
  for (const rule of ATTRIBUTE_RULES) {
    if (rule.pattern.test(sentence)) {
      return { key: rule.key, label: rule.label };
    }
  }
  for (const rule of ATTRIBUTE_RULES) {
    if (rule.pattern.test(fullText)) {
      return { key: rule.key, label: rule.label };
    }
  }
  return { key: 'general', label: 'General Measurement' };
}

function parseMeasurements(text, { allowedUnits = null, decimalSeparator = '.' } = {}) {
  const allowedSet = Array.isArray(allowedUnits) && allowedUnits.length > 0
    ? new Set(allowedUnits.map((u) => u.toLowerCase()))
    : null;
  const fullText = String(text ?? '');
  const clauses = fullText.split(/(?<=[.!?])\s+|\r?\n/).filter(Boolean);
  const results = [];

  for (const clause of (clauses.length > 0 ? clauses : [fullText])) {
    for (const { match, role, attribute: local } of measurementTokens(clause, VALUE_UNIT_PATTERN)) {
      const attribute = detectAttribute(local ?? clause, fullText);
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
          role,
          dimension: 'length',
          attributeKey: attribute.key,
          attributeLabel: attribute.label,
          original: `${match[1]} ${match[2]}`,
          normalized: mm,
          converted: unit === 'mm' ? null : `${mm} mm`,
        });
      } else if (PRESSURE_TO_MPA[unit] !== undefined) {
        const mpa = Math.round(numeric * PRESSURE_TO_MPA[unit] * 1000) / 1000;
        results.push({
          role,
          dimension: 'pressure',
          attributeKey: attribute.key,
          attributeLabel: attribute.label,
          original: `${match[1]} ${match[2]}`,
          normalized: mpa,
          converted: unit === 'mpa' ? null : `${mpa} MPa`,
        });
      } else if (TIME_TO_HR[unit] !== undefined) {
        const hr = Math.round(numeric * TIME_TO_HR[unit] * 100) / 100;
        results.push({
          role,
          dimension: 'time',
          attributeKey: attribute.key,
          attributeLabel: attribute.label,
          original: `${match[1]} ${match[2]}`,
          normalized: hr,
          converted: unit === 'hr' ? null : `${hr} hr`,
        });
      } else if (FORCE_TO_KN[unit] !== undefined) {
        const kn = Math.round(numeric * FORCE_TO_KN[unit] * 1000) / 1000;
        results.push({
          role,
          dimension: 'force',
          attributeKey: attribute.key,
          attributeLabel: attribute.label,
          original: `${match[1]} ${match[2]}`,
          normalized: kn,
          converted: unit === 'kn' ? null : `${kn} kN`,
        });
      }
    }
  }
  return results;
}

export function analyzeDiscrepancies(sources = [], { governingSource = null, allowedUnits = null, decimalSeparator = '.' } = {}) {
  if (!Array.isArray(sources) || !sources.length) {
    return { hasDiscrepancy: false, hasEquivalence: false, rows: [], equivalentRows: [], summary: null };
  }

  const groups = new Map();
  const specificAttrsByDimension = { length: new Set(), pressure: new Set(), time: new Set(), force: new Set() };
  const parsedBySource = [];
  for (const source of sources) {
    const measurements = parseMeasurements(source.text, { allowedUnits, decimalSeparator });
    for (const m of measurements) {
      if (m.attributeKey !== 'general') {
        specificAttrsByDimension[m.dimension]?.add(m.attributeKey);
      }
    }
    parsedBySource.push({ source, measurements });
  }

  for (const { source, measurements } of parsedBySource) {
    for (const measurement of measurements) {
      let attrKey = measurement.attributeKey;
      let attrLabel = measurement.attributeLabel;
      if (attrKey === 'general' && specificAttrsByDimension[measurement.dimension]?.size === 1) {
        attrKey = [...specificAttrsByDimension[measurement.dimension]][0];
        attrLabel = ATTRIBUTE_RULES.find((r) => r.key === attrKey)?.label ?? attrLabel;
      }
      const groupKey = `${measurement.dimension}::${attrKey}`;
      const list = groups.get(groupKey) ?? [];
      list.push({
        marker: source.marker,
        source: source.type ?? 'Source',
        reference: source.title ?? source.issueKey ?? source.marker ?? 'Source',
        attribute: attrLabel,
        value: measurement.original,
        convertedValue: measurement.converted,
        normalized: measurement.normalized,
        versionOrDate: source.versionNumber ? `v${source.versionNumber}` : (source.issueKey ?? '—'),
        role: measurement.role,
        issueKey: source.issueKey,
        pageId: source.pageId,
        governing: measurement.role === 'active' && Boolean(governingSource && (source.title === governingSource || source.marker === governingSource)),
      });
      groups.set(groupKey, list);
    }
  }

  const conflictingGroups = [...groups.values()].filter((group) => {
    const distinctSources = new Set(group.map((item) => item.reference));
    const distinctValues = new Set(group.map((item) => item.normalized));
    const multipleCandidates = new Set(group.filter(r => r.governing).map(r => r.normalized)).size > 1;
    return multipleCandidates || (distinctSources.size >= 2 && distinctValues.size >= 2);
  });

  if (conflictingGroups.length === 0) {
    const equivalentGroup = [...groups.values()].find((group) => {
      const distinctSources = new Set(group.map((item) => item.reference));
      const distinctNormalized = new Set(group.map((item) => item.normalized));
      const distinctLabels = new Set(group.map((item) => item.value.toLowerCase().replace(/\s+/g, ' ')));
      return distinctSources.size >= 2 && distinctNormalized.size === 1 && distinctLabels.size >= 2;
    });
    if (equivalentGroup) {
      const dedupedEq = [...new Map(
        equivalentGroup.map((row) => [`${row.marker ?? row.reference}::${row.value}`, row]),
      ).values()];
      return {
        hasDiscrepancy: false,
        hasEquivalence: true,
        rows: [],
        conflicts: [],
        equivalentRows: dedupedEq,
        summary: `Equivalent values across different units (${dedupedEq.map((r) => r.value).join(' = ')}).`,
      };
    }
    return { hasDiscrepancy: false, hasEquivalence: false, rows: [], conflicts: [], equivalentRows: [], summary: null };
  }

  const conflicts = conflictingGroups.map((group) => {
    const deduped = [...new Map(
      group.map((row) => [`${row.marker ?? row.reference}::${row.value}`, row]),
    ).values()];
    const candidates = deduped.filter(row => row.governing);
    const ambiguous = new Set(candidates.map(row => row.normalized)).size > 1;
    if (ambiguous) candidates.forEach(row => { row.governing = false; });
    const gov = deduped.find((row) => row.governing);
    if (gov) {
      for (const row of deduped) {
        if (!row.governing && row.normalized === gov.normalized) row.role = 'corroborating';
      }
    }
    const attributeLabel = deduped[0]?.attribute ?? 'Measurement';
    const summary = gov
      ? `${gov.reference} (${gov.value}) governs ${attributeLabel.toLowerCase()} over conflicting values.`
      : `Conflicting ${attributeLabel.toLowerCase()} values require engineering review.`;
    return {
      attribute: attributeLabel,
      rows: deduped,
      summary,
    };
  });

  const primary = conflicts[0];
  return {
    hasDiscrepancy: true,
    hasEquivalence: false,
    rows: primary.rows,
    conflicts,
    equivalentRows: [],
    summary: primary.summary,
  };
}
