jest.mock('@forge/llm', () => ({
  chat: jest.fn(),
}));

import { createForgeLlmClient } from '../services/forgeLlmClient';

describe('forgeLlmClient', () => {
  test('parses fenced JSON response and maps token usage', async () => {
    const chatFn = jest.fn().mockResolvedValue({
      choices: [
        {
          message: {
            content: '```json\n{"sentences":[{"text":"Use 250 mm slab thickness per CO-04","chunkIds":["CO-04"]}]}\n```',
          },
        },
      ],
      usage: { input_tokens: 180, output_tokens: 32 },
    });

    const client = createForgeLlmClient({ chatFn, precedenceReason: 'CO-04 governs.' });
    const res = await client.draft({
      issueKey: 'CLSD-123',
      questionText: 'Which slab thickness governs?',
      sources: [
        { marker: 'CO-04', type: 'Approved Change Order', title: 'CO-04', text: 'Use 250 mm slab thickness.' },
      ],
      attempt: 0,
    });

    expect(chatFn).toHaveBeenCalledWith(expect.objectContaining({ model: 'claude-sonnet-4-5' }));
    expect(res.json.sentences).toHaveLength(1);
    expect(res.usage).toEqual({ inputTokens: 180, outputTokens: 32 });
  });

  test('throws on invalid JSON so llmDrafter can retry and fallback', async () => {
    const chatFn = jest.fn().mockResolvedValue({
      choices: [{ message: { content: 'not valid json' } }],
      usage: { input_tokens: 50, output_tokens: 10 },
    });

    const client = createForgeLlmClient({ chatFn });
    await expect(client.draft({
      issueKey: 'CLSD-123',
      questionText: 'Which slab thickness governs?',
      sources: [],
      attempt: 0,
    })).rejects.toThrow();
  });
});
