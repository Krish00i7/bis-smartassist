import { buildTextChunks } from './chunk.ts';
import { IngestError, SafeFetchError } from './errors.ts';
import { extractHtml } from './extraction.ts';
import { sha256Hex } from './hash.ts';
import { parseRobots } from './robots.ts';
import { safeFetchText } from './safe-fetch.ts';
import type {
  JsonObject,
  KbDocumentRow,
  KbIngestDeps,
  KbIngestionRunRow,
  KbSourcePathRow,
  RunUpdatePatch,
} from './types.ts';
import { EXACT_ORIGIN, validateCanonicalPathInput } from './validation.ts';

export const PILOT_MAX_PAGES = 15;
export const DEFAULT_REQUEST_DELAY_MS = 1000;
const MIN_REQUEST_DELAY_MS = 500;
const MAX_REQUEST_DELAY_MS = 10000;
const ROBOTS_MAX_BYTES = 512 * 1024;
const MAX_RUN_ERRORS = 100;

export function pathApprovalIssueCodes(path: KbSourcePathRow): string[] {
  const codes: string[] = [];
  if (
    path.public_access_status !== 'verified' ||
    path.public_access_checked_at === null ||
    path.public_access_verified_by === null
  ) {
    codes.push('PUBLIC_ACCESS_NOT_VERIFIED');
  }
  const collectionReady =
    path.collection_permission_basis !== 'not_established' &&
    path.collection_permission_reference.trim().length >= 10 &&
    path.collection_permission_recorded_at !== null;
  if (!collectionReady) {
    codes.push('COLLECTION_PERMISSION_EVIDENCE_INCOMPLETE');
  } else if (
    path.collection_evidence_verified_by === null ||
    path.collection_evidence_verified_at === null
  ) {
    codes.push('COLLECTION_PERMISSION_NOT_VERIFIED');
  }
  const aiReady =
    path.ai_processing_permission_basis !== 'not_established' &&
    path.ai_processing_permission_reference.trim().length >= 10 &&
    path.ai_processing_permission_recorded_at !== null;
  if (!aiReady) {
    codes.push('AI_PROCESSING_PERMISSION_EVIDENCE_INCOMPLETE');
  } else if (path.ai_evidence_verified_by === null || path.ai_evidence_verified_at === null) {
    codes.push('AI_PROCESSING_PERMISSION_NOT_VERIFIED');
  }
  return codes;
}

function isStoredPathCanonical(path: string): boolean {
  const result = validateCanonicalPathInput(path);
  return result.ok && result.path === path;
}

interface RunState {
  pages_attempted: number;
  pages_succeeded: number;
  pages_failed: number;
  pages_skipped: number;
  documents_created: number;
  documents_updated: number;
  documents_unchanged: number;
  chunks_created: number;
  errors: JsonObject[];
}

function clampRequestDelay(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_REQUEST_DELAY_MS;
  return Math.min(MAX_REQUEST_DELAY_MS, Math.max(MIN_REQUEST_DELAY_MS, Math.round(value)));
}

