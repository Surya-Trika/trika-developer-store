/**
 * AI providers that return a JSON object for a prompt.
 * Gemini runs in Google's cloud (needs an API key from Google AI Studio);
 * Ollama runs a local model on your own machine (no key, no data leaves it).
 */

export interface JsonProvider {
  id: 'gemini' | 'claude' | 'ollama';
  label: string;
  /** Returns the model's reply parsed as JSON. Throws on any failure. */
  generateJson(system: string, prompt: string): Promise<unknown>;
}

export type ProviderChoice = 'auto' | 'gemini' | 'claude' | 'ollama' | 'none';

export interface AiEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** Override for a proxy or test server; defaults to Google's endpoint. */
  GEMINI_BASE_URL?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  ANTHROPIC_BASE_URL?: string;
  OLLAMA_URL?: string;
  OLLAMA_MODEL?: string;
  AI_TIMEOUT_MS?: string;
}

/** Strips code fences some models wrap around JSON, then parses. */
export function parseJsonReply(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(cleaned);
}

export function createGeminiProvider(env: AiEnv): JsonProvider {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  const primaryModel = env.GEMINI_MODEL || 'gemini-3.8-flash';
  const fallbackModels = ['gemini-3.8-flash', 'gemini-2.5-flash'].filter((m) => m !== primaryModel);
  const timeout = Number(env.AI_TIMEOUT_MS) || 120_000;
  const base = (env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');

  async function callModel(model: string, system: string, prompt: string): Promise<Response> {
    return fetch(`${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        // Newer Gemini models reject sampling settings, so only output format and token cap are set.
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2048 },
      }),
      signal: AbortSignal.timeout(timeout),
    });
  }

  return {
    id: 'gemini',
    label: `Gemini (${primaryModel})`,
    async generateJson(system, prompt) {
      let lastError = '';
      for (const model of [primaryModel, ...fallbackModels]) {
        for (let attempt = 0; attempt < 2; attempt++) {
          const res = await callModel(model, system, prompt);
          if (res.ok) {
            const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
            const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
            if (!text) throw new Error('Gemini returned an empty reply');
            return parseJsonReply(text);
          }
          lastError = `Gemini (${model}) returned ${res.status}: ${(await res.text()).slice(0, 300)}`;
          if (res.status === 503 || res.status === 429) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          if (res.status === 404) break;
          throw new Error(lastError);
        }
      }
      throw new Error(lastError || 'Gemini request failed');
    },
  };
}

export function createClaudeProvider(env: AiEnv): JsonProvider {
  const key = env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
  const model = env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514';
  const timeout = Number(env.AI_TIMEOUT_MS) || 120_000;
  const base = (env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
  return {
    id: 'claude',
    label: `Claude (${model})`,
    async generateJson(system, prompt) {
      const res = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) throw new Error(`Claude returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const body = (await res.json()) as { content?: { type?: string; text?: string }[] };
      const text =
        body.content
          ?.filter((b) => b.type === 'text')
          .map((b) => b.text ?? '')
          .join('') ?? '';
      if (!text) throw new Error('Claude returned an empty reply');
      return parseJsonReply(text);
    },
  };
}

export function createOllamaProvider(env: AiEnv): JsonProvider {
  const base = (env.OLLAMA_URL || 'http://localhost:11434').replace(/\/$/, '');
  const model = env.OLLAMA_MODEL || 'llama3.2';
  const timeout = Number(env.AI_TIMEOUT_MS) || 120_000;
  return {
    id: 'ollama',
    label: `Local model (${model})`,
    async generateJson(system, prompt) {
      const res = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) throw new Error(`Ollama returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const body = (await res.json()) as { message?: { content?: string } };
      if (!body.message?.content) throw new Error('Ollama returned an empty reply');
      return parseJsonReply(body.message.content);
    },
  };
}

/**
 * Providers to try, in order. "auto" tries Gemini when a key is set, then the
 * local model. "none" returns an empty list (template copy is used as is).
 */
export function providersFor(choice: ProviderChoice, env: AiEnv): JsonProvider[] {
  if (choice === 'none') return [];
  const list: JsonProvider[] = [];
  if ((choice === 'auto' || choice === 'gemini') && env.GEMINI_API_KEY) list.push(createGeminiProvider(env));
  if ((choice === 'auto' || choice === 'claude') && env.ANTHROPIC_API_KEY) list.push(createClaudeProvider(env));
  if (choice === 'auto' || choice === 'ollama') list.push(createOllamaProvider(env));
  return list;
}
