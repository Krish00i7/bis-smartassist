import type { ChatMessage, Citation, Conversation } from '../types';
import { isSupportedLanguage } from '../data/languages';
import { getSupabaseClient, getSupabasePublicConfig, supabaseConfigError } from './supabase';
import {
  serializeGuidanceContextInput,
  type GuidanceChatContextInput,
} from './icge/guidanceContext.ts';
import { repairMojibake } from './textEncoding';
import { isOriginalGuideNote, normalizeLegacyBrandText } from './brand';

/**
 * Chat data access for the signed-in user.
 *
 * Reads, deletes, and language edits use the existing Supabase tables directly
 * with Row Level Security. Sending a question goes through the kb-chat Edge
 * Function with the user's access token. The function checks ownership again
 * and writes both messages. No API key is present in this file.
 */

export interface ChatFailure {
  ok: false;
  code: string;
  message: string;
}

export type ChatLoadResult = { ok: true; conversations: Conversation[] } | ChatFailure;

export interface ChatConversationMeta {
  id: string;
  title: string;
  language: string;
  createdAt: string;
  updatedAt: string;
}

export type ChatSendResult =
  | {
      ok: true;
      conversation: ChatConversationMeta;
      userMessage: ChatMessage;
      assistantMessage: ChatMessage;
      citations: Citation[];
    }
  | ChatFailure;

