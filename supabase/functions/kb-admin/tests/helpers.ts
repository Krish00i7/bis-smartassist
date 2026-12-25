import { createKbAdminHandler } from '../handler.ts';
import type { KbAdminDeps, JsonObject } from '../types.ts';
import { FakeKbStore } from './fake-store.ts';

export const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
export const USER_ID = '22222222-2222-4222-8222-222222222222';
export const NO_PROFILE_ID = '33333333-3333-4333-8333-333333333333';
export const ALLOWED_ORIGIN = 'https://preview.example.test';
export const FIXED_NOW = '2026-12-20T09:30:00.000Z';

export interface HarnessOptions {
  allowedOrigins?: string[];
  profileRole?: unknown;
  nowIso?: string;
  writesEnabled?: boolean;
  ingestEnabled?: boolean;
  dispatchResult?: { ok: boolean; code?: string };
  embedDispatchResult?: { ok: boolean; code?: string; data?: Record<string, unknown> };
}

export interface Harness {
  store: FakeKbStore;
  handler: (req: Request) => Promise<Response>;
  logs: JsonObject[];
  authCalls: string[];
  dispatches: string[];
  embedDispatches: Array<number | undefined>;
  setRole: (userId: string, role: unknown) => void;
}

export function makeHarness(options: HarnessOptions = {}): Harness {
  const store = new FakeKbStore();
  store.profiles.set(ADMIN_ID, { role: options.profileRole ?? 'admin' });
  store.profiles.set(USER_ID, { role: 'user' });
  const logs: JsonObject[] = [];
  const authCalls: string[] = [];
  const dispatches: string[] = [];
  const embedDispatches: Array<number | undefined> = [];
  const deps: KbAdminDeps = {
    store,
    allowedOrigins: options.allowedOrigins ?? [ALLOWED_ORIGIN],
    writesEnabled: options.writesEnabled ?? true,
    ingestEnabled: options.ingestEnabled ?? true,
    verifyAccessToken: async (token: string) => {
      authCalls.push(token);
      if (token === 'admin-token') return { userId: ADMIN_ID };
      if (token === 'user-token' || token === 'metadata-admin-token') return { userId: USER_ID };
      if (token === 'noprofile-token') return { userId: NO_PROFILE_ID };
      if (token === 'throw-token') throw new Error('auth service unavailable');
      return null;
    },
    dispatchIngest: async (runId: string) => {
      dispatches.push(runId);
      return options.dispatchResult ?? { ok: true };
    },
    dispatchEmbed: async (limit?: number) => {
      embedDispatches.push(limit);
      return options.embedDispatchResult ?? { ok: true, data: { found: 0, embedded: 0, failed: 0, has_more: false } };
    },
    now: () => new Date(options.nowIso ?? FIXED_NOW),
    logError: (event) => {
      logs.push(event);
    },
  };
  store.logs = logs;
  return {
    store,
    handler: createKbAdminHandler(deps),
    logs,
    authCalls,
    dispatches,
    embedDispatches,
    setRole: (userId, role) => {
      store.profiles.set(userId, { role });
    },
  };
}

export function sourceUpdatedAt(harness: Harness, sourceId: string): string {
  const row = harness.store.sources.get(sourceId);
  if (!row) throw new Error('source not found: ' + sourceId);
  return row.updated_at;
}

export function pathUpdatedAt(harness: Harness, pathId: string): string {
  const row = harness.store.paths.get(pathId);
  if (!row) throw new Error('path not found: ' + pathId);
  return row.updated_at;
}

export interface CallOptions {
  token?: string | null;
  body?: unknown;
  rawBody?: string;
  method?: string;
  origin?: string | null;
  contentType?: string | null;
}

export interface CallResult {
  status: number;
  headers: Headers;
  body: Record<string, unknown>;
  text: string;
}

export async function call(handler: (req: Request) => Promise<Response>, options: CallOptions = {}): Promise<CallResult> {
  const headers = new Headers();
  const method = options.method ?? 'POST';
  if (options.token !== undefined && options.token !== null) {
    headers.set('authorization', 'Bearer ' + options.token);
  } else if (options.token === undefined && method !== 'OPTIONS') {
    headers.set('authorization', 'Bearer admin-token');
  }
  const contentType = options.contentType === undefined ? 'application/json' : options.contentType;
  if (contentType !== null) headers.set('content-type', contentType);
  if (options.origin !== undefined && options.origin !== null) headers.set('origin', options.origin);
  let body: string | undefined;
  if (method !== 'GET' && method !== 'OPTIONS' && method !== 'HEAD') {
    body = options.rawBody !== undefined ? options.rawBody : JSON.stringify(options.body ?? {});
  }
  const req = new Request('https://functions.example.test/kb-admin', { method, headers, body });
  const res = await handler(req);
  const text = method === 'OPTIONS' ? '' : await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }
  return { status: res.status, headers: res.headers, body: parsed, text };
}

