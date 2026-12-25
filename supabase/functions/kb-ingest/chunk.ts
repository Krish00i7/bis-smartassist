import { sha256Hex } from './hash.ts';

export const CHUNK_SIZE = 1000;
export const CHUNK_OVERLAP = 200;

export interface TextChunk {
  chunk_index: number;
  content: string;
  content_sha256: string;
  char_count: number;
  heading_path: string;
  metadata: { start_char: number; end_char: number };
}

// Deterministic windows: about 1000 characters with 200 characters of overlap.
export async function buildTextChunks(text: string, title: string): Promise<TextChunk[]> {
  const chunks: TextChunk[] = [];
  const step = CHUNK_SIZE - CHUNK_OVERLAP;
  let chunkIndex = 0;

  for (let start = 0; start < text.length; start += step) {
    const end = Math.min(start + CHUNK_SIZE, text.length);
    const content = text.slice(start, end);
    if (content.trim().length === 0) {
      if (end >= text.length) break;
      continue;
    }
    chunks.push({
      chunk_index: chunkIndex,
      content,
      content_sha256: await sha256Hex(content),
      char_count: content.length,
      heading_path: title.slice(0, 300),
      metadata: { start_char: start, end_char: end },
    });
    chunkIndex += 1;
    if (end >= text.length) break;
  }

  return chunks;
}
