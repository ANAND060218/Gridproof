import { Queue } from '@forge/events';
import { migrationRunner } from '@forge/sql';

const migrationQueue = new Queue({ key: 'schema-migration-queue' });

migrationRunner
  .enqueue(
    'v001_create_rfi_records',
    'CREATE TABLE IF NOT EXISTS rfi_records (issue_key VARCHAR(64) PRIMARY KEY, status VARCHAR(32) NOT NULL, analysis_json TEXT NOT NULL, updated_at TIMESTAMP NOT NULL)',
  )
  .enqueue(
    'v002_create_citations',
    'CREATE TABLE IF NOT EXISTS citations (id VARCHAR(36) PRIMARY KEY, issue_key VARCHAR(64) NOT NULL, page_id VARCHAR(64) NOT NULL, page_title VARCHAR(255) NOT NULL, page_version INT NOT NULL, section_number VARCHAR(32) NOT NULL, source_text TEXT NOT NULL, verified TINYINT NOT NULL)',
  )
  .enqueue(
    'v003_create_clock_events',
    'CREATE TABLE IF NOT EXISTS clock_events (id VARCHAR(36) PRIMARY KEY, issue_key VARCHAR(64) NOT NULL, event_type VARCHAR(40) NOT NULL, event_at TIMESTAMP NOT NULL, details_json TEXT NOT NULL)',
  )
  .enqueue(
    'v004_create_approved_clarifications',
    'CREATE TABLE IF NOT EXISTS approved_clarifications (id VARCHAR(36) PRIMARY KEY, issue_key VARCHAR(64) NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, approved_by VARCHAR(255) NOT NULL, approved_at TIMESTAMP NOT NULL)',
  )
  .enqueue(
    'v005_create_seeded_resources',
    'CREATE TABLE IF NOT EXISTS seeded_resources (id VARCHAR(36) PRIMARY KEY, resource_type VARCHAR(32) NOT NULL, external_id VARCHAR(64) NOT NULL, project_key VARCHAR(64), created_at TIMESTAMP NOT NULL)',
  )
  .enqueue(
    'v006_index_rfi_citations',
    'CREATE INDEX IF NOT EXISTS citations_by_issue ON citations (issue_key)',
  )
  .enqueue(
    'v007_index_clock_events',
    'CREATE INDEX IF NOT EXISTS clock_events_by_issue ON clock_events (issue_key)',
  )
  .enqueue(
    'v008_create_app_settings',
    'CREATE TABLE IF NOT EXISTS app_settings (setting_key VARCHAR(64) PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TIMESTAMP NOT NULL)',
  )
  .enqueue(
    'v009_create_spec_chunks',
    'CREATE TABLE IF NOT EXISTS spec_chunks (id VARCHAR(64) PRIMARY KEY, page_id VARCHAR(64) NOT NULL, page_title VARCHAR(255) NOT NULL, page_version INT NOT NULL, section_number VARCHAR(32) NOT NULL, title VARCHAR(255) NOT NULL, source_text TEXT NOT NULL, updated_at TIMESTAMP NOT NULL)',
  )
  .enqueue(
    'v010_create_approved_rulings',
    'CREATE TABLE IF NOT EXISTS approved_rulings (id VARCHAR(36) PRIMARY KEY, issue_key VARCHAR(64) NOT NULL, discipline VARCHAR(64), governing_source VARCHAR(255), source_page_id VARCHAR(64), source_version INT, question TEXT NOT NULL, answer TEXT NOT NULL, approved_by VARCHAR(255) NOT NULL, approved_at TIMESTAMP NOT NULL)',
  )
  .enqueue(
    'v011_create_llm_usage',
    'CREATE TABLE IF NOT EXISTS llm_usage (usage_date VARCHAR(16) PRIMARY KEY, usage_count INT NOT NULL, updated_at TIMESTAMP NOT NULL)',
  );

export async function enqueueMigration() {
  await migrationQueue.push({ body: { reason: 'app-lifecycle' } });
}

export async function runMigration() {
  try {
    const completed = await migrationRunner.run();
    console.log('Plumbline SQL migrations applied:', completed);
  } catch (error) {
    console.error('Plumbline SQL migration failed:', error);
    throw error;
  }
}
