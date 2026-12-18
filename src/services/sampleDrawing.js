import api, { route } from '@forge/api';
import { SCENARIO_IMAGE_PAIRS } from '../assets/scenarios/scenarioMediaData';

export const SAMPLE_DRAWING_FILENAME = 'gridproof-s204-slab-section.svg';

export const SAMPLE_DRAWING_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" role="img" aria-labelledby="title description">
  <title id="title">gridproof S-204 Isometric 3D Slab Section</title>
  <desc id="description">Illustrative Section Schematic (Sample Scenario) showing the 200 mm drawing callout at Level 3 Grid B4. Schematic reference, not a construction drawing.</desc>
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B132B"/>
      <stop offset="100%" stop-color="#1C2541"/>
    </linearGradient>
    <linearGradient id="topFace" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E2E8F0"/>
      <stop offset="100%" stop-color="#CBD5E1"/>
    </linearGradient>
    <linearGradient id="frontFace" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#94A3B8"/>
      <stop offset="100%" stop-color="#64748B"/>
    </linearGradient>
    <linearGradient id="sideFace" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#64748B"/>
      <stop offset="100%" stop-color="#475569"/>
    </linearGradient>
    <pattern id="gridPattern" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#23325B" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="960" height="540" rx="12" fill="url(#bgGrad)"/>
  <rect width="960" height="540" rx="12" fill="url(#gridPattern)" opacity="0.65"/>

  <!-- Header -->
  <rect x="36" y="28" width="888" height="62" rx="8" fill="#131C38" stroke="#38BDF8" stroke-opacity="0.35"/>
  <text x="56" y="56" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="#F8FAFC">GRIDPROOF — S-204 STRUCTURAL SLAB CUTAWAY (3D ISOMETRIC)</text>
  <text x="56" y="77" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#94A3B8">Level 3 Server Room | Grid B4 | Schematic reference, not a construction drawing</text>
  <rect x="760" y="42" width="144" height="32" rx="16" fill="#0284C7"/>
  <text x="832" y="63" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">GRID B4 • LVL 3</text>

  <!-- 3D Drop Shadow -->
  <polygon points="160,395 540,468 810,335 430,265" fill="#020617" opacity="0.48"/>

  <!-- Supporting 3D Column Pier -->
  <polygon points="410,365 495,382 495,475 410,458" fill="#475569" stroke="#1E293B" stroke-width="2"/>
  <polygon points="495,382 560,348 560,440 495,475" fill="#334155" stroke="#1E293B" stroke-width="2"/>

  <!-- 3D Isometric Concrete Slab Block -->
  <!-- Top Surface -->
  <polygon points="150,235 535,140 805,215 420,315" fill="url(#topFace)" stroke="#0F172A" stroke-width="2.5"/>
  <!-- Rebar Mesh Lines on Top Surface -->
  <line x1="230" y1="215" x2="500" y2="295" stroke="#38BDF8" stroke-width="1.5" stroke-dasharray="6,4" opacity="0.7"/>
  <line x1="330" y1="190" x2="600" y2="270" stroke="#38BDF8" stroke-width="1.5" stroke-dasharray="6,4" opacity="0.7"/>
  <line x1="430" y1="165" x2="700" y2="245" stroke="#38BDF8" stroke-width="1.5" stroke-dasharray="6,4" opacity="0.7"/>
  <line x1="255" y1="265" x2="640" y2="170" stroke="#38BDF8" stroke-width="1.5" stroke-dasharray="6,4" opacity="0.7"/>
  <line x1="340" y1="290" x2="725" y2="195" stroke="#38BDF8" stroke-width="1.5" stroke-dasharray="6,4" opacity="0.7"/>

  <!-- Front Cutaway Face (200 mm vs 250 mm visual depth) -->
  <polygon points="150,235 420,315 420,405 150,325" fill="url(#frontFace)" stroke="#0F172A" stroke-width="2.5"/>
  <!-- Embedded Steel Rebar Dots & Bars in Cutaway -->
  <line x1="168" y1="280" x2="402" y2="358" stroke="#F59E0B" stroke-width="3"/>
  <line x1="168" y1="305" x2="402" y2="383" stroke="#F59E0B" stroke-width="3"/>
  <circle cx="205" cy="292" r="4.5" fill="#FBBF24" stroke="#0F172A" stroke-width="1.2"/>
  <circle cx="265" cy="312" r="4.5" fill="#FBBF24" stroke="#0F172A" stroke-width="1.2"/>
  <circle cx="325" cy="332" r="4.5" fill="#FBBF24" stroke="#0F172A" stroke-width="1.2"/>
  <circle cx="385" cy="352" r="4.5" fill="#FBBF24" stroke="#0F172A" stroke-width="1.2"/>

  <!-- Right Cutaway Face -->
  <polygon points="420,315 805,215 805,305 420,405" fill="url(#sideFace)" stroke="#0F172A" stroke-width="2.5"/>
  <line x1="435" y1="360" x2="790" y2="268" stroke="#F59E0B" stroke-width="3"/>

  <!-- Dimension Callout: 200 mm (Drawing S-204) -->
  <line x1="836" y1="215" x2="836" y2="305" stroke="#38BDF8" stroke-width="3"/>
  <line x1="822" y1="215" x2="850" y2="215" stroke="#38BDF8" stroke-width="3"/>
  <line x1="822" y1="305" x2="850" y2="305" stroke="#38BDF8" stroke-width="3"/>
  <rect x="858" y="236" width="84" height="44" rx="6" fill="#0F172A" stroke="#38BDF8" stroke-width="1.5"/>
  <text x="900" y="256" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="#38BDF8">200 mm</text>
  <text x="900" y="272" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#CBD5E1">DWG S-204</text>

  <!-- Footer Callout Bar (No Spoiler) -->
  <rect x="36" y="486" width="888" height="36" rx="6" fill="#0F172A" stroke="#334155"/>
  <circle cx="62" cy="504" r="6" fill="#38BDF8"/>
  <text x="76" y="509" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#E2E8F0">Drawing S-204 Callout: 200 mm Structural Slab</text>
  <text x="904" y="509" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="12" fill="#FBBF24">Verify governing thickness against Specification &amp; Approved Change Orders</text>
