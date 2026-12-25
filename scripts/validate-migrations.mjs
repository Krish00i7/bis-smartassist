#!/usr/bin/env node
// Validates all SQL migrations in supabase/migrations against an isolated,
// disposable in-memory PostgreSQL database (PGlite with pgvector + pgcrypto).
//
// A minimal Supabase-like environment is created first: the auth schema and
// users table, auth.uid(), anon/authenticated/service_role roles, and the
// extensions schema used by Supabase. No network, hosted database or paid
// service is used, and production is never touched.
//
// Limits: PGlite is a single-connection WASM build of PostgreSQL, so the
// dblink-based two-session concurrency test is not run here.

import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = join(root, 'supabase/migrations');

const ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001';
const ADMIN2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const USER1 = 'bbbbbbbb-0000-4000-8000-000000000001';
const USER2 = 'bbbbbbbb-0000-4000-8000-000000000002';

let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks++;
}
function eq(actual, expected, message) {
  assert.deepEqual(actual, expected, message);
  checks++;
}

const db = await PGlite.create({ extensions: { vector, pgcrypto } });
const q = (sql, params) => (params ? db.query(sql, params) : db.exec(sql));

async function asRole(role, fn) {
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
const asService = (fn) => asRole('service_role', fn);
async function asUser(id, fn) {
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  try {
    return await fn();
  } finally {
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
    await db.exec('reset role');
  }
}
async function expectError(fn, pattern) {
  let error;
  try {
    await fn();
  } catch (caught) {
    error = caught;
  }
  ok(error, `expected an error matching ${pattern}`);
  ok(pattern.test(error.message), `error "${error.message}" should match ${pattern}`);
}

try {
  // -------------------------------------------------------------------------
  // 1. Supabase-managed base environment (not created by the migrations).
  // -------------------------------------------------------------------------
  await q(`
    create role anon nologin noinherit;
    create role authenticated nologin noinherit;
    create role service_role nologin noinherit bypassrls;
    create schema auth;
    create schema extensions;
    create table auth.users (
      id uuid primary key,
      instance_id uuid,
      aud varchar(255),
      role varchar(255),
      email varchar(255),
      raw_app_meta_data jsonb default '{}'::jsonb,
      raw_user_meta_data jsonb default '{}'::jsonb,
      created_at timestamptz default now()
    );
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth, public, extensions to anon, authenticated, service_role;
    create extension pgcrypto with schema extensions;
    create extension vector with schema extensions;
  `);

  // -------------------------------------------------------------------------
  // 2. Apply every migration in filename order, then re-run the baseline.
  // -------------------------------------------------------------------------
  const migrationFiles = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
  ok(migrationFiles.length >= 12, 'expected migrations were found');
  const applied = [];
  for (const file of migrationFiles) {
    const sql = await readFile(join(migrationsDir, file), 'utf8');
    try {
      await db.exec(sql);
    } catch (error) {
      console.error(`Migration failed: ${file}\n${error.message}`);
      throw error;
    }
    applied.push(file);
    console.log(`applied ${file}`);
  }
  console.log(`OK   all ${applied.length} migrations applied`);

  const baselineSql = await readFile(join(migrationsDir, migrationFiles[0]), 'utf8');
  await db.exec(baselineSql);
  console.log('OK   baseline re-run on a migrated database');

  // -------------------------------------------------------------------------
  // 3. Baseline schema: signup trigger, profiles, conversations, messages.
  // -------------------------------------------------------------------------
  await q(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ADMIN}',  'admin@example.test',  '{"full_name":"Admin One"}'),
      ('${ADMIN2}', 'admin2@example.test', '{"full_name":"Admin Two"}'),
      ('${USER1}',  'user1@example.test',  '{"full_name":"User One"}'),
      ('${USER2}',  'user2@example.test',  '{"full_name":"User Two"}');
  `);
  let r = await db.query('select id, full_name, role from public.profiles order by id');
  eq(r.rows.length, 4, 'signup trigger creates one profile per user');
  eq(r.rows[0].full_name, 'Admin One', 'profile full_name comes from user metadata');
  eq(r.rows[0].role, 'user', 'new profile role defaults to user');
  await q(`update public.profiles set role = 'admin' where id in ('${ADMIN}', '${ADMIN2}')`);

  r = await asUser(USER1, () => db.query('select id from public.profiles'));
  eq(r.rows.map((x) => x.id), [USER1], 'user reads only their own profile');
  await asUser(USER1, async () => {
    await expectError(
      () => db.query(`insert into public.profiles (id, full_name) values ('${USER2}', 'x')`),
      /permission denied/,
    );
    await expectError(
      () => db.query(`update public.profiles set full_name = 'x' where id = '${USER1}'`),
      /permission denied/,
    );
  });
  await asRole('anon', async () => {
    await expectError(() => db.query('select * from public.profiles'), /permission denied/);
    await expectError(() => db.query('select * from public.conversations'), /permission denied/);
    await expectError(() => db.query('select * from public.kb_sources'), /permission denied/);
  });

  r = await asUser(USER1, () =>
    db.query(`insert into public.conversations (user_id, title) values ('${USER1}', 'T1') returning id`),
  );
  const conv1 = r.rows[0].id;
  ok(conv1, 'user can create their own conversation');
  await asUser(USER1, () =>
    expectError(
      () => db.query(`insert into public.conversations (user_id) values ('${USER2}')`),
      /row-level security/,
    ),
  );
  await asUser(USER2, async () => {
    r = await db.query('select id from public.conversations');
    eq(r.rows.length, 0, 'another user cannot see conversations');
  });
  await asUser(USER1, async () => {
    await db.query(
      `insert into public.messages (conversation_id, sender, content) values ('${conv1}', 'user', 'hello')`,
    );
    await expectError(
      () =>
        db.query(
          `insert into public.messages (conversation_id, sender, content) values ('${conv1}', 'assistant', 'fake')`,
        ),
      /row-level security/,
    );
  });
  await asUser(USER2, async () => {
    r = await db.query('select id from public.messages');
    eq(r.rows.length, 0, 'another user cannot see messages');
    await expectError(
      () =>
        db.query(
          `insert into public.messages (conversation_id, sender, content) values ('${conv1}', 'user', 'intrude')`,
        ),
      /row-level security/,
    );
  });

  // -------------------------------------------------------------------------
  // 4. Guidance sessions RLS and standards catalogue RLS.
  // -------------------------------------------------------------------------
  r = await asUser(USER1, () =>
    db.query(`
      insert into public.guidance_sessions
        (user_id, product_name, product_category, entity_role, intended_market, certification_status)
      values ('${USER1}', 'Test Bulb', 'electronics-it', 'manufacturer', 'india', 'not-started')
      returning id`),
  );
  const guidanceId = r.rows[0].id;
  ok(guidanceId, 'user can save their own guidance session');
  await asUser(USER1, () =>
    expectError(
      () =>
        db.query(`
          insert into public.guidance_sessions
            (user_id, product_name, product_category, entity_role, intended_market, certification_status)
          values ('${USER2}', 'Bad', 'electronics-it', 'manufacturer', 'india', 'not-started')`),
      /row-level security/,
    ),
  );
  await asUser(USER2, async () => {
    r = await db.query('select id from public.guidance_sessions');
    eq(r.rows.length, 0, 'another user cannot see guidance sessions');
  });
  await asUser(USER1, () =>
    db.query(
      `update public.guidance_sessions set checklist_progress = '{"a":true}' where id = '${guidanceId}'`,
    ),
  );

  r = await asUser(USER1, () => db.query('select count(*)::int as n from public.standards_catalogue'));
  eq(r.rows[0].n, 11, '11 seeded standards are visible to signed-in users');
  await asUser(USER1, () =>
    expectError(
      () =>
        db.query(`
          insert into public.standards_catalogue
            (is_number, title, publication_year, category, description, official_reference_url, last_verified_at, review_status)
          values ('IS 1:2020', 'Test standard title', 2020, 'Electronics & IT',
            '1234567890123456789012345678901234567890', 'https://standards.bis.gov.in/x', '2026-01-01', 'published')`),
      /row-level security/,
    ),
  );
  r = await asUser(ADMIN, () =>
    db.query(`
      insert into public.standards_catalogue
        (is_number, title, publication_year, category, description, official_reference_url, last_verified_at, review_status)
      values ('IS 1:2020', 'Test standard title', 2020, 'Safety Products',
        '1234567890123456789012345678901234567890', 'https://standards.bis.gov.in/x', '2026-01-01', 'draft')
      returning id`),
  );
  const draftId = r.rows[0].id;
  r = await asUser(USER1, () => db.query('select count(*)::int as n from public.standards_catalogue'));
  eq(r.rows[0].n, 11, 'non-admin does not see a draft catalogue record');
  r = await asUser(ADMIN, () => db.query('select count(*)::int as n from public.standards_catalogue'));
  eq(r.rows[0].n, 12, 'admin sees draft catalogue records');
  await asUser(ADMIN, () => db.query(`delete from public.standards_catalogue where id = '${draftId}'`));

  // -------------------------------------------------------------------------
  // 5. Knowledge tables: default-deny RLS, append-only audit, browser roles.
  // -------------------------------------------------------------------------
  await asUser(USER2, async () => {
    await expectError(() => db.query('select * from public.kb_sources'), /permission denied/);
    await expectError(() => db.query('select * from public.kb_chunks'), /permission denied/);
    await expectError(() => db.query('select * from public.kb_audit_log'), /permission denied/);
    await expectError(
      () => db.query(`select public.kb_admin_source_create_v1('${ADMIN}', 'X')`),
      /permission denied/,
    );
  });
  await asService(async () => {
    await expectError(() => db.query("update public.kb_audit_log set action = 'x'"), /permission denied/);
    await expectError(() => db.query('delete from public.kb_audit_log'), /permission denied/);
  });

  const rls = await db.query(`
    select c.relname, c.relrowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in
      ('kb_sources','kb_source_paths','kb_ingestion_runs','kb_documents',
       'kb_document_versions','kb_chunks','kb_audit_log')
    order by 1`);
  eq(rls.rows.length, 7, 'all seven kb tables exist');
  ok(rls.rows.every((row) => row.relrowsecurity), 'RLS is enabled on all kb tables');

  const ext = await db.query(`
    select extname, extnamespace::regnamespace::text as schema
    from pg_extension where extname in ('vector', 'pgcrypto') order by 1`);
  eq(ext.rows.map((x) => x.extname), ['pgcrypto', 'vector'], 'pgcrypto and vector extensions exist');
  eq(ext.rows.map((x) => x.schema), ['extensions', 'extensions'], 'extensions live in the extensions schema');

  // -------------------------------------------------------------------------
  // 6. Atomic kb-admin RPCs and source/path approval workflow.
  // -------------------------------------------------------------------------
  await asService(async () => {
    await expectError(
      () =>
        db.query(
          `select public.kb_admin_source_create_v1('${USER1}', 'Test Source', 'ab', 'attribution text long enough', 'https://example.test/terms', 'note')`,
        ),
      /not an admin/i,
    );
    await expectError(
      () =>
        db.query(
          `select public.kb_admin_source_create_v1('${ADMIN}', 'Test Source', 'ab', 'attribution text long enough', 'http://example.test/terms', 'note')`,
        ),
      /kb_sources_terms_url_shape/,
    );

    r = await db.query(
      'select public.kb_admin_source_create_v1($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text) as out',
      [ADMIN, 'Test Source', 'BIS website', 'Source test for migration validation only', 'https://example.test/terms', 'test note'],
    );
    const created = r.rows[0].out;
    eq(created.outcome, 'created', 'admin source create succeeds');
    eq(created.row.status, 'draft', 'new source starts as draft');
    ok(created.audit_id, 'source create writes an audit row');
    const sourceId = created.row.id;

    r = await db.query(
      `select public.kb_admin_source_update_v1($1::uuid, $2::uuid, '2000-01-01T00:00:00Z'::timestamptz, $3::jsonb) as out`,
      [ADMIN, sourceId, JSON.stringify({ name: 'Renamed' })],
    );
    eq(r.rows[0].out.outcome, 'conflict', 'stale source update returns conflict');

    r = await db.query(
      'select public.kb_admin_source_update_v1($1::uuid, $2::uuid, $3::timestamptz, $4::jsonb) as out',
      [ADMIN, sourceId, created.row.updated_at, JSON.stringify({ name: 'Test Source Renamed' })],
    );
    eq(r.rows[0].out.outcome, 'updated', 'source update succeeds');
    eq(r.rows[0].out.row.name, 'Test Source Renamed', 'source name changed');
    let sourceUpdatedAt = r.rows[0].out.row.updated_at;

    r = await db.query('select public.kb_admin_path_create_v1($1::uuid, $2::uuid, $3::text) as out', [
      ADMIN,
      sourceId,
      '/product-certification/',
    ]);
    const pathCreated = r.rows[0].out;
    eq(pathCreated.outcome, 'created', 'path with trailing slash is created');
    eq(pathCreated.row.status, 'pending', 'new path starts as pending');
    eq(pathCreated.row.path, '/product-certification/', 'trailing slash is kept');
    const pathId = pathCreated.row.id;

    r = await db.query('select public.kb_admin_path_create_v1($1::uuid, $2::uuid, $3::text) as out', [
      ADMIN,
      sourceId,
      '/product-certification/',
    ]);
    eq(r.rows[0].out.outcome, 'conflict', 'duplicate path returns conflict');

    r = await db.query(
      "select public.kb_admin_path_set_status_v1($1::uuid, $2::uuid, $3::timestamptz, 'approved') as out",
      [ADMIN, pathId, pathCreated.row.updated_at],
    );
    eq(r.rows[0].out.outcome, 'rejected', 'path approval without evidence is rejected');
    eq(r.rows[0].out.reason, 'APPROVAL_CHECKS_INCOMPLETE', 'incomplete approval has a fixed reason');
    ok(Array.isArray(r.rows[0].out.reason_codes), 'approval issues return as a reason code array');

    r = await db.query(
      'select public.kb_admin_path_update_v1($1::uuid, $2::uuid, $3::timestamptz, $4::jsonb) as out',
      [
        ADMIN,
        pathId,
        pathCreated.row.updated_at,
        JSON.stringify({
          collection_permission_basis: 'written_permission',
          collection_permission_reference: 'Written permission record reference 123',
          collection_permission_recorded_at: '2026-12-20T10:00:00Z',
          ai_processing_permission_basis: 'written_permission',
          ai_processing_permission_reference: 'Written permission for AI use reference 456',
          ai_processing_permission_recorded_at: '2026-12-20T10:00:00Z',
        }),
      ],
    );
    eq(r.rows[0].out.outcome, 'updated', 'path evidence fields are updated');
    let pathRow = r.rows[0].out.row;

    r = await db.query(
      "select public.kb_admin_path_verify_evidence_v1($1::uuid, $2::uuid, $3::timestamptz, 'public_access', 'verified', 'https://example.test/evidence') as out",
      [ADMIN, pathId, pathRow.updated_at],
    );
    eq(r.rows[0].out.outcome, 'updated', 'public access check is verified');
    pathRow = r.rows[0].out.row;

    r = await db.query(
      "select public.kb_admin_path_verify_evidence_v1($1::uuid, $2::uuid, $3::timestamptz, 'collection', 'verified') as out",
      [ADMIN, pathId, pathRow.updated_at],
    );
    eq(r.rows[0].out.outcome, 'updated', 'collection permission check is verified');
    pathRow = r.rows[0].out.row;

    r = await db.query(
      "select public.kb_admin_path_verify_evidence_v1($1::uuid, $2::uuid, $3::timestamptz, 'ai_processing', 'verified') as out",
      [ADMIN, pathId, pathRow.updated_at],
    );
    eq(r.rows[0].out.outcome, 'updated', 'AI processing permission check is verified');
    pathRow = r.rows[0].out.row;
    eq(pathRow.public_access_verified_by, ADMIN, 'public access verifier is the actor');
    eq(pathRow.collection_evidence_verified_by, ADMIN, 'collection verifier is the actor');
    eq(pathRow.ai_evidence_verified_by, ADMIN, 'AI verifier is the actor');

    r = await db.query(
      "select public.kb_admin_path_set_status_v1($1::uuid, $2::uuid, $3::timestamptz, 'approved') as out",
      [ADMIN, pathId, pathRow.updated_at],
    );
    eq(r.rows[0].out.outcome, 'updated', 'verified path is approved');
    eq(r.rows[0].out.row.status, 'approved', 'path status is approved');
    pathRow = r.rows[0].out.row;

    r = await db.query(
      "select public.kb_admin_source_set_status_v1($1::uuid, $2::uuid, $3::timestamptz, 'approved') as out",
      [ADMIN, sourceId, sourceUpdatedAt],
    );
    eq(r.rows[0].out.outcome, 'updated', 'source with an approved path is approved');
    eq(r.rows[0].out.row.status, 'approved', 'source status is approved');
    sourceUpdatedAt = r.rows[0].out.row.updated_at;

    r = await db.query(
      "select public.kb_admin_path_set_status_v1($1::uuid, $2::uuid, $3::timestamptz, 'pending') as out",
      [ADMIN, pathId, pathRow.updated_at],
    );
    eq(r.rows[0].out.outcome, 'rejected', 'last approved path cannot be demoted');
    eq(r.rows[0].out.reason, 'LAST_APPROVED_PATH', 'last approved path guard reason');

    r = await db.query(
      'select public.kb_admin_source_update_v1($1::uuid, $2::uuid, $3::timestamptz, $4::jsonb) as out',
      [ADMIN2, sourceId, sourceUpdatedAt, JSON.stringify({ review_note: 'second admin edit' })],
    );
    eq(r.rows[0].out.outcome, 'updated', 'a second admin can edit the source');
    sourceUpdatedAt = r.rows[0].out.row.updated_at;

    r = await db.query(
      'select public.kb_admin_source_delete_v1($1::uuid, $2::uuid, $3::timestamptz) as out',
      [ADMIN, sourceId, sourceUpdatedAt],
    );
    eq(r.rows[0].out.outcome, 'deleted', 'source delete cascades its path');

    r = await db.query(`select count(*)::int as n from public.kb_audit_log where actor_user_id = '${ADMIN}'`);
    ok(r.rows[0].n >= 10, 'admin actions write audit rows');
  });

  // -------------------------------------------------------------------------
  // 7. Original guide import, embeddings, vector search, synthetic gating.
  // -------------------------------------------------------------------------
  await asService(async () => {
    const guideUrl = 'https://www.bis.gov.in/product-certification/';
    const sections = JSON.stringify([
      { heading: 'Overview', content: 'This is an original educational guide for migration validation.' },
      { heading: 'Steps', content: 'Step one: check whether your product needs certification. Step two: contact BIS.' },
    ]);

    r = await db.query(
      'select public.kb_original_guide_upsert_v1($1::uuid, $2::text, $3::text, $4::text, $5::jsonb) as out',
      [ADMIN, 'test-guide', 'Test Guide', guideUrl, sections],
    );
    let guide = r.rows[0].out;
    eq(guide.outcome, 'created', 'original guide import creates the guide');
    eq(guide.version_number, 1, 'first guide version is 1');
    eq(guide.chunk_count, 2, 'guide has one chunk per section');
    r = await db.query('select path, url, content_type, is_original_guide, status from public.kb_documents where id = $1', [
      guide.document_id,
    ]);
    eq(r.rows[0].path, '/guides/test-guide', 'guide document path is stored');
    eq(r.rows[0].url, guideUrl, 'guide document keeps the official BIS reference URL');
    eq(r.rows[0].content_type, 'text/markdown', 'guide content type is markdown');
    eq(r.rows[0].is_original_guide, true, 'guide document is marked as an original guide');
    eq(r.rows[0].status, 'fetched', 'guide document status is fetched');

    r = await db.query(
      'select public.kb_original_guide_upsert_v1($1::uuid, $2::text, $3::text, $4::text, $5::jsonb) as out',
      [ADMIN, 'test-guide', 'Test Guide', guideUrl, sections],
    );
    eq(r.rows[0].out.outcome, 'unchanged', 'unchanged guide re-import is reported');
    eq(r.rows[0].out.version_number, 1, 'unchanged re-import keeps version 1');

    const revised = JSON.stringify([
      { heading: 'Overview', content: 'This is an original educational guide, revised for migration validation.' },
    ]);
    r = await db.query(
      'select public.kb_original_guide_upsert_v1($1::uuid, $2::text, $3::text, $4::text, $5::jsonb) as out',
      [ADMIN, 'test-guide', 'Test Guide', guideUrl, revised],
    );
    guide = r.rows[0].out;
    eq(guide.outcome, 'updated', 'changed guide content creates a new version');
    eq(guide.version_number, 2, 'revised guide version is 2');
    eq(guide.chunk_count, 1, 'revised guide has one chunk');

    r = await db.query('select * from public.kb_embedding_candidates_v1(64)');
    eq(r.rows.length, 1, 'only the latest guide version is an embedding candidate');
    const chunkId = r.rows[0].chunk_id;
    eq(r.rows[0].is_synthetic, false, 'original guide is not synthetic');

    const vec = JSON.stringify([1, ...Array(767).fill(0)]);
    r = await db.query('select public.kb_chunk_set_embedding_v1($1::uuid, $2::text, $3::text) as ok', [
      chunkId,
      vec,
      'test-embedding-model',
    ]);
    eq(r.rows[0].ok, true, '768-dimension embedding is stored');

    r = await db.query('select * from public.kb_embedding_candidates_v1(64)');
    eq(r.rows.length, 0, 'embedded chunk is no longer a candidate');

    r = await db.query('select * from public.kb_vector_search_v1($1::text, 6, 0.1, false, null::text[])', [vec]);
    eq(r.rows.length, 1, 'vector search returns the embedded guide chunk');
    ok(r.rows[0].similarity > 0.99, 'identical vector has similarity near 1');
    eq(r.rows[0].is_original_guide, true, 'vector search returns the original guide flag');
    eq(r.rows[0].path, '/guides/test-guide', 'vector search returns the guide path');

    r = await db.query("select * from public.kb_vector_search_v1($1::text, 6, 0.1, false, array['/other'])", [vec]);
    eq(r.rows.length, 0, 'topic path filter excludes a non-matching path');
    r = await db.query("select * from public.kb_vector_search_v1($1::text, 6, 0.1, false, array['/guides/test-guide'])", [vec]);
    eq(r.rows.length, 1, 'topic path filter includes the matching path');
  });

  // Synthetic test document, inserted directly as the table owner.
  {
    r = await db.query(`
      insert into public.kb_sources
        (name, status, attribution_name, attribution_text, terms_url, is_synthetic)
      values ('Synthetic Test Source', 'approved', 'Synthetic Test',
        'Synthetic test data only, not BIS content.', 'https://example.test/terms', true)
      returning id`);
    const synSourceId = r.rows[0].id;
    r = await db.query(`
      insert into public.kb_source_paths
        (source_id, path, status, public_access_status, public_access_checked_at, public_access_verified_by,
         collection_permission_basis, collection_permission_reference, collection_permission_recorded_at,
         collection_evidence_verified_by, collection_evidence_verified_at,
         ai_processing_permission_basis, ai_processing_permission_reference, ai_processing_permission_recorded_at,
         ai_evidence_verified_by, ai_evidence_verified_at)
      values ('${synSourceId}', '/synthetic/test', 'approved', 'verified', now(), '${ADMIN}',
        'written_permission', 'synthetic permission reference', now(), '${ADMIN}', now(),
        'written_permission', 'synthetic AI reference', now(), '${ADMIN}', now())
      returning id`);
    const synPathId = r.rows[0].id;
    r = await db.query(`
      insert into public.kb_documents
        (source_id, path_id, path, url, title, content_type, status, is_synthetic)
      values ('${synSourceId}', '${synPathId}', '/synthetic/test',
        'https://synthetic.manakmitra.invalid/synthetic/test', 'Synthetic', 'text/html', 'fetched', true)
      returning id`);
    const synDocId = r.rows[0].id;
    r = await db.query(`
      insert into public.kb_document_versions
        (document_id, version_number, content_sha256, content_text, title, http_status)
      values ('${synDocId}', 1, repeat('a', 64), 'synthetic content', 'Synthetic', 200)
      returning id`);
    const synVersionId = r.rows[0].id;
    r = await db.query(`
      insert into public.kb_chunks
        (document_version_id, chunk_index, content, content_sha256, char_count)
      values ('${synVersionId}', 0, 'synthetic content', repeat('b', 64), 17)
      returning id`);
    const synChunkId = r.rows[0].id;

    await asService(async () => {
      const vec = JSON.stringify([1, ...Array(767).fill(0)]);
      await db.query('select public.kb_chunk_set_embedding_v1($1::uuid, $2::text, $3::text)', [
        synChunkId,
        vec,
        'test-embedding-model',
      ]);
      r = await db.query('select * from public.kb_vector_search_v1($1::text, 6, 0.1, false, null::text[])', [vec]);
      eq(r.rows.length, 1, 'synthetic test document is excluded by default');
      ok(r.rows.every((row) => row.is_synthetic === false), 'no synthetic rows are returned by default');
      r = await db.query('select * from public.kb_vector_search_v1($1::text, 6, 0.1, true, null::text[])', [vec]);
      eq(r.rows.length, 2, 'synthetic test document is included only when requested');
      ok(r.rows.some((row) => row.is_synthetic === true), 'synthetic row appears when requested');
    });
  }

  // -------------------------------------------------------------------------
  // 8. Atomic chat append and message ordering.
  // -------------------------------------------------------------------------
  await asService(async () => {
    r = await db.query(
      "select public.kb_chat_append_messages_v1($1::uuid, null, 'Chat title', 'en', 'Hello?', 'Answer [1]', '[{\"index\":1}]'::jsonb) as out",
      [USER1],
    );
    const out = r.rows[0].out;
    eq(out.outcome, 'ok', 'chat append succeeds');
    eq(out.created, true, 'chat append creates a conversation when id is null');
    ok(out.conversation.id && out.user_message.id && out.assistant_message.id, 'chat ids are returned');
    const chatConvId = out.conversation.id;

    const userMessage = await db.query('select * from public.messages where id = $1', [out.user_message.id]);
    const assistantMessage = await db.query('select * from public.messages where id = $1', [out.assistant_message.id]);
    ok(
      new Date(userMessage.rows[0].created_at) < new Date(assistantMessage.rows[0].created_at),
      'user message timestamp is before the assistant message timestamp',
    );
    eq(assistantMessage.rows[0].citations, [{ index: 1 }], 'citations are stored');
    const conv = await db.query('select * from public.conversations where id = $1', [chatConvId]);
    eq(conv.rows[0].language, 'en', 'conversation language is stored');

    r = await db.query(
      "select public.kb_chat_append_messages_v1($1::uuid, $2::uuid, 'ignored', 'hi', 'Next?', 'Next answer', '[]'::jsonb) as out",
      [USER1, chatConvId],
    );
    eq(r.rows[0].out.outcome, 'ok', 'chat append to an existing own conversation succeeds');
    eq(r.rows[0].out.created, false, 'append does not create a new conversation');

    r = await db.query(
      "select public.kb_chat_append_messages_v1($1::uuid, $2::uuid, 'x', 'en', 'Hi', 'Hi', '[]'::jsonb) as out",
      [USER2, chatConvId],
    );
    eq(r.rows[0].out.outcome, 'not_found', 'chat append rejects a conversation owned by another user');

    await expectError(
      () =>
        db.query(
          "select public.kb_chat_append_messages_v1($1::uuid, null, 'x', 'english', 'Hi', 'Hi', '[]'::jsonb)",
          [USER1],
        ),
      /invalid language/,
    );

    r = await db.query(
      "select indexname from pg_indexes where schemaname = 'public' and tablename = 'messages' and indexname = 'messages_conversation_created_idx'",
    );
    eq(r.rows.length, 1, 'message ordering index exists');
  });

  // -------------------------------------------------------------------------
  // 9. Later schema changes: refresh failures, target paths, categories.
  // -------------------------------------------------------------------------
  r = await db.query(`
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'kb_documents'
      and column_name in ('last_refresh_failed_at', 'last_refresh_error_code')
    order by 1`);
  eq(r.rows.map((x) => x.column_name), ['last_refresh_error_code', 'last_refresh_failed_at'], 'refresh failure columns exist');
  await expectError(
    () => q("update public.kb_documents set last_refresh_error_code = 'bad' where true"),
    /check constraint/,
  );
  await q(
    "update public.kb_documents set last_refresh_error_code = 'REQUEST_TIMEOUT', last_refresh_failed_at = now()",
  );
  r = await db.query(`
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'kb_ingestion_runs' and column_name = 'target_path_ids'`);
  eq(r.rows.length, 1, 'kb_ingestion_runs.target_path_ids exists');

  r = await db.query('select count(*)::int as n from public.standards_catalogue');
  eq(r.rows[0].n, 11, 'seed catalogue count is 11');
  await expectError(
    () =>
      q(`
        insert into public.standards_catalogue
          (is_number, title, publication_year, category, description, official_reference_url, last_verified_at, review_status)
        values ('IS 2:2020', 'Type check title', 2020, 'Unknown Category',
          '1234567890123456789012345678901234567890', 'https://standards.bis.gov.in/x', '2026-01-01', 'published')`),
    /check constraint/,
  );

  // -------------------------------------------------------------------------
  // 10. Function inventory and execute privileges.
  // -------------------------------------------------------------------------
  r = await db.query(`
    select p.proname,
           has_function_privilege('service_role', p.oid, 'execute') as svc,
           has_function_privilege('authenticated', p.oid, 'execute') as auth,
           has_function_privilege('anon', p.oid, 'execute') as anon
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'kb_%_v1' and p.prokind = 'f'
    order by 1`);
  eq(r.rows.length, 18, '18 kb_*_v1 functions exist');
  for (const row of r.rows) {
    eq(row.svc, true, `${row.proname} executable by service_role`);
    eq(row.auth, false, `${row.proname} not executable by authenticated`);
    eq(row.anon, false, `${row.proname} not executable by anon`);
  }

  // Downstream checks must see the objects created by the migrations.
  for (const name of [
    'kb_admin_source_create_v1',
    'kb_admin_source_set_status_v1',
    'kb_chat_append_messages_v1',
    'kb_chunk_set_embedding_v1',
    'kb_embedding_candidates_v1',
    'kb_original_guide_upsert_v1',
    'kb_vector_search_v1',
  ]) {
    ok(r.rows.some((row) => row.proname === name), `${name} exists`);
  }

  console.log(`PASS ${checks} checks against an isolated disposable PostgreSQL database`);
} finally {
  await db.close();
}
