jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

import api from '@forge/api';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  SAMPLE_DRAWING_FILENAME,
  SAMPLE_DRAWING_SVG,
  uploadSampleDrawing,
} from '../services/sampleDrawing';

describe('uploadSampleDrawing', () => {
  const requestJira = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    api.asUser.mockReturnValue({ requestJira });
    requestJira.mockResolvedValue({
      ok: true,
      json: async () => [{ id: 'attachment-1', filename: SAMPLE_DRAWING_FILENAME }],
    });
  });

  it('keeps the uploaded SVG and bundled panel preview identical', () => {
    const preview = readFileSync(
      join(__dirname, '../frontend/main-ui-kit/s204-slab-schematic.svg'),
      'utf8',
    );
    const normalizeMarkup = (markup) => markup
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join('\n');
    expect(normalizeMarkup(preview)).toBe(normalizeMarkup(SAMPLE_DRAWING_SVG));
  });

  it('uploads an original illustrative SVG as a Jira issue attachment', async () => {
    await uploadSampleDrawing('CLSD-17');

    expect(api.asUser).toHaveBeenCalledTimes(1);
    expect(requestJira).toHaveBeenCalledWith(
      '/rest/api/3/issue/CLSD-17/attachments',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-Atlassian-Token': 'no-check',
        },
      }),
    );
    const form = requestJira.mock.calls[0][1].body;
    const file = form.get('file');
    expect(file.name).toBe(SAMPLE_DRAWING_FILENAME);
    expect(file.type).toBe('image/svg+xml');
    expect(await file.text()).toContain('200 mm');
    expect(await file.text()).toContain('not a construction drawing');
  });

  it('surfaces Jira attachment failures', async () => {
    requestJira.mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => 'attachment permission denied',
    });

    await expect(uploadSampleDrawing('CLSD-17'))
      .rejects.toThrow('failed with HTTP 403: attachment permission denied');
  });
});
