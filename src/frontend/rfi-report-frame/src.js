import { invoke } from '@forge/bridge';
import { buildStyledPdfString } from './rfiReportBuilder';

const button = document.getElementById('download-pdf-btn');
const status = document.getElementById('status');

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Generating styled PDF...';
  try {
    const data = await invoke('getRfiPanelData');
    const pdfString = buildStyledPdfString(data);
    const blob = new Blob([pdfString], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const filename = `gridproof-${data?.issueKey ?? 'rfi'}-audit-report.pdf`;
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = `Downloaded ${filename}`;
  } catch (err) {
    status.textContent = `PDF export failed: ${err?.message ?? 'Unknown error'}`;
  } finally {
    button.disabled = false;
  }
});