function addRunError(
  state: RunState,
  deps: KbIngestDeps,
  url: string | null,
  stage: string,
  code: string,
  message: string,
): void {
  if (state.errors.length >= MAX_RUN_ERRORS) return;
  const entry: JsonObject = {
    stage: stage.slice(0, 80),
    code: code.slice(0, 80),
    message: message.slice(0, 500),
    at: deps.config.now().toISOString(),
  };
  if (url) entry.url = url.slice(0, 2000);
  state.errors.push(entry);
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

function describeFetchError(error: unknown): {
  code: string;
  message: string;
  stage: string;
  httpStatus: number | null;
  docStatus: 'failed' | 'blocked';
} {
  if (error instanceof SafeFetchError) {
    const stage =
      error.code.startsWith('REDIRECT') || error.code.startsWith('URL_')
        ? 'validate'
        : error.code === 'ROBOTS_DISALLOWED'
          ? 'robots'
          : 'fetch';
    return {
      code: error.code,
      message: error.message,
      stage,
      httpStatus: error.httpStatus,
      docStatus: error.blocked ? 'blocked' : 'failed',
    };
  }
  return {
    code: 'FETCH_FAILED',
    message: 'The page could not be fetched.',
    stage: 'fetch',
    httpStatus: null,
    docStatus: 'failed',
  };
}

async function persistProgress(runId: string, state: RunState, deps: KbIngestDeps): Promise<void> {
  const patch: RunUpdatePatch = {
    pages_attempted: state.pages_attempted,
    pages_succeeded: state.pages_succeeded,
    pages_failed: state.pages_failed,
    pages_skipped: state.pages_skipped,
    documents_created: state.documents_created,
    documents_updated: state.documents_updated,
    documents_unchanged: state.documents_unchanged,
    chunks_created: state.chunks_created,
    errors: state.errors,
  };
  await deps.store.updateRun(runId, patch);
}

async function upsertDocumentStatus(
  deps: KbIngestDeps,
  run: KbIngestionRunRow,
  pathRow: KbSourcePathRow,
  input: {
    status: string;
    title: string;
    contentType: string;
    lastHttpStatus: number | null;
    fetchedAt: string | null;
    lastSuccessAt: string | null;
  },
  existingId: string | null,
): Promise<void> {
  const url = EXACT_ORIGIN + pathRow.path;
  if (existingId) {
    const patch: Record<string, unknown> = {
      status: input.status,
      last_http_status: input.lastHttpStatus,
      last_run_id: run.id,
    };
    if (input.title.length > 0) patch.title = input.title;
    if (input.contentType === 'text/html' || input.contentType === 'application/xhtml+xml') {
      patch.content_type = input.contentType;
    }
    if (input.fetchedAt !== null) patch.last_fetched_at = input.fetchedAt;
    if (input.lastSuccessAt !== null) patch.last_success_at = input.lastSuccessAt;
    await deps.store.updateDocument(existingId, patch);
    return;
  }
  await deps.store.insertDocument({
    source_id: run.source_id,
    path_id: pathRow.id,
    path: pathRow.path,
    url,
    title: input.title,
    content_type: input.contentType,
    status: input.status,
    last_http_status: input.lastHttpStatus,
    first_seen_run_id: run.id,
    last_run_id: run.id,
    first_seen_at: input.fetchedAt ?? deps.config.now().toISOString(),
    last_fetched_at: input.fetchedAt,
    last_success_at: input.lastSuccessAt,
  });
}

/** Records a failed refresh without changing the last successful content state. */
async function recordRefreshFailure(
  deps: KbIngestDeps,
  run: KbIngestionRunRow,
  doc: KbDocumentRow,
  code: string,
): Promise<void> {
  await deps.store.updateDocument(doc.id, {
    last_refresh_failed_at: deps.config.now().toISOString(),
    last_refresh_error_code: code.slice(0, 80).toUpperCase(),
    last_run_id: run.id,
  });
}

async function hasStoredVersion(deps: KbIngestDeps, doc: KbDocumentRow): Promise<boolean> {
  try {
    return (await deps.store.getLatestVersion(doc.id)) !== null;
  } catch {
    return false;
  }
}

export async function processRun(runId: string, deps: KbIngestDeps): Promise<void> {
  const logError = deps.logError;
  let run: KbIngestionRunRow | null;
  try {
    run = await deps.store.getRun(runId);
  } catch (error) {
    logError({ event: 'kb_ingest_run_load_failed', run_id: runId, error_name: errorName(error) });
    return;
  }
  if (!run || run.status !== 'queued') return;

  let claimedResult: KbIngestionRunRow | null;
  try {
    claimedResult = await deps.store.claimRun(runId, deps.config.now().toISOString());
  } catch (error) {
    logError({ event: 'kb_ingest_claim_failed', run_id: runId, error_name: errorName(error) });
    return;
  }
  if (!claimedResult) return;
  const claimed: KbIngestionRunRow = claimedResult;

  const state: RunState = {
    pages_attempted: claimed.pages_attempted ?? 0,
    pages_succeeded: claimed.pages_succeeded ?? 0,
    pages_failed: claimed.pages_failed ?? 0,
    pages_skipped: claimed.pages_skipped ?? 0,
    documents_created: claimed.documents_created ?? 0,
    documents_updated: claimed.documents_updated ?? 0,
    documents_unchanged: claimed.documents_unchanged ?? 0,
    chunks_created: claimed.chunks_created ?? 0,
    errors: Array.isArray(claimed.errors)
      ? (claimed.errors.filter((entry): entry is JsonObject => typeof entry === 'object' && entry !== null).slice(0, MAX_RUN_ERRORS))
      : [],
  };

  const startedMs = deps.config.now().getTime();
  let finished = false;

  async function finishRun(status: string, errorMessage: string | null): Promise<void> {
    if (finished) return;
    finished = true;
    const patch: RunUpdatePatch = {
      status,
      finished_at: deps.config.now().toISOString(),
      pages_attempted: state.pages_attempted,
      pages_succeeded: state.pages_succeeded,
      pages_failed: state.pages_failed,
      pages_skipped: state.pages_skipped,
      documents_created: state.documents_created,
      documents_updated: state.documents_updated,
      documents_unchanged: state.documents_unchanged,
      chunks_created: state.chunks_created,
      errors: state.errors,
      error_message: errorMessage === null ? null : errorMessage.slice(0, 1000),
    };
    await deps.store.updateRun(claimed.id, patch);
    logError({
      event: 'kb_ingest_run_finished',
      run_id: claimed.id,
      source_id: claimed.source_id,
      status,
      pages_attempted: state.pages_attempted,
      pages_succeeded: state.pages_succeeded,
      pages_failed: state.pages_failed,
      pages_skipped: state.pages_skipped,
      chunks_created: state.chunks_created,
    });
  }

  try {
    const source = await deps.store.getSource(claimed.source_id);
    if (!source || source.status !== 'approved' || source.include_pdf !== false) {
      addRunError(
        state,
        deps,
        null,
        'validate',
        'SOURCE_NOT_APPROVED',
        'The source is missing or not approved for HTML ingestion.',
      );
      await finishRun('failed', 'The source is not approved for ingestion. No page was fetched.');
      return;
    }

    const allPaths = await deps.store.listPathsBySource(claimed.source_id);
    const eligible: KbSourcePathRow[] = [];
    for (const pathRow of allPaths) {
      if (pathRow.status !== 'approved') continue;
      const url = EXACT_ORIGIN + pathRow.path;
      if (!isStoredPathCanonical(pathRow.path)) {
        state.pages_skipped += 1;
        addRunError(
          state,
          deps,
          url,
          'validate',
          'PATH_NOT_CANONICAL',
          'The stored path is not canonical and was not fetched.',
        );
        continue;
      }
      const issues = pathApprovalIssueCodes(pathRow);
      if (issues.length > 0) {
        state.pages_skipped += 1;
        addRunError(
          state,
          deps,
          url,
          'validate',
          'PATH_CHECKS_INCOMPLETE',
          'The approved path is missing a verified permission check and was not fetched.',
        );
        continue;
      }
      eligible.push(pathRow);
    }
    eligible.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

    const targetIds =
      Array.isArray(claimed.target_path_ids) && claimed.target_path_ids.length > 0
        ? new Set(claimed.target_path_ids)
        : null;
    const candidates = targetIds
      ? eligible.filter((pathRow) => targetIds.has(pathRow.id))
      : eligible;

    const pageCap = Math.min(
      PILOT_MAX_PAGES,
      Number.isInteger(claimed.max_pages) && claimed.max_pages > 0 ? claimed.max_pages : PILOT_MAX_PAGES,
    );
    const workList = candidates.slice(0, pageCap);
    if (workList.length === 0) {
      addRunError(
        state,
        deps,
        null,
        'validate',
        'NO_ELIGIBLE_PATHS',
        'The source has no approved path with all three checks verified.',
      );
      await finishRun('failed', 'No eligible approved path was found. No page was fetched.');
      return;
    }

    const allowedPaths = new Set(eligible.map((pathRow) => pathRow.path));

    let robotsPolicy;
    try {
      const robotsResult = await safeFetchText({
        path: '/robots.txt',
        purpose: 'robots',
        allowedPaths,
        maxBytes: Math.min(deps.config.maxHtmlBytes, ROBOTS_MAX_BYTES),
        timeoutMs: deps.config.requestTimeoutMs,
        userAgent: deps.config.userAgent,
        resolveHost: deps.resolveHost,
        pinnedFetch: deps.pinnedFetch,
      });
      robotsPolicy = parseRobots(robotsResult.html, deps.config.userAgent);
    } catch (error) {
      const info = describeFetchError(error);
      addRunError(state, deps, EXACT_ORIGIN + '/robots.txt', 'robots', info.code, info.message);
      await finishRun(
        'failed',
        'robots.txt could not be fetched safely, so no page was fetched.',
      );
      return;
    }

    const crawlDelayMs = robotsPolicy.crawlDelayMs ?? 0;
    const delayMs = Math.max(clampRequestDelay(claimed.request_delay_ms), crawlDelayMs);
    let stoppedEarly = false;

    for (let index = 0; index < workList.length; index += 1) {
      const pathRow = workList[index];
      const url = EXACT_ORIGIN + pathRow.path;
      const existingDoc = await deps.store.getDocumentByUrl(claimed.source_id, url);

      if (!robotsPolicy.isAllowed(pathRow.path)) {
        state.pages_skipped += 1;
        addRunError(
          state,
          deps,
          url,
          'robots',
          'ROBOTS_DISALLOWED',
          'robots.txt disallows this path. The page was not fetched.',
        );
        try {
          if (existingDoc && (await hasStoredVersion(deps, existingDoc))) {
            await recordRefreshFailure(deps, claimed, existingDoc, 'ROBOTS_DISALLOWED');
          } else {
            await upsertDocumentStatus(
              deps,
              claimed,
              pathRow,
              {
                status: 'blocked',
                title: existingDoc?.title ?? '',
                contentType: 'text/html',
                lastHttpStatus: existingDoc?.last_http_status ?? null,
                fetchedAt: existingDoc?.last_fetched_at ?? null,
                lastSuccessAt: null,
              },
              existingDoc?.id ?? null,
            );
          }
        } catch (error) {
          addRunError(state, deps, url, 'store', 'STORE_FAILED', 'The blocked document status could not be saved.');
          logError({ event: 'kb_ingest_document_save_failed', run_id: claimed.id, error_name: errorName(error) });
        }
        await persistProgress(claimed.id, state, deps);
        continue;
      }

      if (deps.config.now().getTime() - startedMs > deps.config.timeBudgetMs) {
        stoppedEarly = true;
        addRunError(
          state,
          deps,
          null,
          'budget',
          'TIME_BUDGET_EXHAUSTED',
          'The run time limit was reached. Remaining pages were not fetched.',
        );
        state.pages_skipped += workList.length - index;
        await persistProgress(claimed.id, state, deps);
        break;
      }

      await deps.sleep(delayMs);

      if (deps.config.now().getTime() - startedMs > deps.config.timeBudgetMs) {
        stoppedEarly = true;
        addRunError(
          state,
          deps,
          null,
          'budget',
          'TIME_BUDGET_EXHAUSTED',
          'The run time limit was reached. Remaining pages were not fetched.',
        );
        state.pages_skipped += workList.length - index;
        await persistProgress(claimed.id, state, deps);
        break;
      }

      state.pages_attempted += 1;
      const fetchedAt = deps.config.now().toISOString();

      let fetched;
      try {
        fetched = await safeFetchText({
          path: pathRow.path,
          purpose: 'page',
          allowedPaths,
          maxBytes: deps.config.maxHtmlBytes,
          timeoutMs: deps.config.requestTimeoutMs,
          userAgent: deps.config.userAgent,
          resolveHost: deps.resolveHost,
          pinnedFetch: deps.pinnedFetch,
          isPathAllowedByRobots: (path) => robotsPolicy.isAllowed(path),
        });
      } catch (error) {
        const info = describeFetchError(error);
        state.pages_failed += 1;
        addRunError(state, deps, url, info.stage, info.code, info.message);
        try {
          if (existingDoc && (await hasStoredVersion(deps, existingDoc))) {
            await recordRefreshFailure(deps, claimed, existingDoc, info.code);
          } else {
            await upsertDocumentStatus(
              deps,
              claimed,
              pathRow,
              {
                status: info.docStatus,
                title: existingDoc?.title ?? '',
                contentType: existingDoc?.content_type ?? 'text/html',
                lastHttpStatus: info.httpStatus,
                fetchedAt,
                lastSuccessAt: null,
              },
              existingDoc?.id ?? null,
            );
          }
        } catch (storeError) {
          addRunError(state, deps, url, 'store', 'STORE_FAILED', 'The failed document status could not be saved.');
          logError({
            event: 'kb_ingest_document_save_failed',
            run_id: claimed.id,
            error_name: errorName(storeError),
          });
        }
        await persistProgress(claimed.id, state, deps);
        continue;
      }

      const extracted = extractHtml(fetched.html);
      if (extracted.text.trim().length === 0) {
        state.pages_failed += 1;
        addRunError(
          state,
          deps,
          url,
          'extract',
          'NO_USABLE_TEXT',
          'No meaningful page text was found after cleaning.',
        );
        try {
          if (existingDoc && (await hasStoredVersion(deps, existingDoc))) {
            await recordRefreshFailure(deps, claimed, existingDoc, 'NO_USABLE_TEXT');
          } else {
            await upsertDocumentStatus(
              deps,
              claimed,
              pathRow,
              {
                status: 'failed',
                title: extracted.title || existingDoc?.title || '',
                contentType: fetched.contentType,
                lastHttpStatus: fetched.httpStatus,
                fetchedAt,
                lastSuccessAt: null,
              },
              existingDoc?.id ?? null,
            );
          }
        } catch (storeError) {
          addRunError(state, deps, url, 'store', 'STORE_FAILED', 'The failed document status could not be saved.');
          logError({
            event: 'kb_ingest_document_save_failed',
            run_id: claimed.id,
            error_name: errorName(storeError),
          });
        }
        await persistProgress(claimed.id, state, deps);
        continue;
      }

      let storedDocId: string | null = existingDoc?.id ?? null;
      try {
        const contentHash = await sha256Hex(extracted.text);
        const title = (extracted.title || existingDoc?.title || pathRow.path).slice(0, 300);
        let docId: string;
        let versionBase: number;

        if (!existingDoc) {
          const inserted = await deps.store.insertDocument({
            source_id: claimed.source_id,
            path_id: pathRow.id,
            path: pathRow.path,
            url,
            title,
            content_type: fetched.contentType,
            status: 'fetched',
            last_http_status: fetched.httpStatus,
            first_seen_run_id: claimed.id,
            last_run_id: claimed.id,
            first_seen_at: fetchedAt,
            last_fetched_at: fetchedAt,
            last_success_at: fetchedAt,
          });
          docId = inserted.id;
          storedDocId = inserted.id;
          versionBase = 0;
        } else {
          docId = existingDoc.id;
          storedDocId = existingDoc.id;
          const latest = await deps.store.getLatestVersion(docId);
          if (latest && latest.content_sha256 === contentHash) {
            await deps.store.updateDocument(docId, {
              status: 'unchanged',
              title,
              content_type: fetched.contentType,
              last_http_status: fetched.httpStatus,
              last_fetched_at: fetchedAt,
              last_success_at: fetchedAt,
              last_refresh_failed_at: null,
              last_refresh_error_code: null,
              last_run_id: claimed.id,
            });
            state.documents_unchanged += 1;
            state.pages_succeeded += 1;
            await persistProgress(claimed.id, state, deps);
            continue;
          }
          versionBase = latest ? latest.version_number : 0;
        }

        const chunks = await buildTextChunks(extracted.text, title);
        const wordCount = extracted.text.trim().split(/\s+/).filter(Boolean).length;
        const versionId = await deps.store.insertVersion({
          document_id: docId,
          run_id: claimed.id,
          version_number: versionBase + 1,
          content_sha256: contentHash,
          content_text: extracted.text,
          title,
          language: 'en',
          word_count: wordCount,
          char_count: extracted.text.length,
          http_status: fetched.httpStatus,
          fetched_at: fetchedAt,
        });

        try {
          await deps.store.insertChunks(
            versionId,
            chunks.map((chunk) => ({
              chunk_index: chunk.chunk_index,
              content: chunk.content,
              content_sha256: chunk.content_sha256,
              heading_path: chunk.heading_path,
              char_count: chunk.char_count,
              metadata: {
                source_url: url,
                final_url: fetched.finalUrl,
                start_char: chunk.metadata.start_char,
                end_char: chunk.metadata.end_char,
              },
            })),
          );
        } catch (chunkError) {
          try {
            await deps.store.deleteVersion(versionId);
          } catch {
            // Best-effort cleanup of a partial version.
          }
          throw chunkError;
        }

        await deps.store.updateDocument(docId, {
          status: 'fetched',
          title,
          content_type: fetched.contentType,
          last_http_status: fetched.httpStatus,
          last_fetched_at: fetchedAt,
          last_success_at: fetchedAt,
          last_refresh_failed_at: null,
          last_refresh_error_code: null,
          last_run_id: claimed.id,
        });

        if (existingDoc) {
          state.documents_updated += 1;
        } else {
          state.documents_created += 1;
        }
        state.chunks_created += chunks.length;
        state.pages_succeeded += 1;
      } catch (error) {
        state.pages_failed += 1;
        addRunError(state, deps, url, 'store', 'STORE_FAILED', 'The cleaned page content could not be stored.');
        logError({
          event: 'kb_ingest_store_failed',
          run_id: claimed.id,
          error_name: errorName(error),
        });
        try {
          if (existingDoc && (await hasStoredVersion(deps, existingDoc))) {
            await recordRefreshFailure(deps, claimed, existingDoc, 'STORE_FAILED');
          } else {
            await upsertDocumentStatus(
              deps,
              claimed,
              pathRow,
              {
                status: 'failed',
                title: existingDoc?.title ?? '',
                contentType: 'text/html',
                lastHttpStatus: fetched.httpStatus,
                fetchedAt,
                lastSuccessAt: null,
              },
              storedDocId,
            );
          }
        } catch {
          // Best-effort failure status.
        }
      }

      await persistProgress(claimed.id, state, deps);
    }

    const hasIssues =
      state.pages_failed > 0 || state.pages_skipped > 0 || state.errors.length > 0 || stoppedEarly;
    const status = !hasIssues ? 'succeeded' : state.pages_succeeded > 0 ? 'partial' : 'failed';
    const errorMessage =
      status === 'succeeded'
        ? null
        : stoppedEarly
          ? 'The run stopped because the time limit was reached before all pages were processed.'
          : status === 'partial'
            ? 'The run finished with page errors or skipped pages. See the stored errors.'
            : 'No page was ingested. See the stored errors.';
    await finishRun(status, errorMessage);
  } catch (error) {
    if (!finished) {
      if (error instanceof IngestError) {
        addRunError(state, deps, null, error.stage, error.code, error.message);
      } else {
        addRunError(
          state,
          deps,
          null,
          'worker',
          'UNEXPECTED_ERROR',
          'The run stopped because of an unexpected worker error.',
        );
      }
      logError({
        event: 'kb_ingest_run_error',
        run_id: claimed.id,
        error_name: errorName(error),
      });
      try {
        await finishRun('failed', 'The run could not be completed. See the stored errors.');
      } catch (finishError) {
        logError({
          event: 'kb_ingest_finish_failed',
          run_id: claimed.id,
          error_name: errorName(finishError),
        });
      }
    }
  }
}
