/**
 * kb-guidance Edge Function handler (Milestone 10, Phase 10.1).
 *
 * Browser-facing, stateless AI product understanding. The function validates
 * the user access token, checks the allowed origin, limits request size and
 * rate, caches duplicate requests briefly, and validates all AI output
 * server-side. Gemini credentials stay on the server.
 *
 * Backward compatibility: the existing frontend does not call this function. If
 * it is unavailable, the frontend uses its built-in product understanding and
 * the manual wizard continues to work.
 */

import { GeminiError } from '../_shared/gemini.ts';
import {
  cleanProductDescription,
  isProductCategoryId,
  MAX_PRODUCT_DESCRIPTION_LENGTH,
  type ProductCategoryId,
  type ProductProfile,
} from '../../../src/lib/icge/productProfile.ts';
import { GuidanceAiError, analyzeProductWithAi, type GuidanceAiDeps } from './analyze.ts';

export type JsonObject = Record<string, unknown>;

export interface GuidanceHandlerDeps extends GuidanceAiDeps {
  verifyAccessToken: (token: string) => Promise<{ userId: string } | null>;
  allowedOrigins: string[];
  now?: () => number;
  rateLimit?: { maxRequests: number; windowMs: number };
  cacheTtlMs?: number;
}

const MAX_BODY_BYTES = 8192;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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

