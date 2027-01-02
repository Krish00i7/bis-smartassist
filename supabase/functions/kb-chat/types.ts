export type JsonObject = Record<string, unknown>;

export type ChatSender = 'user' | 'assistant';

export interface ConversationRow {
  id: string;
  user_id: string;
  title: string;
  language: string;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender: ChatSender;
  content: string;
  citations: unknown;
  created_at: string;
}

export interface CatalogueStandardRow {
  id: string;
  is_number: string;
  title: string;
  publication_year: number;
  category: string;
  description: string;
  standard_status: string;
  official_reference_url: string;
  last_verified_at: string | null;
  review_status: string;
}

export interface RetrievedChunk {
  chunk_id: string;
  document_id: string;
  document_version_id: string;
  source_id: string;
  source_name: string;
  attribution_name: string;
  url: string;
  path: string;
  title: string;
  heading_path: string;
  content: string;
  similarity: number;
  is_synthetic: boolean;
  is_original_guide: boolean;
  language: string;
}

export interface CitationPassage {
  heading: string;
  excerpt: string;
}

export interface CitationOut {
  index: number;
  label: string;
  reference: string;
  note: string;
  url: string;
  synthetic: boolean;
  original: boolean;
  passages?: CitationPassage[];
}

export interface ChatMessageOut {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  citations: CitationOut[];
}

export interface AppendChatInput {
  userId: string;
  conversationId: string | null;
  title: string;
  language: string;
  userContent: string;
  assistantContent: string;
  citations: CitationOut[];
}

export interface AppendChatResult {
  outcome: 'ok' | 'not_found';
  created: boolean;
  conversation?: ConversationRow;
  userMessage?: MessageRow;
  assistantMessage?: MessageRow;
}

export interface SearchChunksInput {
  embeddingLiteral: string;
  matchCount: number;
  minSimilarity: number;
  includeSynthetic: boolean;
  topicPaths?: string[];
}

export interface GuidanceSessionRow {
  id: string;
  product_name: string;
  product_category: string;
  entity_role: string;
  intended_market: string;
  certification_status: string;
  result: unknown;
}

export interface KbChatStore {
  getConversationForUser(conversationId: string, userId: string): Promise<ConversationRow | null>;
  getPublishedStandardById(standardId: string): Promise<CatalogueStandardRow | null>;
  getGuidanceSessionForUser(sessionId: string, userId: string): Promise<GuidanceSessionRow | null>;
  listPublishedStandards(limit: number): Promise<CatalogueStandardRow[]>;
  listRecentMessages(conversationId: string, limit: number): Promise<MessageRow[]>;
  searchChunks(input: SearchChunksInput): Promise<RetrievedChunk[]>;
  appendChat(input: AppendChatInput): Promise<AppendChatResult>;
}

export type { GuidanceChatContextInput } from '../../../src/lib/icge/guidanceContext.ts';

export interface GeminiPort {
  readonly embeddingModel: string;
  embedQuery(text: string): Promise<number[]>;
  generateAnswer(input: {
    systemInstruction: string;
    contents: Array<{ role: 'user' | 'model'; text: string }>;
    temperature?: number;
    maxOutputTokens?: number;
  }): Promise<string>;
}

export interface KbChatConfig {
  includeSynthetic: boolean;
  topK: number;
  minSimilarity: number;
  maxHistoryMessages: number;
  now: () => Date;
}

export type LogError = (event: JsonObject) => void;

export interface KbChatDeps {
  store: KbChatStore;
  gemini: GeminiPort;
  verifyAccessToken: (token: string) => Promise<{ userId: string } | null>;
  allowedOrigins: string[];
  config: KbChatConfig;
  logError: LogError;
}
