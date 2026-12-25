import { ApiError, StoreError, ValidationError } from './errors.ts';
import type { JsonObject, KbAdminDeps } from './types.ts';
import {
  auditRejectedEnvelope,
  dispatchAction,
  isAuditedAction,
  isKnownAction,
  isWriteAction,
} from './operations.ts';
import type { OperationContext } from './operations.ts';
import { isPlainObject } from './validation.ts';

const MAX_BODY_BYTES = 32768;

function normalizeOrigin(origin: string): string | null {
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password || url.search || url.hash) return null;
    if (url.origin + '/' === origin + '/' || url.origin === origin.replace(/\/$/, '')) {
      return url.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function parseWriteEnabledFlag(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().toLowerCase() === 'true';
}

export function parseAllowedOrigins(value: string): string[] {
  const out: string[] = [];
  for (const part of value.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const normalized = normalizeOrigin(trimmed);
    if (normalized && !out.includes(normalized)) out.push(normalized);
  }
  return out;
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

function respondJson(
  status: number,
  body: JsonObject,
  cors: Record<string, string>,
): Response {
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

function errorBody(
  code: string,
  message: string,
  details?: Record<string, unknown>,
): JsonObject {
  const error: JsonObject = { code, message };
  if (details !== undefined) error.details = details;
  return { ok: false, error };
}

function okBody(data: unknown): JsonObject {
  return { ok: true, data: data as JsonObject };
}

function extractBearerToken(header: string | null): string | null {
  if (header === null) return null;
  const trimmed = header.trim();
  if (trimmed.length === 0 || trimmed.length > 8200) return null;
  const match = /^Bearer ([^\s]+)$/i.exec(trimmed);
  if (!match) return null;
  return match[1] ?? null;
}

function safeErrorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

function mapStoreError(error: StoreError): { status: number; code: string; message: string } {
  if (error.pgCode === '23505') {
    return { status: 409, code: 'CONFLICT', message: 'The change conflicts with existing data.' };
  }
  if (error.pgCode === '23503') {
    return { status: 409, code: 'CONFLICT', message: 'A related record is missing or still in use.' };
  }
  if (error.pgCode === '23514' || error.pgCode === '23502') {
    return {
      status: 422,
      code: 'CONSTRAINT_VIOLATION',
      message: 'The data does not meet a database rule.',
    };
  }
  if (error.pgCode === '22023') {
    return { status: 400, code: 'INVALID_INPUT', message: 'The request contains an invalid value.' };
  }
  if (error.pgCode === '22P02') {
    return { status: 400, code: 'INVALID_INPUT', message: 'The request contains an invalid value.' };
  }
  if (error.pgCode === '42501') {
    return { status: 403, code: 'FORBIDDEN', message: 'Administrator access is required.' };
  }
  return { status: 500, code: 'INTERNAL_ERROR', message: 'The request could not be completed.' };
}

export function createKbAdminHandler(
  deps: KbAdminDeps,
): (req: Request) => Promise<Response> {
  const allowedOrigins = deps.allowedOrigins.map((origin) => normalizeOrigin(origin)).filter(
    (origin): origin is string => origin !== null,
  );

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

    // Authentication and authorization happen before the body is read.
    const token = extractBearerToken(req.headers.get('authorization'));
    if (!token) {
      return respondJson(
        401,
        errorBody('UNAUTHENTICATED', 'A valid user access token is required.'),
        cors,
      );
    }

    let verified: { userId: string } | null;
    try {
      verified = await deps.verifyAccessToken(token);
    } catch (error) {
      deps.logError({ event: 'kb_admin_auth_unavailable', error_name: safeErrorName(error) });
      return respondJson(
        503,
        errorBody('AUTH_UNAVAILABLE', 'The access token could not be checked. Try again later.'),
        cors,
      );
    }
    if (!verified || typeof verified.userId !== 'string' || verified.userId.length === 0) {
      return respondJson(401, errorBody('INVALID_TOKEN', 'The access token is not valid.'), cors);
    }

    let roleRow;
    try {
      roleRow = await deps.store.getProfileRole(verified.userId);
    } catch (error) {
      deps.logError({
        event: 'kb_admin_role_lookup_failed',
        pg_code: error instanceof StoreError ? error.pgCode : null,
        error_name: safeErrorName(error),
      });
      return respondJson(
        500,
        errorBody('AUTHORIZATION_CHECK_FAILED', 'The account role could not be checked.'),
        cors,
      );
    }
    if (
      roleRow === null ||
      typeof roleRow.role !== 'string' ||
      roleRow.role.trim().toLowerCase() !== 'admin'
    ) {
      return respondJson(403, errorBody('FORBIDDEN', 'Administrator access is required.'), cors);
    }

    const ctx: OperationContext = {
      actorId: verified.userId,
      store: deps.store,
      now: deps.now,
      logError: deps.logError,
      dispatchIngest: deps.dispatchIngest,
      dispatchEmbed: deps.dispatchEmbed,
      ingestEnabled: deps.ingestEnabled === true,
    };

    try {
      const contentType = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (contentType !== 'application/json') {
        return respondJson(
          415,
          errorBody('UNSUPPORTED_MEDIA_TYPE', 'Send the request as application/json.'),
          cors,
        );
      }
      const declaredLength = Number(req.headers.get('content-length') ?? '0');
      if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
        return respondJson(
          413,
          errorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'),
          cors,
        );
      }

      const rawBody = await req.text();
      if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
        return respondJson(
          413,
          errorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'),
          cors,
        );
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        return respondJson(400, errorBody('INVALID_JSON', 'The request body is not valid JSON.'), cors);
      }
      if (!isPlainObject(parsed)) {
        return respondJson(
          400,
          errorBody('INVALID_REQUEST', 'The request body must be a JSON object with action and payload.'),
          cors,
        );
      }

      const rawAction = parsed.action;
      if (typeof rawAction !== 'string' || rawAction.length === 0 || rawAction.length > 80) {
        return respondJson(
          400,
          errorBody('INVALID_REQUEST', 'The request must include a valid action.'),
          cors,
        );
      }
      if (!isKnownAction(rawAction)) {
        return respondJson(400, errorBody('UNKNOWN_ACTION', 'The requested action is not supported.'), cors);
      }
      if (isWriteAction(rawAction) && deps.writesEnabled !== true) {
        return respondJson(
          403,
          errorBody('WRITES_DISABLED', 'Write operations are disabled on this function.'),
          cors,
        );
      }

      const keys = Object.keys(parsed);
      const payloadPresent = Object.prototype.hasOwnProperty.call(parsed, 'payload');
      if (
        keys.length !== 2 ||
        keys.some((key) => key !== 'action' && key !== 'payload') ||
        !payloadPresent ||
        !isPlainObject(parsed.payload)
      ) {
        if (isAuditedAction(rawAction)) {
          await auditRejectedEnvelope(rawAction, parsed.payload, ctx);
        }
        return respondJson(
          400,
          errorBody('INVALID_PAYLOAD', 'The request body must contain only action and a payload object.'),
          cors,
        );
      }

      const result = await dispatchAction(rawAction, parsed.payload, ctx);
      return respondJson(200, okBody(result), cors);
    } catch (error) {
      if (error instanceof ApiError) {
        return respondJson(
          error.status,
          errorBody(error.code, error.message, error.details),
          cors,
        );
      }
      if (error instanceof ValidationError) {
        return respondJson(
          400,
          errorBody('INVALID_PAYLOAD', 'The request payload is invalid.', { issues: error.issues }),
          cors,
        );
      }
      if (error instanceof StoreError) {
        deps.logError({
          event: 'kb_admin_db_error',
          operation: error.operation,
          pg_code: error.pgCode,
          error_name: error.name,
        });
        const mapped = mapStoreError(error);
        return respondJson(mapped.status, errorBody(mapped.code, mapped.message), cors);
      }
      deps.logError({ event: 'kb_admin_unexpected_error', error_name: safeErrorName(error) });
      return respondJson(
        500,
        errorBody('INTERNAL_ERROR', 'The request could not be completed.'),
        cors,
      );
    }
  };
}
