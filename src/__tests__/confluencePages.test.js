jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: jest.fn() },
  assumeTrustedRoute: (value) => value,
  route: (strings, ...values) => strings.reduce(
    (result, part, index) => `${result}${part}${values[index] ?? ''}`,
    '',
  ),
}));

import api from '@forge/api';
import { listConfluencePagesInSpace } from '../services/confluencePages';

describe('listConfluencePagesInSpace', () => {
  const requestConfluence = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    api.asUser.mockReturnValue({ requestConfluence });
  });

  it('follows Confluence pagination and returns every page up to the configured cap', async () => {
    requestConfluence
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          results: [{ id: 'page-1' }],
          _links: { next: '/wiki/api/v2/spaces/space-1/pages?cursor=next' },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ id: 'page-2' }] }),
      });

    const result = await listConfluencePagesInSpace('space-1', 'user-1');

    expect(result).toEqual({ pages: [{ id: 'page-1' }, { id: 'page-2' }], incomplete: false });
    expect(requestConfluence).toHaveBeenNthCalledWith(
      2,
      '/wiki/api/v2/spaces/space-1/pages?cursor=next',
    );
  });

  it('reports an incomplete listing when the page cap prevents following the next cursor', async () => {
    requestConfluence.mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ id: 'page-1' }, { id: 'page-2' }],
        _links: { next: '/wiki/api/v2/spaces/space-1/pages?cursor=next' },
      }),
    });

    const result = await listConfluencePagesInSpace('space-1', 'user-1', 1);

    expect(result).toEqual({ pages: [{ id: 'page-1' }], incomplete: true });
    expect(requestConfluence).toHaveBeenCalledTimes(1);
  });

  it('rejects pagination links outside Confluence API paths', async () => {
    requestConfluence.mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ id: 'page-1' }],
        _links: { next: 'https://example.com/steal' },
      }),
    });

    await expect(listConfluencePagesInSpace('space-1', 'user-1'))
      .rejects.toThrow('unexpected host');
  });
});
