import api, { route } from '@forge/api';

export const SAMPLE_DRAWING_FILENAME = 'plumbline-s204-slab-schematic.svg';

export const SAMPLE_DRAWING_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 520" role="img" aria-labelledby="title description">
  <title id="title">Illustrative S-204 Level 3 slab section</title>
  <desc id="description">A schematic slab section with an illustrative 200 millimeter dimension. Not for construction.</desc>
  <rect width="960" height="520" fill="#f7f8f9"/>
  <text x="48" y="52" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#172b4d">PLUMBLINE SAMPLE — ILLUSTRATIVE ONLY</text>
  <text x="48" y="82" font-family="Arial, sans-serif" font-size="15" fill="#44546f">S-204 | Level 3 slab section (schematic, not a construction drawing)</text>
  <line x1="140" y1="210" x2="820" y2="210" stroke="#172b4d" stroke-width="5"/>
  <rect x="140" y="210" width="680" height="150" fill="#dfe1e6" stroke="#172b4d" stroke-width="4"/>
  <line x1="140" y1="390" x2="820" y2="390" stroke="#6b778c" stroke-width="2"/>
  <line x1="140" y1="378" x2="140" y2="402" stroke="#6b778c" stroke-width="2"/>
  <line x1="820" y1="378" x2="820" y2="402" stroke="#6b778c" stroke-width="2"/>
  <line x1="864" y1="210" x2="864" y2="360" stroke="#0052cc" stroke-width="3"/>
  <line x1="852" y1="210" x2="876" y2="210" stroke="#0052cc" stroke-width="3"/>
  <line x1="852" y1="360" x2="876" y2="360" stroke="#0052cc" stroke-width="3"/>
  <text x="882" y="292" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="#0052cc">200 mm</text>
  <text x="150" y="445" font-family="Arial, sans-serif" font-size="16" fill="#44546f">Level 3 structural slab</text>
  <rect x="48" y="466" width="864" height="34" rx="4" fill="#fffae6"/>
  <text x="64" y="489" font-family="Arial, sans-serif" font-size="15" font-weight="700" fill="#7f5f01">For demo context only — verify all dimensions against approved project documents.</text>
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
