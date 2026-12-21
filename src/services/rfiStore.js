import { createHash, randomUUID } from 'crypto';
import { sql } from '@forge/sql';
import { runMigration } from '../sql/migration';

function timestamp(value = new Date()) {
  return value.toISOString().slice(0, 19).replace('T', ' ');
}

function stableId(value) {
  const hash = createHash('sha256').update(value).digest('hex').slice(0, 32);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20)}`;
}

let schemaReady = false;

export async function ensureRfiSchema() {
  if (schemaReady) {
    return;
  }
  await runMigration();
  schemaReady = true;
}

export async function saveRfiAnalysis({ issueKey, status, analysis }) {
  await sql.prepare(
    'INSERT INTO rfi_records (issue_key, status, analysis_json, updated_at) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE status = VALUES(status), analysis_json = VALUES(analysis_json), updated_at = VALUES(updated_at)',
  ).bindParams(issueKey, status, JSON.stringify(analysis), timestamp()).execute();
}

export async function claimRfiApproval({ issueKey, analysis }) {
  const result = await sql.prepare(
    'UPDATE rfi_records SET status = ?, analysis_json = ?, updated_at = ? WHERE issue_key = ? AND status = ?',
  ).bindParams('publishing', JSON.stringify(analysis), timestamp(), issueKey, 'awaiting_review').execute();
  const affected = result?.rows?.affectedRows ?? result?.affectedRows ?? 0;
  return affected === 1;
}

export async function claimRfiResume({ issueKey, expectedUpdatedAt, analysis }) {
  const result = await sql.prepare(
    'UPDATE rfi_records SET analysis_json = ?, updated_at = ? WHERE issue_key = ? AND status = ? AND updated_at = ?',
  ).bindParams(JSON.stringify(analysis), timestamp(), issueKey, 'publishing', expectedUpdatedAt).execute();
  const affected = result?.rows?.affectedRows ?? result?.affectedRows ?? 0;
  return affected === 1;
}

export async function saveVerifiedCitation({ issueKey, citation, verified }) {
  await sql.prepare(
    'INSERT INTO citations (id, issue_key, page_id, page_title, page_version, section_number, source_text, verified) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bindParams(
    randomUUID(),
    issueKey,
    citation.pageId,
    citation.pageTitle,
    citation.versionNumber,
    citation.sectionNumber,
    citation.text,
    verified ? 1 : 0,
  ).execute();
}

export async function deleteRfiCitations(issueKey) {
  await sql.prepare('DELETE FROM citations WHERE issue_key = ?').bindParams(issueKey).execute();
}

export async function saveClockEvent({ issueKey, type, at = new Date(), details = {} }) {
  await sql.prepare(
    'INSERT INTO clock_events (id, issue_key, event_type, event_at, details_json) VALUES (?, ?, ?, ?, ?)',
  ).bindParams(randomUUID(), issueKey, type, timestamp(at), JSON.stringify(details)).execute();
}

export async function saveApprovedClarification({ issueKey, question, answer, approvedBy, approvedAt = new Date() }) {
  await sql.prepare(
    'INSERT INTO approved_clarifications (id, issue_key, question, answer, approved_by, approved_at) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE answer = VALUES(answer), approved_by = VALUES(approved_by), approved_at = VALUES(approved_at)',
  ).bindParams(stableId(`${issueKey}:${question}`), issueKey, question, answer, approvedBy, timestamp(approvedAt)).execute();
}

export async function listApprovedClarifications(limit = 25) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 25) {
    throw new Error('Approved clarifications limit must be an integer between 1 and 25.');
  }
  const result = await sql.prepare(
    `SELECT id, issue_key, question, answer, approved_by, approved_at FROM approved_clarifications ORDER BY approved_at DESC LIMIT ${limit}`,
  ).execute();
  return result.rows.map((row) => ({
    id: row.id,
    issueKey: row.issue_key,
    question: row.question,
    answer: row.answer,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
  }));
}

// Keep internal settings key stable so existing site configurations are not orphaned.
export async function getAppSettings(key = 'plumbline_config') {
  const result = await sql.prepare(
    'SELECT setting_value FROM app_settings WHERE setting_key = ?',
  ).bindParams(key).execute();
  const row = result.rows[0];
  return row ? JSON.parse(row.setting_value) : {};
}

export async function saveAppSettings(settings, key = 'plumbline_config') {
  await sql.prepare(
    'INSERT INTO app_settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = VALUES(updated_at)',
  ).bindParams(key, JSON.stringify(settings ?? {}), timestamp()).execute();
  return settings ?? {};
}

export async function recordSeedResource({ resourceType, externalId, projectKey = null }) {
  const id = randomUUID();
  await sql.prepare(
    'INSERT INTO seeded_resources (id, resource_type, external_id, project_key, created_at) VALUES (?, ?, ?, ?, ?)',
  ).bindParams(id, resourceType, externalId, projectKey, timestamp()).execute();
  return id;
}

export async function listSeedResources() {
  const result = await sql.prepare(
    'SELECT id, resource_type, external_id, project_key FROM seeded_resources ORDER BY created_at DESC',
  ).execute();
  return result.rows;
}

export async function removeSeedResource(id) {
  await sql.prepare('DELETE FROM seeded_resources WHERE id = ?').bindParams(id).execute();
}

export async function deleteRfiData(issueKey) {
  await sql.prepare('DELETE FROM citations WHERE issue_key = ?').bindParams(issueKey).execute();
  await sql.prepare('DELETE FROM clock_events WHERE issue_key = ?').bindParams(issueKey).execute();
  await sql.prepare('DELETE FROM approved_clarifications WHERE issue_key = ?').bindParams(issueKey).execute();
  await sql.prepare('DELETE FROM approved_rulings WHERE issue_key = ?').bindParams(issueKey).execute();
  await sql.prepare('DELETE FROM rfi_records WHERE issue_key = ?').bindParams(issueKey).execute();
}

export async function getRfiRecord(issueKey) {
  const result = await sql.prepare(
    'SELECT issue_key, status, analysis_json, updated_at FROM rfi_records WHERE issue_key = ?',
  ).bindParams(issueKey).execute();
  const record = result.rows[0];
  return record ? { ...record, analysis: JSON.parse(record.analysis_json) } : null;
}

export async function listClockEvents(issueKey) {
  const result = await sql.prepare(
    'SELECT id, event_type, event_at, details_json FROM clock_events WHERE issue_key = ? ORDER BY event_at ASC',
  ).bindParams(issueKey).execute();
  return result.rows.map((row) => ({
    id: row.id,
    type: row.event_type,
    at: row.event_at,
    details: JSON.parse(row.details_json),
  }));
}

export async function listRfiRecords(limit = 100, offset = 0) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    throw new Error('RFI record limit must be an integer between 1 and 200.');
  }
  const safeOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;
  const query = safeOffset > 0
    ? `SELECT issue_key, status, analysis_json, updated_at FROM rfi_records ORDER BY updated_at DESC LIMIT ${limit} OFFSET ${safeOffset}`
    : `SELECT issue_key, status, analysis_json, updated_at FROM rfi_records ORDER BY updated_at DESC LIMIT ${limit}`;
  const result = await sql.prepare(query).execute();
  return result.rows.map((row) => ({
    ...row,
    analysis: JSON.parse(row.analysis_json),
  }));
}

export async function listSampleRfiRecords() {
  const result = await sql.prepare(
    'SELECT issue_key, status, analysis_json, updated_at FROM rfi_records WHERE analysis_json LIKE ?',
  ).bindParams('%"sample":true%').execute();
  return result.rows.map((row) => ({
    ...row,
    analysis: JSON.parse(row.analysis_json),
  }));
}

export async function listCitations(issueKey) {
  const result = await sql.prepare(
    'SELECT id, page_id, page_title, page_version, section_number, source_text, verified FROM citations WHERE issue_key = ? ORDER BY section_number',
  ).bindParams(issueKey).execute();
  return result.rows.map((row) => ({
    id: row.id,
    pageId: row.page_id,
    pageTitle: row.page_title,
    versionNumber: row.page_version,
    sectionNumber: row.section_number,
    text: row.source_text,
    verified: Number(row.verified) === 1,
  }));
}

export async function listAllCitations(limit = 200, issueKeys = null) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error('Citations limit must be an integer between 1 and 500.');
  }
  if (Array.isArray(issueKeys)) {
    const keys = [...new Set(issueKeys.map((key) => String(key || '').trim()).filter(Boolean))];
    if (keys.length === 0) {
      return [];
    }
    const placeholders = keys.map(() => '?').join(', ');
    const result = await sql.prepare(
      `SELECT id, issue_key, page_id, page_title, page_version, section_number, source_text, verified FROM citations WHERE issue_key IN (${placeholders}) LIMIT ${limit}`,
    ).bindParams(...keys).execute();
    return result.rows.map((row) => ({
      id: row.id,
      issueKey: row.issue_key,
      pageId: row.page_id,
      pageTitle: row.page_title,
      versionNumber: row.page_version,
      sectionNumber: row.section_number,
      text: row.source_text,
      verified: Number(row.verified) === 1,
    }));
  }
  const result = await sql.prepare(
    `SELECT id, issue_key, page_id, page_title, page_version, section_number, source_text, verified FROM citations ORDER BY issue_key DESC LIMIT ${limit}`,
  ).execute();
  return result.rows.map((row) => ({
    id: row.id,
    issueKey: row.issue_key,
    pageId: row.page_id,
    pageTitle: row.page_title,
    versionNumber: row.page_version,
    sectionNumber: row.section_number,
    text: row.source_text,
    verified: Number(row.verified) === 1,
  }));
}

export async function saveSpecChunks(pageId, chunks) {
  await sql.prepare('DELETE FROM spec_chunks WHERE page_id = ?').bindParams(pageId).execute();
  for (const chunk of chunks) {
    const id = `${pageId}:${chunk.sectionNumber}`;
    await sql.prepare(
      'INSERT INTO spec_chunks (id, page_id, page_title, page_version, section_number, title, source_text, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE page_title = VALUES(page_title), page_version = VALUES(page_version), title = VALUES(title), source_text = VALUES(source_text), updated_at = VALUES(updated_at)',
    ).bindParams(
      id,
      pageId,
      chunk.pageTitle,
      chunk.versionNumber,
      chunk.sectionNumber,
      chunk.title,
      chunk.text,
      timestamp(),
    ).execute();
  }
}

export async function deleteSpecChunks(pageId) {
  await sql.prepare('DELETE FROM spec_chunks WHERE page_id = ?').bindParams(pageId).execute();
}

export async function listSpecChunks(limit = 100) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    throw new Error('Spec chunk limit must be an integer between 1 and 200.');
  }
  const result = await sql.prepare(
    `SELECT id, page_id, page_title, page_version, section_number, title, source_text, updated_at FROM spec_chunks ORDER BY section_number ASC LIMIT ${limit}`,
  ).execute();
  return result.rows.map((row) => ({
    id: row.id,
    pageId: row.page_id,
    pageTitle: row.page_title,
    versionNumber: row.page_version,
    sectionNumber: row.section_number,
    title: row.title,
    text: row.source_text,
    updatedAt: row.updated_at,
  }));
}

export async function saveApprovedRuling({
  issueKey,
  discipline = null,
  governingSource = null,
  sourcePageId = null,
  sourceVersion = null,
  question,
  answer,
  approvedBy,
  approvedAt = new Date(),
}) {
  await sql.prepare(
    'INSERT INTO approved_rulings (id, issue_key, discipline, governing_source, source_page_id, source_version, question, answer, approved_by, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE discipline = VALUES(discipline), governing_source = VALUES(governing_source), source_page_id = VALUES(source_page_id), source_version = VALUES(source_version), question = VALUES(question), answer = VALUES(answer), approved_by = VALUES(approved_by), approved_at = VALUES(approved_at)',
  ).bindParams(
    stableId(issueKey),
    issueKey,
    discipline,
    governingSource,
    sourcePageId,
    sourceVersion,
    question,
    answer,
    approvedBy,
    timestamp(approvedAt),
  ).execute();
}

export async function listApprovedRulings(limit = 25) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error('Approved rulings limit must be an integer between 1 and 50.');
  }
  const result = await sql.prepare(
    `SELECT id, issue_key, discipline, governing_source, source_page_id, source_version, question, answer, approved_by, approved_at FROM approved_rulings ORDER BY approved_at DESC LIMIT ${limit}`,
  ).execute();
  return result.rows.map((row) => ({
    id: row.id,
    issueKey: row.issue_key,
    discipline: row.discipline,
    governingSource: row.governing_source,
    sourcePageId: row.source_page_id,
    sourceVersion: row.source_version,
    question: row.question,
    answer: row.answer,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
  }));
}

export async function getLlmUsageCount(usageDate) {
  const result = await sql.prepare(
    'SELECT usage_count FROM llm_usage WHERE usage_date = ?',
  ).bindParams(usageDate).execute();
  return Number(result.rows[0]?.usage_count ?? 0);
}

export async function incrementLlmUsage(usageDate) {
  await sql.prepare(
    'INSERT INTO llm_usage (usage_date, usage_count, updated_at) VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE usage_count = usage_count + 1, updated_at = VALUES(updated_at)',
  ).bindParams(usageDate, timestamp()).execute();
}
