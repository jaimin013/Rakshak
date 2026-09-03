import { env } from '@/lib/env';

/**
 * Generation via Ollama.
 *
 * Deliberately minimal: one call, no tools, no function calling, no streaming
 * of partial answers into anything that acts on them. Invariant 6 says the AI
 * layer has zero write capability and zero authorisation capability, and the
 * cheapest way to guarantee that is to give the model no mechanism through
 * which it could act. It receives text and returns text. Nothing it emits is
 * executed, and nothing it emits widens a query's permission scope.
 */

export class GenerationUnavailableError extends Error {
  constructor(detail: string) {
    super(`Generation model unavailable: ${detail}`);
    this.name = 'GenerationUnavailableError';
  }
}

/** Generous: the target machine is CPU-only and a 3b model is not instant. */
const GENERATE_TIMEOUT_MS = 5 * 60 * 1000;

export interface GenerateOptions {
  system: string;
  prompt: string;
  /** Low by default. This is a retrieval task, not a creative one. */
  temperature?: number;
  maxTokens?: number;
}

export interface GenerationResult {
  text: string;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  tookMs: number;
}

export async function generate(options: GenerateOptions): Promise<GenerationResult> {
  const config = env();
  const startedAt = Date.now();

  let response: Response;
  try {
    response = await fetch(`${config.OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: config.OLLAMA_CHAT_MODEL,
        messages: [
          { role: 'system', content: options.system },
          { role: 'user', content: options.prompt },
        ],
        stream: false,
        options: {
          // Near-deterministic: the same question over the same documents
          // should give the same answer, because an investigator comparing two
          // runs needs the difference to mean something.
          temperature: options.temperature ?? 0.1,
          num_predict: options.maxTokens ?? 800,
        },
      }),
      signal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
    });
  } catch (error) {
    throw new GenerationUnavailableError((error as Error).message);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new GenerationUnavailableError(`HTTP ${response.status} ${detail.slice(0, 200)}`);
  }

  const body = (await response.json()) as {
    message?: { content?: string };
    prompt_eval_count?: number;
    eval_count?: number;
  };

  const text = body.message?.content?.trim();
  if (!text) throw new GenerationUnavailableError('empty response');

  return {
    text,
    model: config.OLLAMA_CHAT_MODEL,
    promptTokens: body.prompt_eval_count ?? null,
    completionTokens: body.eval_count ?? null,
    tookMs: Date.now() - startedAt,
  };
}

export async function generationHealth(): Promise<{ ok: boolean; detail: string }> {
  const config = env();
  try {
    const response = await fetch(`${config.OLLAMA_URL}/api/tags`, {
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return { ok: false, detail: `HTTP ${response.status}` };

    const body = (await response.json()) as { models?: Array<{ name: string }> };
    const names = (body.models ?? []).map((model) => model.name);
    const wanted = config.OLLAMA_CHAT_MODEL;
    const present = names.some((name) => name === wanted || name === `${wanted}:latest`);

    return present
      ? { ok: true, detail: `${wanted} available` }
      : { ok: false, detail: `${wanted} not pulled — run pnpm ai:pull` };
  } catch (error) {
    return { ok: false, detail: (error as Error).message };
  }
}
