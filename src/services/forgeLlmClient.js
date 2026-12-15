import { chat } from '@forge/llm';

const DEFAULT_MODEL = 'claude-sonnet-4-5';

function extractTextContent(content) {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text ?? ''))
      .join('');
  }
  return '';
}

function stripJsonFences(raw) {
  const trimmed = String(raw ?? '').trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export function createForgeLlmClient({
  chatFn = chat,
  model = DEFAULT_MODEL,
  precedenceReason = '',
} = {}) {
  return {
    async draft({ issueKey, questionText, sources, attempt }) {
      const sourceBlock = sources.map((source) => (
        `[${source.marker}] (${source.type} | ${source.title}${source.versionNumber ? ` v${source.versionNumber}` : ''}): ${source.text}`
      )).join('\n');

      const systemPrompt = [
        'You are gridproof, a construction engineering RFI drafting assistant.',
        'Answer ONLY using facts present in the provided sources.',
        'Every number, unit, and section reference MUST appear verbatim in the cited source.',
        'Return STRICT JSON only (no markdown, no prose outside JSON) matching: {"sentences":[{"text":"...","chunkIds":["MARKER"]}]}',
        'Keep the answer concise: state the governing source, the governing requirement/value, where it applies, and what it overrides if applicable.',
      ].join(' ');

      const userPrompt = [
        `RFI: ${issueKey}`,
        `Question: ${questionText}`,
        precedenceReason ? `Precedence: ${precedenceReason}` : null,
        `Attempt: ${attempt + 1}`,
        'Sources:',
        sourceBlock,
      ].filter(Boolean).join('\n\n');

      const response = await chatFn({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.1,
        max_completion_tokens: 500,
      });

      const rawText = extractTextContent(response?.choices?.[0]?.message?.content);
      const parsedJson = JSON.parse(stripJsonFences(rawText));

      return {
        model,
        json: parsedJson,
        usage: {
          inputTokens: response?.usage?.input_tokens ?? 0,
          outputTokens: response?.usage?.output_tokens ?? 0,
        },
      };
    },
  };
}
