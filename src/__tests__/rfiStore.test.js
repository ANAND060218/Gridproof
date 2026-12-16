jest.mock('@forge/sql', () => ({
  sql: { prepare: jest.fn() },
}));
jest.mock('../sql/migration', () => ({
  runMigration: jest.fn(),
}));

import { sql } from '@forge/sql';
import { listRfiRecords, listSampleRfiRecords } from '../services/rfiStore';

describe('listRfiRecords', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sql.prepare.mockReturnValue({
      execute: jest.fn().mockResolvedValue({ rows: [] }),
    });
  });

  it('uses a validated literal limit supported by Forge SQL', async () => {
    await listRfiRecords(10);

    expect(sql.prepare).toHaveBeenCalledWith(
      'SELECT issue_key, status, analysis_json, updated_at FROM rfi_records ORDER BY updated_at DESC LIMIT 10',
    );
    expect(sql.prepare.mock.results[0].value.execute).toHaveBeenCalledTimes(1);
  });

  it('rejects limits outside the supported range', async () => {
    await expect(listRfiRecords(201)).rejects.toThrow('between 1 and 200');
    expect(sql.prepare).not.toHaveBeenCalled();
  });

  it('finds sample analyses independently of the seeded-resource tracker', async () => {
    const execute = jest.fn().mockResolvedValue({
      rows: [{
        issue_key: 'CLSD-17',
        status: 'awaiting_clarification',
        analysis_json: '{"sample":true}',
        updated_at: '2026-12-11 10:00:00',
      }],
    });
    const query = { bindParams: jest.fn().mockReturnThis(), execute };
    sql.prepare.mockReturnValue(query);

    await expect(listSampleRfiRecords()).resolves.toEqual([
      expect.objectContaining({ issue_key: 'CLSD-17', analysis: { sample: true } }),
    ]);

    expect(sql.prepare).toHaveBeenCalledWith(
      'SELECT issue_key, status, analysis_json, updated_at FROM rfi_records WHERE analysis_json LIKE ?',
    );
    expect(query.bindParams).toHaveBeenCalledWith('%"sample":true%');
  });
});