function failure(code: string, message: string): ChatFailure {
  return { ok: false, code, message };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function displayText(value: unknown): string {
  return normalizeLegacyBrandText(repairMojibake(asString(value)));
}

function isInvalidHostname(url: string): boolean {
  return /\.invalid(?:[:/]|$)/i.test(url);
}

export function mapCitations(value: unknown): Citation[] {
  if (!Array.isArray(value)) return [];
  const out: Citation[] = [];
  const seenIndexes = new Set<number>();
  for (const item of value) {
    const record = asRecord(item);
    if (!record) continue;
    const label = displayText(record.label).slice(0, 200);
    const rawReference = repairMojibake(asString(record.reference)).slice(0, 1000);
    const rawUrl = asString(record.url).slice(0, 1000);
    if (!label || !rawReference) continue;
    const note = displayText(record.note).slice(0, 500);
    const index =
      typeof record.index === 'number' && Number.isInteger(record.index) && record.index >= 1
        ? record.index
        : undefined;
    if (index !== undefined) {
      if (seenIndexes.has(index)) continue;
      seenIndexes.add(index);
    }
    const looksSynthetic =
      record.synthetic === true ||
      /synthetic/i.test(note) ||
      /\(not bis\)/i.test(label) ||
      isInvalidHostname(rawUrl) ||
      isInvalidHostname(rawReference);
    const synthetic = typeof record.synthetic === 'boolean' ? record.synthetic || isInvalidHostname(rawUrl) : looksSynthetic;
    const original = !synthetic && (record.original === true || isOriginalGuideNote(note));
    const safeReference =
      synthetic && /^https?:\/\//i.test(rawReference)
        ? 'Synthetic test document (no public link)'
        : rawReference;
    const citation: Citation = { label, reference: safeReference };
    if (index !== undefined) citation.index = index;
    if (note) citation.note = note;
    if (synthetic) citation.synthetic = true;
    if (original) citation.original = true;
    if (Array.isArray(record.passages)) {
      const passages = record.passages
        .map((entry) => asRecord(entry))
        .filter((entry): entry is Record<string, unknown> => entry !== null)
        .map((entry) => ({
          heading: displayText(entry.heading).trim().slice(0, 160),
          excerpt: displayText(entry.excerpt).trim().slice(0, 400),
        }))
        .filter((entry) => entry.excerpt.length > 0)
        .slice(0, 8);
      if (passages.length > 0) citation.passages = passages;
    }
    const candidateUrl = /^https:\/\//i.test(rawUrl)
      ? rawUrl
      : /^https:\/\//i.test(rawReference)
        ? rawReference
        : '';
    if (!synthetic && candidateUrl && !isInvalidHostname(candidateUrl)) citation.url = candidateUrl;
    out.push(citation);
  }
  return out;
}

function mapMessageRow(row: Record<string, unknown>): ChatMessage | null {
  const sender = row.sender === 'assistant' ? 'assistant' : row.sender === 'user' ? 'user' : null;
  const id = asString(row.id);
  const content = displayText(row.content);
  const createdAt = asString(row.created_at);
  if (!sender || !id || !createdAt) return null;
  const citations = mapCitations(row.citations);
  return {
    id,
    role: sender,
    content,
    createdAt,
    ...(citations.length > 0 ? { citations } : {}),
  };
}

function mapApiMessage(value: unknown): ChatMessage | null {
  const record = asRecord(value);
  if (!record) return null;
  const role = record.role === 'assistant' ? 'assistant' : record.role === 'user' ? 'user' : null;
  const id = asString(record.id);
  const content = displayText(record.content);
  const createdAt = asString(record.createdAt);
  if (!role || !id || !createdAt) return null;
  const citations = mapCitations(record.citations);
  return {
    id,
    role,
    content,
    createdAt,
    ...(citations.length > 0 ? { citations } : {}),
  };
}

export async function loadConversationsForUser(userId: string): Promise<ChatLoadResult> {
  const client = getSupabaseClient();
  if (!client) {
    return failure('NOT_CONFIGURED', supabaseConfigError ?? 'Supabase is not configured.');
  }

  try {
    const { data: conversationRows, error: conversationError } = await client
      .from('conversations')
      .select('id, user_id, title, language, created_at, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (conversationError) {
      return failure('LOAD_FAILED', 'Could not load chat history right now. Try again.');
    }

    const rows = Array.isArray(conversationRows)
      ? conversationRows
          .map((row) => asRecord(row))
          .filter((row): row is Record<string, unknown> => row !== null)
      : [];
    if (rows.length === 0) return { ok: true, conversations: [] };

    const ids = rows.map((row) => asString(row.id)).filter(Boolean);
    const messagesByConversation = new Map<string, ChatMessage[]>();
    if (ids.length > 0) {
      const { data: messageRows, error: messageError } = await client
        .from('messages')
        .select('id, conversation_id, sender, content, citations, created_at')
        .in('conversation_id', ids)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(1000);
      if (messageError) {
        return failure('LOAD_FAILED', 'Could not load chat messages right now. Try again.');
      }
      for (const row of Array.isArray(messageRows) ? messageRows : []) {
        const record = asRecord(row);
        if (!record) continue;
        const conversationId = asString(record.conversation_id);
        const message = mapMessageRow(record);
        if (!conversationId || !message) continue;
        const list = messagesByConversation.get(conversationId) ?? [];
        list.push(message);
        messagesByConversation.set(conversationId, list);
      }
    }

    const conversations: Conversation[] = rows.map((row) => {
      const id = asString(row.id);
      const rawLanguage = asString(row.language);
      const createdAt = asString(row.created_at);
      return {
        id,
        title: displayText(row.title) || 'New conversation',
        language: isSupportedLanguage(rawLanguage) ? rawLanguage : 'en',
        createdAt,
        updatedAt: asString(row.updated_at) || createdAt,
        messages: messagesByConversation.get(id) ?? [],
      };
    });

    return { ok: true, conversations };
  } catch {
    return failure('NETWORK_ERROR', 'Could not reach the server to load chat history. Check your connection.');
  }
}

function chatFunctionName(): string {
  const configured = (import.meta.env.VITE_KB_CHAT_FUNCTION ?? '').trim();
  return configured || 'kb-chat';
}

export async function sendChatMessage(input: {
  conversationId: string | null;
  standardId?: string | null;
  message: string;
  language: string;
  guidanceContext?: GuidanceChatContextInput | null;
}): Promise<ChatSendResult> {
  const client = getSupabaseClient();
  const config = getSupabasePublicConfig();
  if (!client || !config) {
    return failure('NOT_CONFIGURED', supabaseConfigError ?? 'Supabase is not configured.');
  }

  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  const token = sessionData.session?.access_token;
  if (sessionError || !token) {
    return failure('NO_SESSION', 'Your session has ended. Sign in again and retry.');
  }

  let response: Response;
  try {
    response = await fetch(`${config.url}/functions/v1/${chatFunctionName()}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.publishableKey,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        conversation_id: input.conversationId,
        ...(input.standardId ? { standard_id: input.standardId } : {}),
        ...(input.guidanceContext
          ? { guidance_context: serializeGuidanceContextInput(input.guidanceContext) }
          : {}),
        message: input.message,
        language: input.language,
      }),
    });
  } catch {
    return failure('NETWORK_ERROR', 'Could not reach the AI assistant. Check your connection and try again.');
  }

  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }
  const record = asRecord(parsed);

  if (!response.ok || !record || record.ok !== true) {
    const errorRecord = asRecord(record?.error);
    const code = asString(errorRecord?.code) || 'REQUEST_FAILED';
    const message =
      asString(errorRecord?.message) || 'The assistant could not answer right now. Try again in a moment.';
    return failure(code, message);
  }

  const data = asRecord(record.data);
  const conversationRecord = asRecord(data?.conversation);
  const userMessage = mapApiMessage(data?.userMessage);
  const assistantMessage = mapApiMessage(data?.assistantMessage);
  if (!data || !conversationRecord || !userMessage || !assistantMessage) {
    return failure('INVALID_RESPONSE', 'The assistant returned an unexpected response. No answer was saved.');
  }
  const conversationId = asString(conversationRecord.id);
  const createdAt = asString(conversationRecord.createdAt);
  const updatedAt = asString(conversationRecord.updatedAt) || createdAt;
  const rawLanguage = asString(conversationRecord.language);
  if (!conversationId || !createdAt) {
    return failure('INVALID_RESPONSE', 'The assistant returned an unexpected response. No answer was saved.');
  }

  return {
    ok: true,
    conversation: {
      id: conversationId,
      title: displayText(conversationRecord.title) || 'New conversation',
      language: isSupportedLanguage(rawLanguage) ? rawLanguage : input.language,
      createdAt,
      updatedAt,
    },
    userMessage,
    assistantMessage,
    citations: mapCitations(data.citations),
  };
}

export async function updateConversationLanguageForUser(
  conversationId: string,
  language: string,
): Promise<{ ok: true } | ChatFailure> {
  const client = getSupabaseClient();
  if (!client) return failure('NOT_CONFIGURED', supabaseConfigError ?? 'Supabase is not configured.');
  if (!isSupportedLanguage(language)) return failure('INVALID_LANGUAGE', 'That language is not supported.');
  try {
    const { error } = await client
      .from('conversations')
      .update({ language, updated_at: new Date().toISOString() })
      .eq('id', conversationId);
    if (error) return failure('UPDATE_FAILED', 'Could not save the answer language. Try again.');
    return { ok: true };
  } catch {
    return failure('NETWORK_ERROR', 'Could not save the answer language. Check your connection.');
  }
}

export async function deleteConversationForUser(
  conversationId: string,
): Promise<{ ok: true } | ChatFailure> {
  const client = getSupabaseClient();
  if (!client) return failure('NOT_CONFIGURED', supabaseConfigError ?? 'Supabase is not configured.');
  try {
    const { error } = await client.from('conversations').delete().eq('id', conversationId);
    if (error) return failure('DELETE_FAILED', 'Could not delete the conversation. Try again.');
    return { ok: true };
  } catch {
    return failure('NETWORK_ERROR', 'Could not delete the conversation. Check your connection.');
  }
}

export function chatErrorMessage(result: ChatFailure): string {
  if (result.code === 'NO_SESSION' || result.code === 'NOT_CONFIGURED') {
    return result.message;
  }
  return result.message || 'The assistant could not answer right now. Try again.';
}
