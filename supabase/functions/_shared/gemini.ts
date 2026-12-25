// Shared Gemini REST client for BIS SmartAssist Edge Functions.
// The API key is read from server-side secrets only and is sent in the
// x-goog-api-key header. It is never logged, returned, or sent to the browser.
// No SDK dependency is needed; this uses the documented v1beta REST endpoints.

export const EMBEDDING_DIMENSIONS = 768;
export const DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-001';
export const DEFAULT_CHAT_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export type GeminiErrorCode =
  | 'GEMINI_NOT_CONFIGURED'
  | 'GEMINI_AUTH_FAILED'
  | 'GEMINI_RATE_LIMITED'
  | 'GEMINI_TIMEOUT'
  | 'GEMINI_UNAVAILABLE'
  | 'GEMINI_BAD_REQUEST'
  | 'GEMINI_BLOCKED'
  | 'GEMINI_EMPTY_RESPONSE'
  | 'GEMINI_INVALID_RESPONSE';

export class GeminiError extends Error {
  code: GeminiErrorCode;
  httpStatus: number | null;

  constructor(code: GeminiErrorCode, message: string, httpStatus: number | null = null) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export type GeminiFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface GeminiContent {
  role: 'user' | 'model';
  text: string;
}

export interface GeminiClientOptions {
  apiKey: string;
  embeddingModel?: string;
  chatModel?: string;
  endpointBase?: string;
  fetchImpl?: GeminiFetch;
  timeoutMs?: number;
}

export interface GeminiClient {
  isConfigured: boolean;
  embeddingModel: string;
  chatModel: string;
  embedQuery(text: string): Promise<number[]>;
  embedDocuments(texts: string[]): Promise<number[][]>;
  generateAnswer(input: {
    systemInstruction: string;
    contents: GeminiContent[];
    temperature?: number;
    maxOutputTokens?: number;
  }): Promise<string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateVector(value: unknown, label: string): number[] {
  if (!Array.isArray(value) || value.length !== EMBEDDING_DIMENSIONS) {
    throw new GeminiError('GEMINI_INVALID_RESPONSE', `The embedding service returned an invalid ${label}.`);
  }
  const out: number[] = [];
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isFinite(item)) {
      throw new GeminiError('GEMINI_INVALID_RESPONSE', `The embedding service returned an invalid ${label}.`);
    }
    out.push(item);
  }
  return out;
}

function extractEmbeddingValues(value: unknown, label: string): number[] {
  if (!isRecord(value)) {
    throw new GeminiError('GEMINI_INVALID_RESPONSE', `The embedding service returned an invalid ${label}.`);
  }
  // embedContent returns { embedding: { values } }. batchEmbedContents returns
  // entries shaped { values } directly. Accept both response shapes.
  const candidate = isRecord(value.embedding) ? value.embedding : value;
  return validateVector(candidate.values, label);
}

function mapHttpError(status: number): GeminiError {
  if (status === 429) {
    return new GeminiError('GEMINI_RATE_LIMITED', 'The AI service rate limit was reached. Try again shortly.', status);
  }
  if (status === 401 || status === 403) {
    return new GeminiError('GEMINI_AUTH_FAILED', 'The AI service credentials were rejected.', status);
  }
  if (status === 400 || status === 404) {
    return new GeminiError('GEMINI_BAD_REQUEST', 'The AI service rejected the request configuration.', status);
  }
  if (status >= 500) {
    return new GeminiError('GEMINI_UNAVAILABLE', 'The AI service is temporarily unavailable.', status);
  }
  return new GeminiError('GEMINI_UNAVAILABLE', 'The AI service request failed.', status);
}

