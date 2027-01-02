// Builds single-file Edge Function bundles for dashboard or manual deployment.
// The generated bundles have no local imports and no embedded secrets.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const targets = [
  {
    name: 'kb-admin',
    header:
      '// BIS SmartAssist kb-admin Edge Function single-file bundle (Milestone 4).\n' +
      '// Generated from the kb-admin source files. No local imports. No embedded secrets.\n' +
      '// Writes stay blocked unless KB_ADMIN_WRITE_ENABLED is exactly true.\n' +
      '// Manual runs also stay blocked unless KB_INGEST_ENABLED is exactly true.\n' +
      '// Gateway JWT verification is off; the function still validates the user token and admin role.\n',
    files: [
      'supabase/functions/kb-admin/errors.ts',
      'supabase/functions/kb-admin/types.ts',
      'supabase/functions/kb-admin/validation.ts',
      'supabase/functions/kb-admin/operations.ts',
      'supabase/functions/kb-admin/handler.ts',
      'supabase/functions/kb-admin/store-supabase.ts',
      'supabase/functions/kb-admin/index.ts',
    ],
    outputs: ['kb-admin-index.ts', 'supabase/functions/kb-admin/kb-admin-index.ts'],
  },
  {
    name: 'kb-ingest',
    header:
      '// BIS SmartAssist kb-ingest Edge Function single-file bundle (Milestone 4).\n' +
      '// Generated from the kb-ingest source files. No local imports. No embedded secrets.\n' +
      '// Server-to-server only: requires the x-kb-worker-secret header and deploy with verify_jwt = false.\n' +
      '// Live fetching stays blocked unless KB_INGEST_ENABLED is exactly true.\n',
    files: [
      'supabase/functions/kb-ingest/errors.ts',
      'supabase/functions/kb-ingest/types.ts',
      'supabase/functions/kb-ingest/validation.ts',
      'supabase/functions/kb-ingest/hash.ts',
      'supabase/functions/kb-ingest/extraction.ts',
      'supabase/functions/kb-ingest/chunk.ts',
      'supabase/functions/kb-ingest/robots.ts',
      'supabase/functions/kb-ingest/pinned-http.ts',
      'supabase/functions/kb-ingest/pinned-https.ts',
      'supabase/functions/kb-ingest/safe-fetch.ts',
      'supabase/functions/kb-ingest/store-supabase.ts',
      'supabase/functions/kb-ingest/worker.ts',
      'supabase/functions/kb-ingest/handler.ts',
      'supabase/functions/kb-ingest/index.ts',
    ],
    outputs: ['kb-ingest-index.ts', 'supabase/functions/kb-ingest/kb-ingest-index.ts'],
  },
  {
    name: 'kb-chat',
    header:
      '// BIS SmartAssist kb-chat Edge Function single-file bundle (Milestone 5).\n' +
      '// Generated from the kb-chat source files. No local imports. No embedded secrets.\n' +
      '// Gateway JWT verification is off; the function validates the user token in code.\n' +
      '// Uses GEMINI_API_KEY from server-side secrets only. It is never sent to the browser.\n',
    files: [
      'supabase/functions/_shared/gemini.ts',
      'src/lib/icge/productProfile.ts',
      'src/lib/icge/retrieval.ts',
      'src/lib/icge/roadmap.ts',
      'src/lib/certificationGuidance.ts',
      'src/lib/icge/guidanceContext.ts',
      'supabase/functions/kb-chat/types.ts',
      'supabase/functions/kb-chat/validation.ts',
      'supabase/functions/kb-chat/store-supabase.ts',
      'supabase/functions/kb-chat/intent.ts',
      'supabase/functions/kb-chat/retrieval.ts',
      'supabase/functions/kb-chat/guidance.ts',
      'supabase/functions/kb-chat/rag.ts',
      'supabase/functions/kb-chat/handler.ts',
      'supabase/functions/kb-chat/index.ts',
    ],
    outputs: ['kb-chat-index.ts', 'supabase/functions/kb-chat/kb-chat-index.ts'],
  },
  {
    name: 'kb-guidance',
    header:
      '// BIS SmartAssist kb-guidance Edge Function single-file bundle (Milestone 10).\n' +
      '// Generated from the kb-guidance and shared ICGE source files. No local imports.\n' +
      '// No embedded secrets. Gateway JWT verification is off; the function validates the token in code.\n' +
      '// Uses GEMINI_API_KEY from server-side secrets only. It never reaches the browser.\n',
    files: [
      'supabase/functions/_shared/gemini.ts',
      'src/lib/icge/productProfile.ts',
      'supabase/functions/kb-guidance/validation.ts',
      'supabase/functions/kb-guidance/analyze.ts',
      'supabase/functions/kb-guidance/handler.ts',
      'supabase/functions/kb-guidance/index.ts',
    ],
    outputs: ['kb-guidance-index.ts', 'supabase/functions/kb-guidance/kb-guidance-index.ts'],
  },
  {
    name: 'kb-embed',
    header:
      '// BIS SmartAssist kb-embed Edge Function single-file bundle (Milestone 5).\n' +
      '// Generated from the kb-embed source files. No local imports. No embedded secrets.\n' +
      '// Server-to-server only: requires the x-kb-worker-secret header and verify_jwt = false.\n' +
      '// Uses GEMINI_API_KEY from server-side secrets only.\n',
    files: [
      'supabase/functions/_shared/gemini.ts',
      'supabase/functions/kb-embed/types.ts',
      'supabase/functions/kb-embed/store-supabase.ts',
      'supabase/functions/kb-embed/worker.ts',
      'supabase/functions/kb-embed/handler.ts',
      'supabase/functions/kb-embed/index.ts',
    ],
    outputs: ['kb-embed-index.ts', 'supabase/functions/kb-embed/kb-embed-index.ts'],
  },
];

function splitImportsAndBody(source) {
  const lines = source.split('\n');
  const imports = [];
  const body = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (/^import\b/.test(line)) {
      const statement = [line];
      while (!statement[statement.length - 1].includes(';') && index + 1 < lines.length) {
        index += 1;
        statement.push(lines[index]);
      }
      const text = statement.join('\n');
      const isRelative = /from\s+['"]\.\.?\//.test(text) || /^import\s+['"]\.\.?\//.test(text);
      if (!isRelative) imports.push(text);
      index += 1;
      continue;
    }
    // Relative re-exports are resolved by concatenation; keep them out of the bundle.
    if (/^export\s+(?:type\s+)?\{[^}]*\}\s+from\s+['"]\.\.?\//.test(line)) {
      while (!line.includes(';') && index + 1 < lines.length) {
        index += 1;
        line = lines[index];
      }
      index += 1;
      continue;
    }
    body.push(line);
    index += 1;
  }
  return { imports, body: body.join('\n').trim() };
}

for (const target of targets) {
  const importSet = new Set();
  const sections = [];
  for (const file of target.files) {
    const source = readFileSync(join(root, file), 'utf8');
    const { imports, body } = splitImportsAndBody(source);
    for (const statement of imports) importSet.add(statement);
    sections.push(`// ---------------------------------------------------------------------------\n// ${file}\n// ---------------------------------------------------------------------------\n${body}`);
  }
  const bundle = `${target.header}\n${[...importSet].join('\n')}\n\n${sections.join('\n\n')}\n`;
  for (const output of target.outputs) {
    writeFileSync(join(root, output), bundle, 'utf8');
  }
  console.log(`Built ${target.name} bundle (${bundle.length} bytes) -> ${target.outputs.join(', ')}`);
}
