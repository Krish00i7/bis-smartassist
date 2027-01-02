import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AppendChatInput,
  AppendChatResult,
  CatalogueStandardRow,
  ConversationRow,
  GuidanceSessionRow,
  KbChatStore,
  MessageRow,
  RetrievedChunk,
  SearchChunksInput,
} from './types.ts';

export class ChatStoreError extends Error {
  operation: string;
  pgCode: string | null;

  constructor(operation: string, pgCode: string | null = null) {
    super('The chat data request failed.');
    this.name = 'ChatStoreError';
    this.operation = operation;
    this.pgCode = pgCode;
  }
}

interface DbResult<T> {
  data: T;
  error: { code?: string | null } | null;
}

async function expectResult<T>(operation: string, query: PromiseLike<DbResult<T>>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new ChatStoreError(operation, error.code ?? null);
  return data;
}

function isStoreRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeCitations(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

const STANDARD_COLUMNS =
  'id, is_number, title, publication_year, category, description, standard_status, official_reference_url, last_verified_at, review_status';

function mapStandardRow(data: unknown): CatalogueStandardRow | null {
  if (!data || !isStoreRecord(data)) return null;
  return {
    id: String(data.id ?? ''),
    is_number: String(data.is_number ?? ''),
    title: String(data.title ?? ''),
    publication_year: Number(data.publication_year ?? 0),
    category: String(data.category ?? ''),
    description: String(data.description ?? ''),
    standard_status: String(data.standard_status ?? ''),
    official_reference_url: String(data.official_reference_url ?? ''),
    last_verified_at:
      typeof data.last_verified_at === 'string' && data.last_verified_at.length > 0
        ? data.last_verified_at
        : null,
    review_status: String(data.review_status ?? ''),
  };
}

export function createSupabaseKbChatStore(client: SupabaseClient): KbChatStore {
  return {
    async getConversationForUser(conversationId: string, userId: string): Promise<ConversationRow | null> {
      const data = await expectResult(
        'getConversationForUser',
        client
          .from('conversations')
          .select('id, user_id, title, language, created_at, updated_at')
          .eq('id', conversationId)
          .eq('user_id', userId)
          .maybeSingle(),
      );
      return (data as ConversationRow | null) ?? null;
    },

    async getPublishedStandardById(standardId: string): Promise<CatalogueStandardRow | null> {
      const data = await expectResult(
        'getPublishedStandardById',
        client
          .from('standards_catalogue')
          .select(STANDARD_COLUMNS)
          .eq('id', standardId)
          .eq('review_status', 'published')
          .maybeSingle(),
      );
      return mapStandardRow(data);
    },

    async getGuidanceSessionForUser(sessionId: string, userId: string): Promise<GuidanceSessionRow | null> {
      // Ownership is enforced in the query: user_id must match the verified token user.
      const data = await expectResult(
        'getGuidanceSessionForUser',
        client
          .from('guidance_sessions')
          .select('id, product_name, product_category, entity_role, intended_market, certification_status, result')
          .eq('id', sessionId)
          .eq('user_id', userId)
          .maybeSingle(),
      );
      if (!data || !isStoreRecord(data)) return null;
      return {
        id: String(data.id ?? ''),
        product_name: String(data.product_name ?? ''),
        product_category: String(data.product_category ?? ''),
        entity_role: String(data.entity_role ?? ''),
        intended_market: String(data.intended_market ?? ''),
        certification_status: String(data.certification_status ?? ''),
        result: data.result ?? null,
      };
    },

    async listPublishedStandards(limit: number): Promise<CatalogueStandardRow[]> {
      const bounded = Math.min(200, Math.max(1, Math.round(limit)));
      const data = await expectResult(
        'listPublishedStandards',
        client
          .from('standards_catalogue')
          .select(STANDARD_COLUMNS)
          .eq('review_status', 'published')
          .order('is_number', { ascending: true })
          .limit(bounded),
      );
      if (!Array.isArray(data)) return [];
      return data
        .map((row) => mapStandardRow(row))
        .filter((row): row is CatalogueStandardRow => row !== null);
    },

    async listRecentMessages(conversationId: string, limit: number): Promise<MessageRow[]> {
      const bounded = Math.min(20, Math.max(0, Math.round(limit)));
      if (bounded === 0) return [];
      const data = await expectResult(
        'listRecentMessages',
        client
          .from('messages')
          .select('id, conversation_id, sender, content, citations, created_at')
          .eq('conversation_id', conversationId)
          .order('created_at', { ascending: false })
          .limit(bounded),
      );
      const rows = ((data as MessageRow[] | null) ?? []).map((row) => ({
        ...row,
        citations: normalizeCitations(row.citations),
      }));
      return rows.reverse();
    },

    async searchChunks(input: SearchChunksInput): Promise<RetrievedChunk[]> {
      const data = await expectResult(
        'searchChunks',
        client.rpc('kb_vector_search_v1', {
          p_query_embedding: input.embeddingLiteral,
          p_match_count: input.matchCount,
          p_min_similarity: input.minSimilarity,
          p_include_synthetic: input.includeSynthetic,
          p_topic_paths: input.topicPaths && input.topicPaths.length > 0 ? input.topicPaths : null,
        }),
      );
      if (!Array.isArray(data)) return [];
      return (data as Record<string, unknown>[]).map((row) => ({
        chunk_id: String(row.chunk_id ?? ''),
        document_id: String(row.document_id ?? ''),
        document_version_id: String(row.document_version_id ?? ''),
        source_id: String(row.source_id ?? ''),
        source_name: String(row.source_name ?? ''),
        attribution_name: String(row.attribution_name ?? ''),
        url: String(row.url ?? ''),
        path: String(row.path ?? ''),
        title: String(row.title ?? ''),
        heading_path: String(row.heading_path ?? ''),
        content: String(row.content ?? ''),
        similarity: Number(row.similarity ?? 0),
        is_synthetic: row.is_synthetic === true,
        is_original_guide: row.is_original_guide === true,
        language: String(row.language ?? 'en'),
      }));
    },

    async appendChat(input: AppendChatInput): Promise<AppendChatResult> {
      const data = await expectResult(
        'appendChat',
        client.rpc('kb_chat_append_messages_v1', {
          p_user_id: input.userId,
          p_conversation_id: input.conversationId,
          p_title: input.title,
          p_language: input.language,
          p_user_content: input.userContent,
          p_assistant_content: input.assistantContent,
          p_citations: input.citations,
        }),
      );
      if (!isStoreRecord(data) || (data.outcome !== 'ok' && data.outcome !== 'not_found')) {
        throw new ChatStoreError('appendChat', '22P02');
      }
      if (data.outcome === 'not_found') return { outcome: 'not_found', created: false };
      if (!isStoreRecord(data.conversation) || !isStoreRecord(data.user_message) || !isStoreRecord(data.assistant_message)) {
        throw new ChatStoreError('appendChat', '22P02');
      }
      const conversation = data.conversation as unknown as ConversationRow;
      const userMessage = data.user_message as unknown as MessageRow;
      const assistantMessage = data.assistant_message as unknown as MessageRow;
      return {
        outcome: 'ok',
        created: data.created === true,
        conversation: {
          ...conversation,
          language: typeof conversation.language === 'string' ? conversation.language : input.language,
        },
        userMessage: { ...userMessage, citations: normalizeCitations(userMessage.citations) },
        assistantMessage: { ...assistantMessage, citations: normalizeCitations(assistantMessage.citations) },
      };
    },
  };
}
