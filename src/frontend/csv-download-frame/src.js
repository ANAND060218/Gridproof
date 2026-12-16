import { invoke } from '@forge/bridge';

const button = document.getElementById('download-btn');
const status = document.getElementById('status');

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Preparing CSV...';
  try {
    const result = await invoke('exportAuditCsv');
    const csv = result?.csv ?? '';
    const count = result?.count ?? 0;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `gridproof-rfi-audit-${dateStamp}.csv`;
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = `Downloaded ${filename} (${count} row${count === 1 ? '' : 's'})`;
  } catch (err) {
    status.textContent = `Download failed: ${err?.message ?? 'Unknown error'}`;
  } finally {
    button.disabled = false;
  }
});