export function issueList(body: Record<string, unknown>): Array<{ field: string; code: string }> {
  const error = body.error as Record<string, unknown> | undefined;
  const details = error?.details as Record<string, unknown> | undefined;
  return (details?.issues as Array<{ field: string; code: string }> | undefined) ?? [];
}

export async function createSource(
  harness: Harness,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const res = await call(harness.handler, {
    body: {
      action: 'sources.create',
      payload: {
        name: 'BIS Product Overview',
        attribution_name: 'Bureau of Indian Standards',
        attribution_text: 'Public BIS product overview pages, manually approved for collection.',
        terms_url: 'https://www.bis.gov.in/terms',
        ...overrides,
      },
    },
  });
  if (res.status !== 200) throw new Error('createSource failed: ' + res.status + ' ' + res.text);
  const data = res.body.data as { source: Record<string, unknown> };
  return data.source;
}

export async function createPath(
  harness: Harness,
  sourceId: string,
  path = '/product/overview',
): Promise<Record<string, unknown>> {
  const res = await call(harness.handler, {
    body: { action: 'paths.create', payload: { source_id: sourceId, path } },
  });
  if (res.status !== 200) throw new Error('createPath failed: ' + res.status + ' ' + res.text);
  const data = res.body.data as { path: Record<string, unknown> };
  return data.path;
}

export async function recordEvidence(
  harness: Harness,
  pathId: string,
): Promise<Record<string, unknown>> {
  const res = await call(harness.handler, {
    body: {
      action: 'paths.update',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        collection_permission_basis: 'written_permission',
        collection_permission_reference: 'Permission letter BIS/LEGAL/2026/001 from BIS legal cell',
        collection_permission_recorded_at: '2026-12-18T00:00:00.000Z',
        ai_processing_permission_basis: 'written_permission',
        ai_processing_permission_reference: 'Permission letter BIS/LEGAL/2026/001 clause 4 AI storage',
        ai_processing_permission_recorded_at: '2026-12-18T00:00:00.000Z',
      },
    },
  });
  if (res.status !== 200) throw new Error('recordEvidence failed: ' + res.status + ' ' + res.text);
  const data = res.body.data as { path: Record<string, unknown> };
  return data.path;
}

export async function verifyAllChecks(
  harness: Harness,
  pathId: string,
): Promise<void> {
  const checks: Array<Record<string, unknown>> = [
    {
      check: 'public_access',
      decision: 'verified',
      evidence_url: 'https://www.bis.gov.in/product/overview',
    },
    { check: 'collection', decision: 'verified' },
    { check: 'ai_processing', decision: 'verified' },
  ];
  for (const payload of checks) {
    const res = await call(harness.handler, {
      body: {
        action: 'paths.verify_evidence',
        payload: {
          path_id: pathId,
          expected_updated_at: pathUpdatedAt(harness, pathId),
          ...payload,
        },
      },
    });
    if (res.status !== 200) throw new Error('verify failed: ' + res.status + ' ' + res.text);
  }
}

export async function approvePath(
  harness: Harness,
  pathId: string,
): Promise<Record<string, unknown>> {
  const res = await call(harness.handler, {
    body: {
      action: 'paths.set_status',
      payload: {
        path_id: pathId,
        expected_updated_at: pathUpdatedAt(harness, pathId),
        status: 'approved',
      },
    },
  });
  if (res.status !== 200) throw new Error('approvePath failed: ' + res.status + ' ' + res.text);
  const data = res.body.data as { path: Record<string, unknown> };
  return data.path;
}

export async function approveSource(
  harness: Harness,
  sourceId: string,
): Promise<Record<string, unknown>> {
  const res = await call(harness.handler, {
    body: {
      action: 'sources.set_status',
      payload: {
        source_id: sourceId,
        expected_updated_at: sourceUpdatedAt(harness, sourceId),
        status: 'approved',
      },
    },
  });
  if (res.status !== 200) throw new Error('approveSource failed: ' + res.status + ' ' + res.text);
  const data = res.body.data as { source: Record<string, unknown> };
  return data.source;
}
