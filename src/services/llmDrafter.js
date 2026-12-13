import { createHash } from 'crypto';

const memoryUsage = {
  date: new Date().toISOString().slice(0, 10),
  count: 0,
};

export function computeEvidenceHash(sources = []) {
  const payload = sources.map((s) => ({
    marker: s.marker,
    versionNumber: s.versionNumber ?? null,
    issueKey: s.issueKey ?? null,
    text: s.text ?? '',
  }));
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function canUseLlmToday(dailyCap = 50) {
  const today = new Date().toISOString().slice(0, 10);
  if (memoryUsage.date !== today) {
    memoryUsage.date = today;
    memoryUsage.count = 0;
  }
  return memoryUsage.count < dailyCap;
}

function parseStrictJsonDraft(raw) {
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!parsed || !Array.isArray(parsed.sentences) || parsed.sentences.length === 0) {
    throw new Error('LLM output must be JSON with a non-empty sentences array.');
  }
  return parsed.sentences.map((item) => {
    const text = String(item?.text ?? '').trim().replace(/[.!?]+$/, '');
    const chunkIds = Array.isArray(item?.chunkIds) ? item.chunkIds.map(String).filter(Boolean) : [];
    if (!text || chunkIds.length === 0) {
      throw new Error('Each LLM sentence requires text and at least one chunkId.');
    }
    const markers = chunkIds.map((id) => `[${id}]`).join(' ');
    return `${text} ${markers}.`;
  }).join(' ');
}

export async function draftWithLlmOrFallback({
  issueKey,
  questionText = '',
  sources,
  deterministicDraft,
  existingAnalysis = {},
  dailyCap = 50,
  llmEnabled = true,
  llmClient = null,
  usageStore = null,
}) {
  const evidenceHash = computeEvidenceHash(sources);

  if (
    existingAnalysis.evidenceHash === evidenceHash
    && typeof existingAnalysis.draft === 'string'
    && existingAnalysis.draft.length > 0
  ) {
    return {
      draft: existingAnalysis.draft,
      draftMode: existingAnalysis.draftMode ?? 'cached',
      evidenceHash,
      tokensUsed: 0,
      cached: true,
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const allowedByCap = usageStore
    ? (await usageStore.getCount(today)) < dailyCap
    : canUseLlmToday(dailyCap);

  if (!llmEnabled || !llmClient || !allowedByCap) {
    console.log(`[Hold Point LLM] ${issueKey}: using deterministic extractive draft (LLM disabled, client missing, or daily cap reached).`);
    return {
      draft: deterministicDraft,
      draftMode: 'extractive-fallback',
      evidenceHash,
      tokensUsed: 0,
      cached: false,
    };
  }

  let totalTokens = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await llmClient.draft({ issueKey, questionText, sources, attempt });
      const inputTokens = response?.usage?.inputTokens ?? 0;
      const outputTokens = response?.usage?.outputTokens ?? 0;
      totalTokens += inputTokens + outputTokens;

      const composed = response?.json !== undefined
        ? parseStrictJsonDraft(response.json)
        : typeof response?.draft === 'string' && response.draft.trim()
          ? response.draft.trim()
          : '';

      if (composed) {
        if (usageStore) {
          await usageStore.increment(today);
        } else {
          memoryUsage.count += 1;
        }
        console.log(`[Hold Point LLM] ${issueKey}: model=${response?.model ?? 'sonnet'} inputTokens=${inputTokens} outputTokens=${outputTokens}`);
        return {
          draft: composed,
          draftMode: 'llm-cited',
          evidenceHash,
          tokensUsed: totalTokens,
          cached: false,
        };
      }
    } catch (error) {
      console.log(`[Hold Point LLM] ${issueKey} attempt ${attempt + 1} failed: ${error.message}`);
    }
  }

  return {
    draft: deterministicDraft,
    draftMode: 'extractive-fallback',
    evidenceHash,
    tokensUsed: totalTokens,
    cached: false,
  };
}
