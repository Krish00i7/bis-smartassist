import { GeminiError } from '../_shared/gemini.ts';
import { ChatError, answerQuestion } from './rag.ts';
import { ChatStoreError } from './store-supabase.ts';
import type { JsonObject, KbChatDeps } from './types.ts';
import { isPlainObject, parseChatRequestBody } from './validation.ts';

const MAX_BODY_BYTES = 24576;

function normalizeOrigin(origin: string): string | null {
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password || url.search || url.hash) return null;
    if (url.origin === origin.replace(/\/$/, '')) return url.origin;
    return null;
  } catch {
    return null;
  }
}

function corsHeadersFor(
  requestOrigin: string | null,
  allowedOrigins: string[],
): Record<string, string> | null {
  if (requestOrigin === null) return {};
  const normalized = normalizeOrigin(requestOrigin);
  if (!normalized || !allowedOrigins.includes(normalized)) return null;
  return {
    'Access-Control-Allow-Origin': normalized,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Max-Age': '600',
  };
}

function respondJson(status: number, body: JsonObject, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function errorBody(code: string, message: string): JsonObject {
  return { ok: false, error: { code, message } };
}

function okBody(data: JsonObject): JsonObject {
  return { ok: true, data };
}

function extractBearerToken(header: string | null): string | null {
  if (header === null) return null;
  const trimmed = header.trim();
  if (trimmed.length === 0 || trimmed.length > 8200) return null;
  const match = /^Bearer ([^\s]+)$/i.exec(trimmed);
  return match ? (match[1] ?? null) : null;
}

function safeErrorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

function geminiFailure(error: GeminiError): { status: number; code: string; message: string } {
  switch (error.code) {
    case 'GEMINI_NOT_CONFIGURED':
    case 'GEMINI_AUTH_FAILED':
      return {
        status: 503,
        code: 'AI_NOT_CONFIGURED',
        message: 'The AI service is not configured on the server. Ask the administrator to set GEMINI_API_KEY.',
      };
    case 'GEMINI_RATE_LIMITED':
      return {
        status: 429,
        code: 'AI_RATE_LIMITED',
        message: 'The AI service is busy right now. Wait a moment and try again.',
      };
    case 'GEMINI_TIMEOUT':
      return {
        status: 504,
        code: 'AI_TIMEOUT',
        message: 'The AI service timed out. Try again.',
      };
    case 'GEMINI_BLOCKED':
      return {
        status: 502,
        code: 'AI_NO_ANSWER',
        message: 'The AI service did not return an answer for this question.',
      };
    case 'GEMINI_BAD_REQUEST':
      return {
        status: 503,
        code: 'AI_CONFIGURATION_ERROR',
        message: 'The AI service configuration was rejected. Ask the administrator to check the model names.',
      };
    default:
      return {
        status: 503,
        code: 'AI_UNAVAILABLE',
        message: 'The AI service is temporarily unavailable. Try again later.',
      };
  }
}

export function createKbChatHandler(deps: KbChatDeps): (req: Request) => Promise<Response> {
  const allowedOrigins = deps.allowedOrigins
    .map((origin) => normalizeOrigin(origin))
    .filter((origin): origin is string => origin !== null);

  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('origin');
    const cors = corsHeadersFor(origin, allowedOrigins);

    if (req.method === 'OPTIONS') {
      if (cors === null) {
        return respondJson(403, errorBody('ORIGIN_NOT_ALLOWED', 'This browser origin is not allowed.'), {});
      }
      return new Response(null, { status: 204, headers: cors });
    }
    if (cors === null) {
      return respondJson(403, errorBody('ORIGIN_NOT_ALLOWED', 'This browser origin is not allowed.'), {});
    }
    if (req.method !== 'POST') {
      return respondJson(
        405,
        errorBody('METHOD_NOT_ALLOWED', 'Use POST for this function.'),
        { ...cors, Allow: 'POST, OPTIONS' },
      );
    }

    // Authentication happens before the body is read or the database is used.
    const token = extractBearerToken(req.headers.get('authorization'));
    if (!token) {
      return respondJson(401, errorBody('UNAUTHENTICATED', 'A valid user access token is required.'), cors);
    }

    let verified: { userId: string } | null;
    try {
      verified = await deps.verifyAccessToken(token);
    } catch (error) {
      deps.logError({ event: 'kb_chat_auth_unavailable', error_name: safeErrorName(error) });
      return respondJson(503, errorBody('AUTH_UNAVAILABLE', 'The access token could not be checked. Try again later.'), cors);
    }
    if (!verified || typeof verified.userId !== 'string' || verified.userId.length === 0) {
      return respondJson(401, errorBody('INVALID_TOKEN', 'The access token is not valid.'), cors);
    }

    try {
      const contentType = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (contentType !== 'application/json') {
        return respondJson(415, errorBody('UNSUPPORTED_MEDIA_TYPE', 'Send the request as application/json.'), cors);
      }
      const declaredLength = Number(req.headers.get('content-length') ?? '0');
      if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
        return respondJson(413, errorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'), cors);
      }

      let rawBody: string;
      try {
        rawBody = await req.text();
      } catch {
        return respondJson(400, errorBody('INVALID_JSON', 'The request body could not be read.'), cors);
      }
      if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
        return respondJson(413, errorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'), cors);
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        return respondJson(400, errorBody('INVALID_JSON', 'The request body is not valid JSON.'), cors);
      }
      if (!isPlainObject(parsed)) {
        return respondJson(400, errorBody('INVALID_REQUEST', 'The request body must be a JSON object.'), cors);
      }

      const body = parseChatRequestBody(parsed);
      if (!body.ok) {
        return respondJson(400, errorBody(body.code, body.message), cors);
      }

      const result = await answerQuestion(deps, {
        userId: verified.userId,
        conversationId: body.value.conversationId,
        standardId: body.value.standardId,
        message: body.value.message,
        language: body.value.language,
        guidanceContext: body.value.guidanceContext,
      });

      return respondJson(200, okBody(result as unknown as JsonObject), cors);
    } catch (error) {
      if (error instanceof ChatError) {
        return respondJson(error.status, errorBody(error.code, error.message), cors);
      }
      if (error instanceof GeminiError) {
        deps.logError({ event: 'kb_chat_gemini_error', code: error.code, http_status: error.httpStatus });
        const mapped = geminiFailure(error);
        return respondJson(mapped.status, errorBody(mapped.code, mapped.message), cors);
      }
      if (error instanceof ChatStoreError) {
        deps.logError({
          event: 'kb_chat_db_error',
          operation: error.operation,
          pg_code: error.pgCode,
          error_name: error.name,
        });
        return respondJson(500, errorBody('INTERNAL_ERROR', 'The chat request could not be completed.'), cors);
      }
      deps.logError({ event: 'kb_chat_unexpected_error', error_name: safeErrorName(error) });
      return respondJson(500, errorBody('INTERNAL_ERROR', 'The chat request could not be completed.'), cors);
    }
  };
}