</svg>`;

export const SCENARIO_DRAWINGS = {
  firestop: {
    filename: 'gridproof-m201-firestop-shaft.svg',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" role="img" aria-labelledby="title description">
  <title id="title">gridproof M-201 Firestop Shaft Penetration Detail</title>
  <desc id="description">Illustrative schematic showing 2 hr fire-rated shaft wall penetration with copper and PVC pipes, mineral wool backing, and elastomeric sealant per UL 1479.</desc>
  <defs>
    <linearGradient id="bgFire" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B132B"/>
      <stop offset="100%" stop-color="#1E1B4B"/>
    </linearGradient>
  </defs>
  <rect width="960" height="540" fill="url(#bgFire)"/>
  <rect x="36" y="24" width="888" height="62" rx="10" fill="#111827" stroke="#F87171" stroke-opacity="0.45"/>
  <text x="58" y="52" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#F8FAFC">GRIDPROOF — M-201 FIRESTOP SHAFT PENETRATION (2 HR UL 1479)</text>
  <text x="58" y="74" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#FCA5A5">Level 2 Shaft Grid B2 | Mixed Copper &amp; PVC Services | Schematic reference</text>
  <rect x="740" y="38" width="164" height="32" rx="16" fill="#DC2626"/>
  <text x="822" y="59" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">2 HR RATED</text>
  <rect x="420" y="120" width="120" height="330" fill="#334155" stroke="#94A3B8" stroke-width="2.5"/>
  <text x="480" y="150" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#E2E8F0">RATED WALL</text>
  <rect x="410" y="205" width="140" height="52" rx="4" fill="#F59E0B" fill-opacity="0.3" stroke="#FBBF24" stroke-width="2"/>
  <rect x="180" y="218" width="600" height="26" rx="4" fill="#EA580C" stroke="#FED7AA" stroke-width="2"/>
  <text x="270" y="236" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#FFFFFF">COPPER PIPE</text>
  <rect x="410" y="305" width="140" height="58" rx="4" fill="#EF4444" fill-opacity="0.3" stroke="#F87171" stroke-width="2"/>
  <rect x="180" y="318" width="600" height="32" rx="4" fill="#E2E8F0" stroke="#94A3B8" stroke-width="2"/>
  <text x="270" y="339" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#0F172A">PVC PIPE + COLLAR</text>
  <rect x="36" y="486" width="888" height="36" rx="6" fill="#0F172A" stroke="#334155"/>
  <text x="60" y="509" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#F8FAFC">Spec 07 84 00: Mineral wool + elastomeric sealant tested per UL 1479 / ASTM E814</text>
</svg>`,
  },
  hvac: {
    filename: 'gridproof-m302-hvac-damper.svg',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" role="img" aria-labelledby="title description">
  <title id="title">gridproof M-302 HVAC Duct &amp; Damper Access Detail</title>
  <desc id="description">Illustrative schematic showing corridor supply duct clearance and 450 x 450 mm rated fire damper access door per Spec 23 05 00.</desc>
  <defs>
    <linearGradient id="bgHvac" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B132B"/>
      <stop offset="100%" stop-color="#0F2942"/>
    </linearGradient>
  </defs>
  <rect width="960" height="540" fill="url(#bgHvac)"/>
  <rect x="36" y="24" width="888" height="62" rx="10" fill="#111827" stroke="#2DD4BF" stroke-opacity="0.45"/>
  <text x="58" y="52" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#F8FAFC">GRIDPROOF — M-302 HVAC DUCT &amp; DAMPER ACCESS DETAIL</text>
  <text x="58" y="74" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#99F6E4">Level 2 Corridor Ceiling | Spec 23 05 00 | Schematic reference</text>
  <rect x="720" y="38" width="184" height="32" rx="16" fill="#0D9488"/>
  <text x="812" y="59" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">450 x 450 mm</text>
  <rect x="140" y="185" width="680" height="120" rx="8" fill="#475569" stroke="#38BDF8" stroke-width="2.5"/>
  <rect x="420" y="175" width="24" height="140" fill="#F59E0B" stroke="#FDE68A" stroke-width="2"/>
  <text x="432" y="160" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#FBBF24">FIRE DAMPER</text>
  <rect x="520" y="205" width="120" height="80" rx="6" fill="#0F172A" stroke="#2DD4BF" stroke-width="2.5" stroke-dasharray="6 4"/>
  <text x="580" y="242" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#2DD4BF">ACCESS DOOR</text>
  <text x="580" y="262" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#CBD5E1">450 x 450 mm</text>
  <line x1="140" y1="365" x2="820" y2="365" stroke="#94A3B8" stroke-width="3" stroke-dasharray="10 6"/>
  <text x="480" y="392" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#CBD5E1">CORRIDOR CEILING PLANE (PRESERVE ACCESS ZONE)</text>
  <rect x="36" y="486" width="888" height="36" rx="6" fill="#0F172A" stroke="#334155"/>
  <text x="60" y="509" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#F8FAFC">Spec 23 05 00: Maintain unobstructed clearance and 450 x 450 mm rated damper access</text>
</svg>`,
  },
  rebar: {
    filename: 'gridproof-s305-rebar-cover.svg',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" role="img" aria-labelledby="title description">
  <title id="title">gridproof S-305 Slab Edge Cover &amp; Vapor Retarder</title>
  <desc id="description">Illustrative schematic showing 50 mm reinforcement cover at slab edge and 150 mm vapor retarder lap seam per Spec 03 30 00.</desc>
  <defs>
    <linearGradient id="bgRebar" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B132B"/>
      <stop offset="100%" stop-color="#1E293B"/>
    </linearGradient>
  </defs>
  <rect width="960" height="540" fill="url(#bgRebar)"/>
  <rect x="36" y="24" width="888" height="62" rx="10" fill="#111827" stroke="#38BDF8" stroke-opacity="0.45"/>
  <text x="58" y="52" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#F8FAFC">GRIDPROOF — S-305 SLAB EDGE COVER &amp; VAPOR RETARDER</text>
  <text x="58" y="74" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#93C5FD">Grid D4 Slab Edge | 35 MPa Concrete | Schematic reference</text>
  <rect x="740" y="38" width="164" height="32" rx="16" fill="#0284C7"/>
  <text x="822" y="59" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">35 MPa • 150 mm</text>
  <rect x="160" y="170" width="640" height="170" rx="6" fill="#64748B" stroke="#E2E8F0" stroke-width="2.5"/>
  <line x1="210" y1="220" x2="770" y2="220" stroke="#F59E0B" stroke-width="6"/>
  <circle cx="240" cy="220" r="8" fill="#FBBF24" stroke="#0F172A" stroke-width="1.5"/>
  <circle cx="360" cy="220" r="8" fill="#FBBF24" stroke="#0F172A" stroke-width="1.5"/>
  <circle cx="480" cy="220" r="8" fill="#FBBF24" stroke="#0F172A" stroke-width="1.5"/>
  <circle cx="600" cy="220" r="8" fill="#FBBF24" stroke="#0F172A" stroke-width="1.5"/>
  <line x1="160" y1="358" x2="540" y2="358" stroke="#38BDF8" stroke-width="5"/>
  <line x1="420" y1="370" x2="800" y2="370" stroke="#22C55E" stroke-width="5"/>
  <text x="480" y="400" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#4ADE80">150 mm VAPOR RETARDER LAP SEAM (TAPED)</text>
  <rect x="36" y="486" width="888" height="36" rx="6" fill="#0F172A" stroke="#334155"/>
  <text x="60" y="509" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#F8FAFC">Spec 03 30 00: 35 MPa concrete, maintain edge cover, and lap vapor retarder 150 mm</text>
</svg>`,
  },
};

