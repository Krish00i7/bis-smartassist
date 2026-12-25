import { createClient } from 'npm:@supabase/supabase-js@2';
import { createKbIngestHandler } from './handler.ts';
import { createPinnedHttpsFetch } from './pinned-https.ts';
import { createSupabaseKbIngestStore } from './store-supabase.ts';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

const DEFAULT_USER_AGENT =
  'BISSmartAssistBot/1.0 (manual ingestion pilot; +https://manakmitra-g766dg-preview.freebuff.site)';
const DEFAULT_MAX_HTML_BYTES = 2 * 1024 * 1024;
const DEFAULT_TIME_BUDGET_MS = 120000;
const DEFAULT_REQUEST_TIMEOUT_MS = 10000;

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value || value.trim().length === 0) {
    throw new Error('Missing required Edge Function secret: ' + name);
  }
  return value.trim();
}

// Supabase Edge Functions provide either legacy key names or the new JSON key
// dictionaries, depending on project settings. Read names only; never log values.
function readKeyEnv(
  directNames: string[],
  jsonNames: string[],
  label: string,
): string {
  for (const name of directNames) {
    const value = Deno.env.get(name);
    if (value && value.trim().length > 0) return value.trim();
  }
  for (const name of jsonNames) {
    const raw = Deno.env.get(name);
    if (!raw || raw.trim().length === 0) continue;
    const trimmed = raw.trim();
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        const preferred =
          typeof record.default === 'string' && record.default.trim().length > 0
            ? record.default.trim()
            : undefined;
        if (preferred) return preferred;
        for (const value of Object.values(record)) {
          if (typeof value === 'string' && value.trim().length > 0) return value.trim();
        }
      }
    } catch {
      // Not JSON. Fall back to a plain key value below.
    }
    if (!trimmed.startsWith('{')) return trimmed;
  }
  throw new Error('Missing required Edge Function credential: ' + label);
}

function parseEnabledFlag(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().toLowerCase() === 'true';
}

function readIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Deno.env.get(name);
  if (!raw || raw.trim().length === 0) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

const supabaseUrl = requireEnv('SUPABASE_URL');
const serviceRoleKey = readKeyEnv(
  ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'],
  ['SUPABASE_SECRET_KEYS'],
  'service role or secret key',
);
const workerSecret = requireEnv('KB_WORKER_SECRET');

const authOptions = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};

const serviceClient = createClient(supabaseUrl, serviceRoleKey, authOptions);
const store = createSupabaseKbIngestStore(serviceClient);

const userAgentEnv = Deno.env.get('KB_USER_AGENT');
const userAgent =
  userAgentEnv && userAgentEnv.trim().length > 0 ? userAgentEnv.trim().slice(0, 300) : DEFAULT_USER_AGENT;

async function resolveHostForFetch(host: string): Promise<string[]> {
  const resolveDns = (Deno as unknown as {
    resolveDns?: (name: string, type: 'A' | 'AAAA') => Promise<string[]>;
  }).resolveDns;
  if (typeof resolveDns !== 'function') {
    throw new Error('DNS resolver is not available');
  }
  const results = await Promise.allSettled([
    resolveDns(host, 'A'),
    resolveDns(host, 'AAAA'),
  ]);
  const addresses: string[] = [];
  for (const result of results) {
    if (result.status === 'fulfilled' && Array.isArray(result.value)) {
      for (const address of result.value) {
        if (typeof address === 'string') addresses.push(address);
      }
    }
  }
  return addresses;
}

const handler = createKbIngestHandler({
  store,
  workerSecret,
  config: {
    userAgent,
    maxHtmlBytes: readIntEnv('KB_MAX_HTML_BYTES', DEFAULT_MAX_HTML_BYTES, 1024, 5 * 1024 * 1024),
    timeBudgetMs: readIntEnv('KB_TIME_BUDGET_MS', DEFAULT_TIME_BUDGET_MS, 5000, 300000),
    requestTimeoutMs: readIntEnv('KB_REQUEST_TIMEOUT_MS', DEFAULT_REQUEST_TIMEOUT_MS, 1000, 60000),
    now: () => new Date(),
  },
  ingestEnabled: parseEnabledFlag(Deno.env.get('KB_INGEST_ENABLED')),
  resolveHost: resolveHostForFetch,
  pinnedFetch: createPinnedHttpsFetch(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  schedule: (task) => {
    const promise = Promise.resolve().then(task);
    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime && typeof EdgeRuntime.waitUntil === 'function') {
      EdgeRuntime.waitUntil(promise);
    }
    promise.catch(() => {
      // processRun logs its own safe errors.
    });
  },
  logError: (event) => {
    // Safe structured logs only. Never log tokens, headers, page text, or secrets.
    console.error(JSON.stringify(event));
  },
});

Deno.serve(handler);
