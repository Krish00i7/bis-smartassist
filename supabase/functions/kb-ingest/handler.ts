import type { JsonObject, KbIngestDeps, LogError } from './types.ts';
import { processRun } from './worker.ts';
import { isPlainObject, isValidUuid } from './validation.ts';

const MAX_REQUEST_BYTES = 8192;

function errorBody(code: string, message: string): JsonObject {
  return { ok: false, error: { code, message } };
}

function okBody(data: JsonObject): JsonObject {
  return { ok: true, data };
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

function safeErrorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

export function createKbIngestHandler(deps: KbIngestDeps): (req: Request) => Promise<Response> {
  const logError: LogError = deps.logError;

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

    if (deps.ingestEnabled !== true) {
      return respondJson(503, errorBody('INGEST_DISABLED', 'Ingestion is disabled. No page was fetched.'));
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

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return respondJson(400, errorBody('INVALID_JSON', 'The request body is not valid JSON.'));
    }
    if (!isPlainObject(parsed)) {
      return respondJson(400, errorBody('INVALID_REQUEST', 'The request body must be a JSON object.'));
    }
    const keys = Object.keys(parsed);
    if (keys.length !== 1 || keys[0] !== 'run_id' || !isValidUuid(parsed.run_id)) {
      return respondJson(400, errorBody('INVALID_PAYLOAD', 'The request must contain only a valid run_id.'));
    }
    const runId = parsed.run_id;

    let run;
    try {
      run = await deps.store.getRun(runId);
    } catch (error) {
      logError({ event: 'kb_ingest_handler_run_lookup_failed', error_name: safeErrorName(error) });
      return respondJson(500, errorBody('INTERNAL_ERROR', 'The run could not be checked.'));
    }
    if (!run) {
      return respondJson(404, errorBody('RUN_NOT_FOUND', 'The ingestion run was not found.'));
    }
    if (run.status !== 'queued') {
      return respondJson(409, errorBody('RUN_NOT_QUEUED', 'The ingestion run is not queued.'));
    }

    try {
      deps.schedule(() =>
        processRun(runId, deps).catch((error) => {
          logError({
            event: 'kb_ingest_background_failed',
            run_id: runId,
            error_name: safeErrorName(error),
          });
        }),
      );
    } catch (error) {
      logError({ event: 'kb_ingest_schedule_failed', run_id: runId, error_name: safeErrorName(error) });
      return respondJson(503, errorBody('WORKER_UNAVAILABLE', 'The ingestion worker could not start.'));
    }

    return respondJson(202, okBody({ accepted: true, run_id: runId }));
  };
}
