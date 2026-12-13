import { computeEvidenceHash, draftWithLlmOrFallback } from '../services/llmDrafter';

describe('draftWithLlmOrFallback', () => {
  const sources = [{ marker: 'CLSD-16', issueKey: 'CLSD-16', text: 'Use 250 mm slab.' }];

  it('falls back to deterministic extractive draft when no LLM client is configured', async () => {
    const result = await draftWithLlmOrFallback({
      issueKey: 'CLSD-17',
      sources,
      deterministicDraft: 'Use 250 mm slab [CLSD-16].',
    });

    expect(result.draftMode).toBe('extractive-fallback');
    expect(result.draft).toBe('Use 250 mm slab [CLSD-16].');
    expect(result.tokensUsed).toBe(0);
  });

  it('returns cached draft when evidenceHash matches', async () => {
    const evidenceHash = computeEvidenceHash(sources);
    const result = await draftWithLlmOrFallback({
      issueKey: 'CLSD-17',
      sources,
      deterministicDraft: 'New draft',
      existingAnalysis: { evidenceHash, draft: 'Cached draft [CLSD-16].', draftMode: 'llm-cited' },
    });

    expect(result.cached).toBe(true);
    expect(result.draft).toBe('Cached draft [CLSD-16].');
  });

  it('uses LLM client when provided and records tokens', async () => {
    const llmClient = {
      draft: jest.fn().mockResolvedValue({
        model: 'claude-sonnet',
        draft: 'LLM cited draft [CLSD-16].',
        usage: { inputTokens: 120, outputTokens: 45 },
      }),
    };

    const result = await draftWithLlmOrFallback({
      issueKey: 'CLSD-17',
      sources,
      deterministicDraft: 'Fallback',
      llmClient,
    });

    expect(result.draftMode).toBe('llm-cited');
    expect(result.tokensUsed).toBe(165);
  });

  it('retries once on invalid strict JSON and falls back to extractive draft if still invalid', async () => {
    const llmClient = {
      draft: jest.fn()
        .mockResolvedValueOnce({ json: '{not valid json', usage: { inputTokens: 10, outputTokens: 5 } })
        .mockResolvedValueOnce({ json: { sentences: [] }, usage: { inputTokens: 10, outputTokens: 5 } }),
    };

    const result = await draftWithLlmOrFallback({
      issueKey: 'CLSD-17',
      sources,
      deterministicDraft: 'Use 250 mm slab [CLSD-16].',
      llmClient,
    });

    expect(llmClient.draft).toHaveBeenCalledTimes(2);
    expect(result.draftMode).toBe('extractive-fallback');
    expect(result.draft).toBe('Use 250 mm slab [CLSD-16].');
  });
});