function corsHeadersFor(requestOrigin: string | null, allowedOrigins: string[]): Record<string, string> | null {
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

function geminiFailure(error: GeminiError): { status: number; code: string; message: string } {
  switch (error.code) {
    case 'GEMINI_NOT_CONFIGURED':
    case 'GEMINI_AUTH_FAILED':
      return {
        status: 503,
        code: 'AI_NOT_CONFIGURED',
        message: 'AI product understanding is not configured on the server. The manual wizard still works.',
      };
    case 'GEMINI_RATE_LIMITED':
      return { status: 429, code: 'AI_RATE_LIMITED', message: 'The AI service is busy right now. Try again or continue manually.' };
    case 'GEMINI_TIMEOUT':
      return { status: 504, code: 'AI_TIMEOUT', message: 'AI product understanding timed out. Try again or continue manually.' };
    case 'GEMINI_BLOCKED':
      return { status: 502, code: 'AI_NO_ANSWER', message: 'The AI service did not analyse this description. Continue manually.' };
    case 'GEMINI_BAD_REQUEST':
      return { status: 503, code: 'AI_CONFIGURATION_ERROR', message: 'The AI service configuration was rejected.' };
    default:
      return { status: 503, code: 'AI_UNAVAILABLE', message: 'AI product understanding is unavailable. Continue manually.' };
  }
}

function hashKey(userId: string, description: string, category: ProductCategoryId | null): string {
  const input = `${description}|${category ?? ''}`;
  let hash = 5381;
  for (let index = 0; index < input.length; index += 1) {
    hash = ((hash << 5) + hash + input.charCodeAt(index)) >>> 0;
  }
  return `${userId}:${hash.toString(36)}`;
}

interface CacheEntry {
  profile: ProductProfile;
  expiresAt: number;
}

export function createKbGuidanceHandler(deps: GuidanceHandlerDeps): (req: Request) => Promise<Response> {
  const allowedOrigins = deps.allowedOrigins
    .map((origin) => normalizeOrigin(origin))
    .filter((origin): origin is string => origin !== null);
  const now = deps.now ?? (() => Date.now());
  const rateLimit = deps.rateLimit ?? { maxRequests: 12, windowMs: 60_000 };
  const cacheTtlMs = Math.min(30 * 60_000, Math.max(0, deps.cacheTtlMs ?? 5 * 60_000));
  const rateBuckets = new Map<string, number[]>();
  const cache = new Map<string, CacheEntry>();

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
      return respondJson(405, errorBody('METHOD_NOT_ALLOWED', 'Use POST for this function.'), {
        ...cors,
        Allow: 'POST, OPTIONS',
      });
    }

    const token = extractBearerToken(req.headers.get('authorization'));
    if (!token) {
      return respondJson(401, errorBody('UNAUTHENTICATED', 'A valid user access token is required.'), cors);
    }
    let verified: { userId: string } | null;
    try {
      verified = await deps.verifyAccessToken(token);
    } catch {
      deps.logError({ event: 'kb_guidance_auth_unavailable' });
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
      for (const key of Object.keys(parsed)) {
        if (key !== 'action' && key !== 'product_description' && key !== 'selected_category') {
          return respondJson(400, errorBody('INVALID_PAYLOAD', 'The request contains an unsupported field.'), cors);
        }
      }
      if (parsed.action !== 'analyze') {
        return respondJson(400, errorBody('INVALID_PAYLOAD', 'action must be analyze.'), cors);
      }
      if (typeof parsed.product_description !== 'string') {
        return respondJson(400, errorBody('INVALID_PAYLOAD', 'product_description is required.'), cors);
      }
      const description = cleanProductDescription(parsed.product_description);
      if (description.length < 2) {
        return respondJson(400, errorBody('INVALID_PAYLOAD', 'product_description must have at least 2 characters.'), cors);
      }
      if (parsed.product_description.length > MAX_PRODUCT_DESCRIPTION_LENGTH + 50) {
        return respondJson(400, errorBody('INVALID_PAYLOAD', 'product_description is too long.'), cors);
      }
      let selectedCategory: ProductCategoryId | null = null;
      if (parsed.selected_category !== undefined && parsed.selected_category !== null) {
        if (!isProductCategoryId(parsed.selected_category)) {
          return respondJson(400, errorBody('INVALID_PAYLOAD', 'selected_category is not supported.'), cors);
        }
        selectedCategory = parsed.selected_category;
      }

      const current = now();
      const bucket = (rateBuckets.get(verified.userId) ?? []).filter((time) => current - time < rateLimit.windowMs);
      if (bucket.length >= rateLimit.maxRequests) {
        rateBuckets.set(verified.userId, bucket);
        return respondJson(429, errorBody('RATE_LIMITED', 'Too many product analyses. Wait a moment and try again.'), cors);
      }
      bucket.push(current);
      rateBuckets.set(verified.userId, bucket);

      const key = hashKey(verified.userId, description, selectedCategory);
      const cached = cache.get(key);
      if (cacheTtlMs > 0 && cached && cached.expiresAt > current) {
        return respondJson(200, okBody({ profile: cached.profile as unknown as JsonObject, cached: true }), cors);
      }

      const profile = await analyzeProductWithAi(deps, { description, selectedCategory });
      if (cacheTtlMs > 0) {
        if (cache.size >= 200) {
          const oldest = cache.keys().next().value;
          if (typeof oldest === 'string') cache.delete(oldest);
        }
        cache.set(key, { profile, expiresAt: current + cacheTtlMs });
      }
      return respondJson(200, okBody({ profile: profile as unknown as JsonObject, cached: false }), cors);
    } catch (error) {
      if (error instanceof GuidanceAiError) {
        deps.logError({ event: 'kb_guidance_ai_error', code: error.code });
        return respondJson(error.status, errorBody(error.code, error.message), cors);
      }
      if (error instanceof GeminiError) {
        deps.logError({ event: 'kb_guidance_gemini_error', code: error.code, http_status: error.httpStatus });
        const mapped = geminiFailure(error);
        return respondJson(mapped.status, errorBody(mapped.code, mapped.message), cors);
      }
      deps.logError({ event: 'kb_guidance_unexpected_error', error_name: error instanceof Error ? error.name : 'unknown' });
      return respondJson(500, errorBody('INTERNAL_ERROR', 'The product analysis request could not be completed.'), cors);
    }
  };
}
