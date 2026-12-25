import { GeminiError } from '../_shared/gemini.ts';
import { EmbedStoreError } from './store-supabase.ts';
import type { JsonObject, KbEmbedDeps } from './types.ts';
import { embedPendingChunks } from './worker.ts';

const MAX_REQUEST_BYTES = 4096;

export function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) return false;
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  let diff = aBytes.length ^ bBytes.length;
  const length = Math.max(aBytes.length, bBytes.length);
  for (let i = 0; i < length; i += 1) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function respondJson(status: number, body: JsonObject): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function createKbEmbedHandler(deps: KbEmbedDeps): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') {
      return respondJson(405, errorBody('METHOD_NOT_ALLOWED', 'Use POST for this function.'));
    }

    // Shared-secret check runs before the body is read or the database is used.
    const providedSecret = req.headers.get('x-kb-worker-secret');
    if (
      typeof deps.workerSecret !== 'string' ||
      deps.workerSecret.length === 0 ||
      providedSecret === null ||
      !constantTimeEqual(providedSecret, deps.workerSecret)
    ) {
      return respondJson(401, errorBody('UNAUTHENTICATED', 'A valid worker secret is required.'));
    }

    if (!deps.gemini.isConfigured) {
      return respondJson(
        503,
        errorBody('AI_NOT_CONFIGURED', 'The AI service is not configured on the server. Set GEMINI_API_KEY.'),
      );
    }

    const contentType = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/json') {
      return respondJson(415, errorBody('UNSUPPORTED_MEDIA_TYPE', 'Send the request as application/json.'));
    }
    const declaredLength = Number(req.headers.get('content-length') ?? '0');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
      return respondJson(413, errorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'));
    }

    let rawBody: string;
    try {
      rawBody = await req.text();
    } catch {
      return respondJson(400, errorBody('INVALID_JSON', 'The request body could not be read.'));
    }
    if (new TextEncoder().encode(rawBody).length > MAX_REQUEST_BYTES) {
      return respondJson(413, errorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'));
    }

    let parsed: unknown = {};
    if (rawBody.trim().length > 0) {
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        return respondJson(400, errorBody('INVALID_JSON', 'The request body is not valid JSON.'));
      }
    }
    if (!isPlainObject(parsed)) {
      return respondJson(400, errorBody('INVALID_REQUEST', 'The request body must be a JSON object.'));
    }
    const keys = Object.keys(parsed);
    if (keys.some((key) => key !== 'limit')) {
      return respondJson(400, errorBody('INVALID_PAYLOAD', 'The request contains an unsupported field.'));
    }
    let limit: number | undefined;
    if (Object.prototype.hasOwnProperty.call(parsed, 'limit')) {
      if (
        typeof parsed.limit !== 'number' ||
        !Number.isInteger(parsed.limit) ||
        parsed.limit < 1 ||
        parsed.limit > 200
      ) {
        return respondJson(400, errorBody('INVALID_PAYLOAD', 'limit must be an integer from 1 to 200.'));
      }
      limit = parsed.limit;
    }

    try {
      const result = await embedPendingChunks(deps, { limit });
      return respondJson(200, okBody(result as unknown as JsonObject));
    } catch (error) {
      if (error instanceof EmbedStoreError) {
        deps.logError({
          event: 'kb_embed_db_error',
          operation: error.operation,
          pg_code: error.pgCode,
          error_name: error.name,
        });
        return respondJson(500, errorBody('INTERNAL_ERROR', 'The embedding request could not be completed.'));
      }
      if (error instanceof GeminiError) {
        deps.logError({ event: 'kb_embed_gemini_error', code: error.code, http_status: error.httpStatus });
        return respondJson(503, errorBody(error.code, 'The AI service could not complete the embeddings.'));
      }
      deps.logError({
        event: 'kb_embed_unexpected_error',
        error_name: error instanceof Error ? error.name : 'unknown',
      });
      return respondJson(500, errorBody('INTERNAL_ERROR', 'The embedding request could not be completed.'));
    }
  };
}
