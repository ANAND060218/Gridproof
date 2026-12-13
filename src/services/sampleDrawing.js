import api, { route } from '@forge/api';

export const SAMPLE_DRAWING_FILENAME = 'holdpoint-s204-slab-section.svg';

export const SAMPLE_DRAWING_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" role="img" aria-labelledby="title description">
  <title id="title">Hold Point S-204 Isometric 3D Slab Section</title>
  <desc id="description">Isometric 3D structural concrete slab cutaway showing 200 mm drawing callout vs 225 mm spec and 250 mm approved change order. Schematic reference, not a construction drawing.</desc>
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
  <text x="56" y="56" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="#F8FAFC">HOLD POINT — S-204 STRUCTURAL SLAB CUTAWAY (3D ISOMETRIC)</text>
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

  <!-- Comparison Legend Bar -->
  <rect x="36" y="486" width="888" height="36" rx="6" fill="#0F172A" stroke="#334155"/>
  <circle cx="62" cy="504" r="6" fill="#38BDF8"/>
  <text x="76" y="509" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#E2E8F0">Drawing S-204: 200 mm</text>
  <circle cx="270" cy="504" r="6" fill="#94A3B8"/>
  <text x="284" y="509" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#E2E8F0">Spec 03 30 00: 225 mm</text>
  <circle cx="485" cy="504" r="6" fill="#22C55E"/>
  <text x="499" y="509" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#4ADE80">Approved CO-04: 250 mm (Governing)</text>
</svg>`;

export async function uploadSampleDrawing(issueKey) {
  const form = new FormData();
  form.append(
    'file',
    new Blob([SAMPLE_DRAWING_SVG], { type: 'image/svg+xml' }),
    SAMPLE_DRAWING_FILENAME,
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
    throw new Error(`Attaching the illustrative S-204 schematic to ${issueKey} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }
  const attachments = await response.json();
  if (!Array.isArray(attachments) || !attachments.some((attachment) => attachment.filename === SAMPLE_DRAWING_FILENAME)) {
    throw new Error(`Attaching the illustrative S-204 schematic to ${issueKey} returned an unexpected response.`);
  }
  return attachments.find((attachment) => attachment.filename === SAMPLE_DRAWING_FILENAME);
}