export function createGeminiClient(options: GeminiClientOptions): GeminiClient {
  const apiKey = (options.apiKey ?? '').trim();
  const embeddingModel = (options.embeddingModel ?? DEFAULT_EMBEDDING_MODEL).trim() || DEFAULT_EMBEDDING_MODEL;
  const chatModel = (options.chatModel ?? DEFAULT_CHAT_MODEL).trim() || DEFAULT_CHAT_MODEL;
  const endpointBase = (options.endpointBase ?? GEMINI_API_BASE).replace(/\/+$/, '');
  const fetchImpl: GeminiFetch = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const timeoutMs = Math.min(60000, Math.max(2000, Math.round(options.timeoutMs ?? 20000)));

  async function postJson(path: string, body: unknown): Promise<unknown> {
    if (apiKey.length === 0) {
      throw new GeminiError('GEMINI_NOT_CONFIGURED', 'The AI service is not configured on the server.');
    }

    let response: Response;
    try {
      response = await fetchImpl(`${endpointBase}/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new GeminiError('GEMINI_TIMEOUT', 'The AI service timed out.');
      }
      throw new GeminiError('GEMINI_UNAVAILABLE', 'The AI service could not be reached.');
    }

    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new GeminiError('GEMINI_UNAVAILABLE', 'The AI service response could not be read.');
    }

    if (!response.ok) {
      throw mapHttpError(response.status);
    }

    try {
      return JSON.parse(text);
    } catch {
      throw new GeminiError('GEMINI_INVALID_RESPONSE', 'The AI service returned an unexpected response.');
    }
  }

  return {
    isConfigured: apiKey.length > 0,
    embeddingModel,
    chatModel,

    async embedQuery(text: string): Promise<number[]> {
      const payload = await postJson(
        `models/${embeddingModel}:embedContent`,
        {
          model: `models/${embeddingModel}`,
          content: { parts: [{ text }] },
          taskType: 'RETRIEVAL_QUERY',
          outputDimensionality: EMBEDDING_DIMENSIONS,
        },
      );
      return extractEmbeddingValues(payload, 'query embedding');
    },

    async embedDocuments(texts: string[]): Promise<number[][]> {
      if (texts.length === 0) return [];
      const payload = await postJson(
        `models/${embeddingModel}:batchEmbedContents`,
        {
          requests: texts.map((text) => ({
            model: `models/${embeddingModel}`,
            content: { parts: [{ text }] },
            taskType: 'RETRIEVAL_DOCUMENT',
            outputDimensionality: EMBEDDING_DIMENSIONS,
          })),
        },
      );
      if (!isRecord(payload) || !Array.isArray(payload.embeddings)) {
        throw new GeminiError('GEMINI_INVALID_RESPONSE', 'The embedding service returned an unexpected response.');
      }
      if (payload.embeddings.length !== texts.length) {
        throw new GeminiError('GEMINI_INVALID_RESPONSE', 'The embedding service returned the wrong number of vectors.');
      }
      return payload.embeddings.map((item, index) =>
        extractEmbeddingValues(item, `document embedding ${index + 1}`),
      );
    },

    async generateAnswer(input): Promise<string> {
      const payload = await postJson(
        `models/${chatModel}:generateContent`,
        {
          systemInstruction: { parts: [{ text: input.systemInstruction }] },
          contents: input.contents.map((content) => ({
            role: content.role,
            parts: [{ text: content.text }],
          })),
          generationConfig: {
            temperature: input.temperature ?? 0.2,
            topP: 0.8,
            maxOutputTokens: input.maxOutputTokens ?? 1024,
          },
        },
      );

      if (!isRecord(payload)) {
        throw new GeminiError('GEMINI_INVALID_RESPONSE', 'The AI service returned an unexpected response.');
      }
      if (isRecord(payload.promptFeedback) && typeof payload.promptFeedback.blockReason === 'string') {
        throw new GeminiError('GEMINI_BLOCKED', 'The AI service did not return an answer for this question.');
      }
      if (!Array.isArray(payload.candidates) || payload.candidates.length === 0) {
        throw new GeminiError('GEMINI_EMPTY_RESPONSE', 'The AI service returned no answer.');
      }
      if (!Array.isArray(payload.candidates) || payload.candidates.length === 0) {
        throw new GeminiError('GEMINI_EMPTY_RESPONSE', 'The AI service returned no answer.');
      }
      const first = payload.candidates[0];
      if (!isRecord(first)) {
        throw new GeminiError('GEMINI_INVALID_RESPONSE', 'The AI service returned an unexpected response.');
      }
      if (
        first.finishReason === 'SAFETY' ||
        first.finishReason === 'PROHIBITED_CONTENT' ||
        first.finishReason === 'BLOCKLIST' ||
        first.finishReason === 'SPII'
      ) {
        throw new GeminiError('GEMINI_BLOCKED', 'The AI service did not return an answer for this question.');
      }
      if (!isRecord(first.content) || !Array.isArray(first.content.parts)) {
        throw new GeminiError('GEMINI_EMPTY_RESPONSE', 'The AI service returned no answer.');
      }
      const text = first.content.parts
        .map((part) => (isRecord(part) && typeof part.text === 'string' ? part.text : ''))
        .join('')
        .trim();
      if (text.length === 0) {
        throw new GeminiError('GEMINI_EMPTY_RESPONSE', 'The AI service returned no answer.');
      }
      return text;
    },
  };
}
