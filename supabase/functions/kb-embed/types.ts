export type JsonObject = Record<string, unknown>;

export interface PendingChunk {
  chunk_id: string;
  document_version_id: string;
  document_id: string;
  title: string;
  heading_path: string;
  content: string;
  is_synthetic: boolean;
}

export interface KbEmbedStore {
  listPendingChunks(limit: number): Promise<PendingChunk[]>;
  setChunkEmbedding(chunkId: string, embeddingLiteral: string, model: string): Promise<boolean>;
}

export interface GeminiEmbedPort {
  readonly isConfigured: boolean;
  readonly embeddingModel: string;
  embedDocuments(texts: string[]): Promise<number[][]>;
}

export interface KbEmbedConfig {
  maxChunks: number;
  batchSize: number;
  now: () => Date;
}

export type LogError = (event: JsonObject) => void;

export interface KbEmbedDeps {
  store: KbEmbedStore;
  gemini: GeminiEmbedPort;
  workerSecret: string;
  config: KbEmbedConfig;
  logError: LogError;
}