export async function uploadSampleDrawing(
  issueKey,
  { filename = SAMPLE_DRAWING_FILENAME, svg = SAMPLE_DRAWING_SVG } = {},
) {
  const form = new FormData();
  form.append(
    'file',
    new Blob([svg], { type: 'image/svg+xml' }),
    filename,
  );
  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}/attachments`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-Atlassian-Token': 'no-check',
      },
      body: form,
    },
  );
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Attaching the illustrative schematic (${filename}) to ${issueKey} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }
  const attachments = await response.json();
  if (!Array.isArray(attachments) || !attachments.some((attachment) => attachment.filename === filename)) {
    throw new Error(`Attaching the illustrative schematic (${filename}) to ${issueKey} returned an unexpected response.`);
  }
  return attachments.find((attachment) => attachment.filename === filename);
}

export async function uploadScenarioMediaPair(issueKey, scenarioKey) {
  const pair = SCENARIO_IMAGE_PAIRS[scenarioKey];
  if (!Array.isArray(pair) || pair.length === 0) {
    return [];
  }
  const uploaded = [];
  for (const item of pair) {
    const bytes = Buffer.from(item.base64, 'base64');
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: item.mimeType }), item.filename);
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}/attachments`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-Atlassian-Token': 'no-check',
        },
        body: form,
      },
    );
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Attaching scenario media (${item.filename}) to ${issueKey} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
    }
    const attachments = await response.json();
    if (Array.isArray(attachments)) {
      const match = attachments.find((att) => att.filename === item.filename);
      if (match) uploaded.push(match);
    }
  }
  return uploaded;
}
