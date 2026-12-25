// Imports original BIS SmartAssist guides from content/original-guides.json.
//
// Uses the service role key only on the server or on a trusted admin machine.
// Never put the service role key in the browser or in a VITE_ variable.
// Required environment variables:
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
// Optional:
//   KB_WORKER_SECRET  (if set, requests embeddings after the import)
//
// The guides are original BIS SmartAssist summaries with official BIS reference
// links. No BIS page is fetched or copied by this script.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const supabaseUrl = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
const workerSecret = (process.env.KB_WORKER_SECRET ?? '').trim();

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running this script.');
  process.exit(1);
}

function headers(extra = {}) {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function request(path, options = {}) {
  const response = await fetch(`${supabaseUrl}${path}`, options);
  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const message =
      parsed && typeof parsed === 'object' && typeof parsed.message === 'string'
        ? parsed.message
        : `HTTP ${response.status}`;
    throw new Error(`${path} failed: ${message}`);
  }
  return parsed;
}

const profiles = await request('/rest/v1/profiles?role=eq.admin&select=id&limit=1');
const actorId = Array.isArray(profiles) && profiles[0] && typeof profiles[0].id === 'string' ? profiles[0].id : '';
if (!actorId) {
  console.error('No admin profile was found. Create an admin account first.');
  process.exit(1);
}

const guideFile = JSON.parse(readFileSync(join(root, 'content', 'original-guides.json'), 'utf8'));
const guides = Array.isArray(guideFile.guides) ? guideFile.guides : [];
for (const guide of guides) {
  const result = await request('/rest/v1/rpc/kb_original_guide_upsert_v1', {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      p_actor: actorId,
      p_slug: guide.slug,
      p_title: guide.title,
      p_reference_url: guide.reference_url,
      p_sections: guide.sections,
    }),
  });
  const outcome = result && typeof result.outcome === 'string' ? result.outcome : 'unknown';
  const chunks = result && typeof result.chunk_count === 'number' ? result.chunk_count : 0;
  console.log(`${guide.slug}: ${outcome} (${chunks} chunks)`);
}

if (workerSecret) {
  const response = await fetch(`${supabaseUrl}/functions/v1/kb-embed`, {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      'Content-Type': 'application/json',
      'x-kb-worker-secret': workerSecret,
    },
    body: JSON.stringify({ limit: 200 }),
  });
  const text = await response.text();
  if (!response.ok) {
    console.error(`kb-embed failed with HTTP ${response.status}. Run Generate embeddings from the admin page.`);
    process.exit(1);
  }
  console.log(`kb-embed: ${text}`);
} else {
  console.log('Import finished. Use Generate embeddings on the admin knowledge page to embed new chunks.');
}
