import { GeminiError } from '../_shared/gemini.ts';
import type { KbEmbedDeps, PendingChunk } from './types.ts';

export interface EmbedPendingOptions {
  limit?: number;
}

export interface EmbedPendingResult {
  found: number;
  embedded: number;
  failed: number;
  has_more: boolean;
  errors: Array<{ code: string; count: number }>;
}

export function buildEmbeddingText(chunk: PendingChunk): string {
  const title = chunk.title.trim() || 'Untitled document';
  const heading = chunk.heading_path.trim();
  const header = heading ? `Title: ${title}\nSection: ${heading}` : `Title: ${title}`;
  return `${header}\n\n${chunk.content}`.slice(0, 8000);
}

function errorCode(error: unknown): string {
  if (error instanceof GeminiError) return error.code;
  return 'EMBED_FAILED';
}

function addErrorCode(errors: Array<{ code: string; count: number }>, code: string): void {
  if (errors.length >= 10) return;
  const existing = errors.find((entry) => entry.code === code);
  if (existing) {
    existing.count += 1;
  } else {
    errors.push({ code, count: 1 });
  }
}

export async function embedPendingChunks(
  deps: KbEmbedDeps,
  options: EmbedPendingOptions = {},
): Promise<EmbedPendingResult> {
  const requested = options.limit ?? deps.config.maxChunks;
  const limit = Math.min(200, Math.max(1, Number.isFinite(requested) ? Math.round(requested) : deps.config.maxChunks));
  const batchSize = Math.min(50, Math.max(1, Math.round(deps.config.batchSize)));

  const candidates = await deps.store.listPendingChunks(limit);
  const result: EmbedPendingResult = {
    found: candidates.length,
    embedded: 0,
    failed: 0,
    has_more: candidates.length === limit,
    errors: [],
  };
  if (candidates.length === 0) return result;

  for (let offset = 0; offset < candidates.length; offset += batchSize) {
    const batch = candidates.slice(offset, offset + batchSize);
    let vectors: number[][];
    try {
      vectors = await deps.gemini.embedDocuments(batch.map((chunk) => buildEmbeddingText(chunk)));
    } catch (error) {
      const code = errorCode(error);
      addErrorCode(result.errors, code);
      result.failed += batch.length;
      if (code === 'GEMINI_NOT_CONFIGURED' || code === 'GEMINI_AUTH_FAILED') break;
      continue;
    }

    for (let index = 0; index < batch.length; index += 1) {
      const chunk = batch[index];
      const vector = vectors[index];
      if (!chunk || !Array.isArray(vector)) {
        result.failed += 1;
        addErrorCode(result.errors, 'EMBED_FAILED');
        continue;
      }
      try {
        const stored = await deps.store.setChunkEmbedding(
          chunk.chunk_id,
          JSON.stringify(vector),
          deps.gemini.embeddingModel,
        );
        if (stored) {
          result.embedded += 1;
        } else {
          result.failed += 1;
          addErrorCode(result.errors, 'CHUNK_NOT_FOUND');
        }
      } catch (error) {
        result.failed += 1;
        addErrorCode(result.errors, 'STORE_FAILED');
        deps.logError({
          event: 'kb_embed_store_failed',
          chunk_id: chunk.chunk_id,
          error_name: error instanceof Error ? error.name : 'unknown',
        });
      }
    }
  }

  deps.logError({
    event: 'kb_embed_finished',
    found: result.found,
    embedded: result.embedded,
    failed: result.failed,
    has_more: result.has_more,
  });
  return result;
}
