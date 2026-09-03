import { env } from '@/lib/env';

/**
 * Embeddings via Ollama.
 *
 * bge-m3 at 1024 dimensions, matching `document_chunks.embedding vector(1024)`
 * and the HNSW index built over it. The dimension is not a tunable: changing
 * the model means a migration and a re-embed of every chunk, so the mismatch is
 * caught here rather than surfacing as a Postgres error halfway through a job.
 *
 * bge-m3 specifically because the corpus is multilingual — English, Hindi and
 * Gujarati in the same case file, sometimes in the same document — and it
 * embeds all three into one shared space, so a Gujarati statement is findable
 * by an English query.
 */

export const EMBEDDING_DIMENSIONS = 1024;

export class EmbeddingUnavailableError extends Error {
  constructor(detail: string) {
    super(`Embedding model unavailable: ${detail}`);
    this.name = 'EmbeddingUnavailableError';
  }
}

const EMBED_TIMEOUT_MS = 2 * 60 * 1000;

/**
 * Embeds a batch of texts.
 *
 * Ollama's /api/embed accepts an array and is markedly faster than one call per
 * chunk, which matters on a CPU-only target where each round trip is real time.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const config = env();
  let response: Response;
  try {
    response = await fetch(`${config.OLLAMA_URL}/api/embed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: config.OLLAMA_EMBED_MODEL, input: texts }),
      signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
    });
  } catch (error) {
    throw new EmbeddingUnavailableError((error as Error).message);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new EmbeddingUnavailableError(`HTTP ${response.status} ${detail.slice(0, 200)}`);
  }

  const body = (await response.json()) as { embeddings?: number[][] };
  const embeddings = body.embeddings;

  if (!embeddings || embeddings.length !== texts.length) {
    throw new EmbeddingUnavailableError(
      `expected ${texts.length} embeddings, received ${embeddings?.length ?? 0}`,
    );
  }

  for (const [index, vector] of embeddings.entries()) {
    if (vector.length !== EMBEDDING_DIMENSIONS) {
      throw new EmbeddingUnavailableError(
        `${config.OLLAMA_EMBED_MODEL} returned ${vector.length} dimensions at index ${index}, ` +
          `but document_chunks.embedding is vector(${EMBEDDING_DIMENSIONS}). ` +
          'Changing the embedding model requires a migration and a full re-embed.',
      );
    }
  }

  return embeddings;
}

export async function embedOne(text: string): Promise<number[]> {
  const [vector] = await embedTexts([text]);
  if (!vector) throw new EmbeddingUnavailableError('no embedding returned');
  return vector;
}

/** pgvector's text input format. */
export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

export async function embeddingHealth(): Promise<{ ok: boolean; detail: string }> {
  const config = env();
  try {
    const response = await fetch(`${config.OLLAMA_URL}/api/tags`, {
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return { ok: false, detail: `HTTP ${response.status}` };

    const body = (await response.json()) as { models?: Array<{ name: string }> };
    const names = (body.models ?? []).map((model) => model.name);
    const wanted = config.OLLAMA_EMBED_MODEL;
    const present = names.some((name) => name === wanted || name === `${wanted}:latest`);

    return present
      ? { ok: true, detail: `${wanted} available` }
      : { ok: false, detail: `${wanted} not pulled — run pnpm ai:pull` };
  } catch (error) {
    return { ok: false, detail: (error as Error).message };
  }
}
