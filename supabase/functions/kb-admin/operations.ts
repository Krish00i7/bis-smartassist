import { ApiError, StoreError, ValidationError } from './errors.ts';
import type { ValidationIssue } from './errors.ts';
import type {
  JsonObject,
  KbRunDispatchResult,
  KbSourcePathRow,
  KbSourceRow,
  KbStore,
  LogError,
  PathPatchFields,
  RpcWriteOutcome,
  SourcePatchFields,
} from './types.ts';
import {
  isPlainObject,
  isValidUuid,
  parseDeletePayload,
  parseDocumentsListPayload,
  parseEmbedPendingPayload,
  parseEmptyPayload,
  parseErrorsListPayload,
  parsePathCreatePayload,
  parsePathSetStatusPayload,
  parsePathUpdatePayload,
  parseRunsListPayload,
  parseSourceIdPayload,
  parseSourcesCreatePayload,
  parseSourcesUpdatePayload,
  parseSourceSetStatusPayload,
  parseStartManualRunPayload,
  parseVerifyEvidencePayload,
} from './validation.ts';
import type { VerifyEvidenceInput } from './validation.ts';

export interface OperationContext {
  actorId: string;
  store: KbStore;
  now: () => Date;
  logError: LogError;
  dispatchIngest?: (runId: string) => Promise<KbRunDispatchResult>;
  dispatchEmbed?: (limit?: number) => Promise<import('./types.ts').KbEmbedDispatchResult>;
  ingestEnabled?: boolean;
}

export const KNOWN_ACTIONS = [
  'sources.list',
  'sources.create',
  'sources.update',
  'sources.set_status',
  'sources.delete',
  'paths.list',
  'paths.create',
  'paths.update',
  'paths.verify_evidence',
  'paths.set_status',
  'paths.delete',
  'runs.list',
  'runs.get',
  'runs.start_manual',
  'documents.list',
  'documents.list_versions',
  'documents.embed_pending',
  'errors.list',
] as const;

export type KnownAction = (typeof KNOWN_ACTIONS)[number];
const KNOWN_ACTION_SET: ReadonlySet<string> = new Set(KNOWN_ACTIONS);
const WRITE_ACTIONS: ReadonlySet<string> = new Set([
  'sources.create',
  'sources.update',
  'sources.set_status',
  'sources.delete',
  'paths.create',
  'paths.update',
  'paths.verify_evidence',
  'paths.set_status',
  'paths.delete',
  'runs.start_manual',
  'documents.embed_pending',
]);
const AUDITED_ACTIONS: ReadonlySet<string> = new Set([
  'sources.set_status',
  'paths.set_status',
  'paths.verify_evidence',
]);

export function isKnownAction(action: string): action is KnownAction {
  return KNOWN_ACTION_SET.has(action);
}

export function isWriteAction(action: string): boolean {
  return WRITE_ACTIONS.has(action);
}

export function isAuditedAction(action: string): boolean {
  return AUDITED_ACTIONS.has(action);
}

function targetTypeForAction(action: string): string | null {
  if (action === 'sources.set_status') return 'kb_source';
  if (action === 'paths.set_status' || action === 'paths.verify_evidence') return 'kb_source_path';
  return null;
}

function targetIdForPayload(action: string, payload: unknown): string | null {
  if (!isPlainObject(payload)) return null;
  const key = action === 'sources.set_status' ? 'source_id' : 'path_id';
  const value = payload[key];
  return isValidUuid(value) ? value : null;
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

function toAuditSafeEnum(value: unknown, allowed: readonly string[]): string | undefined {
  return typeof value === 'string' && allowed.includes(value) ? value : undefined;
}

// ---------------------------------------------------------------------------
// Rejected-attempt audit helpers
// ---------------------------------------------------------------------------
async function recordRejectedAudit(
  ctx: OperationContext,
  action: string,
  targetType: string,
  targetId: string | null,
  reasonCodes: string[],
  extra?: JsonObject,
): Promise<void> {
  const details: JsonObject = {
    outcome: 'rejected',
    reason_code: reasonCodes[0] ?? 'REJECTED',
    reason_codes: reasonCodes,
  };
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined) details[key] = value;
    }
  }
  try {
    await ctx.store.insertAudit({
      actor_user_id: ctx.actorId,
      action,
      target_type: targetType,
      target_id: targetId,
      details,
    });
  } catch (error) {
    ctx.logError({
      event: 'kb_admin_rejected_audit_failed',
      action,
      target_type: targetType,
      error_name: errorName(error),
    });
  }
}

export async function auditRejectedEnvelope(
  action: string,
  payload: unknown,
  ctx: OperationContext,
): Promise<void> {
  if (!isAuditedAction(action)) return;
  const targetType = targetTypeForAction(action);
  if (!targetType) return;
  await recordRejectedAudit(ctx, action, targetType, targetIdForPayload(action, payload), [
    'INVALID_REQUEST',
  ]);
}

// ---------------------------------------------------------------------------
// Outcome mapping helpers
// ---------------------------------------------------------------------------
function isRowOutcome(outcome: RpcWriteOutcome<unknown>): boolean {
  return outcome.outcome === 'created' || outcome.outcome === 'updated' || outcome.outcome === 'unchanged';
}

function requireOutcomeRow<Row>(
  outcome: RpcWriteOutcome<Row>,
  operation: string,
): Row {
  if (!outcome.row) throw new StoreError(operation);
  return outcome.row;
}

function sourceNotFound(): ApiError {
  return new ApiError(404, 'SOURCE_NOT_FOUND', 'The source was not found.');
}

function pathNotFound(): ApiError {
  return new ApiError(404, 'PATH_NOT_FOUND', 'The path was not found.');
}

function conflictError(): ApiError {
  return new ApiError(
    409,
    'CONFLICT',
    'The record changed during this request. Reload the data and try again.',
  );
}

function lastApprovedPathError(): ApiError {
  return new ApiError(
    409,
    'LAST_APPROVED_PATH',
    'An approved source must keep at least one fully verified approved path.',
  );
}

function mapSourceError(outcome: RpcWriteOutcome<KbSourceRow>): ApiError {
  if (outcome.outcome === 'not_found') return sourceNotFound();
  if (outcome.outcome === 'conflict') return conflictError();
  if (outcome.outcome === 'in_use') {
    return new ApiError(
      409,
      'SOURCE_IN_USE',
      'The source has ingestion runs or documents. Delete is not allowed.',
      { runs: outcome.runs ?? 0, documents: outcome.documents ?? 0 },
    );
  }
  switch (outcome.reason) {
    case 'SOURCE_ATTRIBUTION_INCOMPLETE':
      return new ApiError(
        422,
        'SOURCE_ATTRIBUTION_INCOMPLETE',
        'An approved or paused source needs attribution name, attribution text, and an HTTPS terms URL.',
      );
    case 'NO_APPROVED_PATH':
      return new ApiError(
        422,
        'NO_APPROVED_PATH',
        'An approved source needs at least one approved path with all three checks verified.',
      );
    case 'INVALID_SOURCE_TRANSITION':
      return new ApiError(
        409,
        'INVALID_SOURCE_TRANSITION',
        'This source status change is not allowed.',
      );
    default:
      return new ApiError(422, 'REJECTED', 'The change was rejected by a database rule.');
  }
}

function approvalIssueLabels(codes: string[] | undefined): string[] {
  const labels: string[] = [];
  for (const code of codes ?? []) {
    let label: string | null = null;
    if (code === 'PUBLIC_ACCESS_NOT_VERIFIED') label = 'public access';
    if (
      code === 'COLLECTION_PERMISSION_EVIDENCE_INCOMPLETE' ||
      code === 'COLLECTION_PERMISSION_NOT_VERIFIED'
    ) {
      label = 'collection permission';
    }
    if (
      code === 'AI_PROCESSING_PERMISSION_EVIDENCE_INCOMPLETE' ||
      code === 'AI_PROCESSING_PERMISSION_NOT_VERIFIED'
    ) {
      label = 'AI processing permission';
    }
    if (label && !labels.includes(label)) labels.push(label);
  }
  return labels;
}

function evidenceIssuesFromCodes(codes: string[] | undefined): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const code of codes ?? []) {
    if (code === 'COLLECTION_EVIDENCE_INCONSISTENT') {
      issues.push({ field: 'collection_permission_basis', code: 'EVIDENCE_INCONSISTENT' });
    } else if (code === 'COLLECTION_REFERENCE_TOO_SHORT') {
      issues.push({ field: 'collection_permission_reference', code: 'TOO_SHORT' });
    } else if (code === 'COLLECTION_RECORDED_AT_REQUIRED') {
      issues.push({ field: 'collection_permission_recorded_at', code: 'REQUIRED' });
    } else if (code === 'AI_EVIDENCE_INCONSISTENT') {
      issues.push({ field: 'ai_processing_permission_basis', code: 'EVIDENCE_INCONSISTENT' });
    } else if (code === 'AI_REFERENCE_TOO_SHORT') {
      issues.push({ field: 'ai_processing_permission_reference', code: 'TOO_SHORT' });
    } else if (code === 'AI_RECORDED_AT_REQUIRED') {
      issues.push({ field: 'ai_processing_permission_recorded_at', code: 'REQUIRED' });
    }
  }
  if (issues.length === 0) {
    issues.push({ field: 'payload', code: 'EVIDENCE_INVALID' });
  }
  return issues;
}

function mapPathError(
  outcome: RpcWriteOutcome<KbSourcePathRow>,
  options: {
    action: 'paths.create' | 'paths.update' | 'paths.verify_evidence' | 'paths.set_status' | 'paths.delete';
    patch?: PathPatchFields;
    check?: VerifyEvidenceInput['check'];
  },
): ApiError {
  if (outcome.outcome === 'not_found') {
    return options.action === 'paths.create' ? sourceNotFound() : pathNotFound();
  }
  if (outcome.outcome === 'in_use') {
    return new ApiError(
      409,
      'PATH_HAS_DOCUMENTS',
      'The path has documents. This change is not allowed.',
      { documents: outcome.documents ?? 0 },
    );
  }
  if (outcome.outcome === 'conflict') {
    if (outcome.reason === 'PATH_ALREADY_EXISTS') {
      return new ApiError(409, 'PATH_ALREADY_EXISTS', 'This path already exists for the source.');
    }
    return conflictError();
  }

  switch (outcome.reason) {
    case 'EVIDENCE_INVALID':
      return new ApiError(422, 'EVIDENCE_INVALID', 'The permission evidence is invalid.', {
        issues: evidenceIssuesFromCodes(outcome.reason_codes),
      });
    case 'REFERENCE_IS_REVIEW_NOTE': {
      const field =
        options.patch?.collection_permission_reference !== undefined
          ? 'collection_permission_reference'
          : 'ai_processing_permission_reference';
      return new ApiError(
        422,
        'REFERENCE_IS_REVIEW_NOTE',
        'The source review note cannot be used as permission evidence.',
        { issues: [{ field, code: 'REFERENCE_IS_REVIEW_NOTE' }] },
      );
    }
    case 'APPROVAL_CHECKS_INCOMPLETE': {
      const labels = approvalIssueLabels(outcome.reason_codes);
      return new ApiError(
        422,
        'APPROVAL_CHECKS_INCOMPLETE',
        'Approval requires all three checks to be verified. Incomplete or unverified checks: ' +
          labels.join(', ') +
          '.',
        { missing_checks: labels, reason_codes: outcome.reason_codes ?? [] },
      );
    }
    case 'EVIDENCE_NOT_RECORDED': {
      const message =
        options.check === 'ai_processing'
          ? 'AI processing permission evidence must be recorded before it can be verified.'
          : 'Collection permission evidence must be recorded before it can be verified.';
      return new ApiError(422, 'EVIDENCE_NOT_RECORDED', message, {
        reason_codes: outcome.reason_codes ?? [],
      });
    }
    case 'INVALID_PATH_TRANSITION':
      return new ApiError(409, 'INVALID_PATH_TRANSITION', 'This path status change is not allowed.');
    case 'LAST_APPROVED_PATH':
      return lastApprovedPathError();
    default:
      return new ApiError(422, 'REJECTED', 'The change was rejected by a database rule.');
  }
}

// ---------------------------------------------------------------------------
// sources.*
// ---------------------------------------------------------------------------
async function sourcesList(ctx: OperationContext): Promise<unknown> {
  const [sources, statusRows] = await Promise.all([
    ctx.store.listSources(),
    ctx.store.listPathStatusRows(),
  ]);
  const counts = new Map<string, { total: number; pending: number; approved: number; rejected: number }>();
  for (const row of statusRows) {
    const entry = counts.get(row.source_id) ?? { total: 0, pending: 0, approved: 0, rejected: 0 };
    entry.total += 1;
    if (row.status === 'pending' || row.status === 'approved' || row.status === 'rejected') {
      entry[row.status] += 1;
    }
    counts.set(row.source_id, entry);
  }
  return {
    sources: sources.map((source) => ({
      ...source,
      path_counts: counts.get(source.id) ?? { total: 0, pending: 0, approved: 0, rejected: 0 },
    })),
  };
}

async function sourcesCreate(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseSourcesCreatePayload(payload);
  const result = await ctx.store.createSource({
    actorId: ctx.actorId,
    name: input.name,
    attribution_name: input.attribution_name,
    attribution_text: input.attribution_text,
    terms_url: input.terms_url,
    review_note: input.review_note,
  });
  if (isRowOutcome(result)) {
    return { source: requireOutcomeRow(result, 'createSource') };
  }
  throw mapSourceError(result);
}

async function sourcesUpdate(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseSourcesUpdatePayload(payload);
  const patch: SourcePatchFields = {};
  if (input.patch.name !== undefined) patch.name = input.patch.name;
  if (input.patch.attribution_name !== undefined) patch.attribution_name = input.patch.attribution_name;
  if (input.patch.attribution_text !== undefined) patch.attribution_text = input.patch.attribution_text;
  if (input.patch.terms_url !== undefined) patch.terms_url = input.patch.terms_url;
  if (input.patch.review_note !== undefined) patch.review_note = input.patch.review_note;

  const result = await ctx.store.updateSource({
    actorId: ctx.actorId,
    sourceId: input.source_id,
    expectedUpdatedAt: input.expected_updated_at,
    patch,
  });
  if (isRowOutcome(result)) {
    return { source: requireOutcomeRow(result, 'updateSource') };
  }
  throw mapSourceError(result);
}

async function safeGetSourceStatus(ctx: OperationContext, sourceId: string): Promise<string | undefined> {
  try {
    const row = await ctx.store.getSource(sourceId);
    return row?.status;
  } catch {
    return undefined;
  }
}

async function sourcesSetStatus(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const action = 'sources.set_status';
  const targetType = 'kb_source';
  let input;
  try {
    input = parseSourceSetStatusPayload(payload);
  } catch (error) {
    if (error instanceof ValidationError) {
      await recordRejectedAudit(ctx, action, targetType, targetIdForPayload(action, payload), [
        'INVALID_PAYLOAD',
      ]);
      throw new ApiError(400, 'INVALID_PAYLOAD', 'The request payload is invalid.', {
        issues: error.issues,
      });
    }
    throw error;
  }

  const result = await ctx.store.setSourceStatus({
    actorId: ctx.actorId,
    sourceId: input.source_id,
    expectedUpdatedAt: input.expected_updated_at,
    toStatus: input.status,
  });
  if (isRowOutcome(result)) {
    return { source: requireOutcomeRow(result, 'setSourceStatus') };
  }

  if (result.outcome === 'rejected' || result.outcome === 'conflict') {
    const fromStatus = await safeGetSourceStatus(ctx, input.source_id);
    const extra: JsonObject = { from_status: fromStatus, to_status: input.status };
    if (result.outcome === 'conflict') {
      await recordRejectedAudit(ctx, action, targetType, input.source_id, ['CONCURRENT_MODIFICATION'], extra);
    } else {
      await recordRejectedAudit(
        ctx,
        action,
        targetType,
        input.source_id,
        [result.reason ?? 'REJECTED'],
        extra,
      );
    }
  }
  throw mapSourceError(result);
}

async function sourcesDelete(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseDeletePayload(payload, 'source_id');
  const result = await ctx.store.deleteSource({
    actorId: ctx.actorId,
    sourceId: input.id,
    expectedUpdatedAt: input.expected_updated_at,
  });
  if (result.outcome === 'deleted') {
    return { deleted: true, id: result.id ?? input.id };
  }
  throw mapSourceError(result);
}

// ---------------------------------------------------------------------------
// paths.*
// ---------------------------------------------------------------------------
async function pathsList(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseSourceIdPayload(payload, 'source_id');
  const source = await ctx.store.getSource(input.id);
  if (!source) throw sourceNotFound();
  const paths = await ctx.store.listPathsBySource(input.id);
  return { paths };
}

async function pathsCreate(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parsePathCreatePayload(payload);
  const result = await ctx.store.createPath({
    actorId: ctx.actorId,
    sourceId: input.source_id,
    path: input.path,
  });
  if (isRowOutcome(result)) {
    return { path: requireOutcomeRow(result, 'createPath') };
  }
  throw mapPathError(result, { action: 'paths.create' });
}

async function pathsUpdate(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parsePathUpdatePayload(payload);
  const patch: PathPatchFields = {};
  if (input.path !== undefined) patch.path = input.path;
  if (input.collection_permission_basis !== undefined) {
    patch.collection_permission_basis = input.collection_permission_basis;
  }
  if (input.collection_permission_reference !== undefined) {
    patch.collection_permission_reference = input.collection_permission_reference;
  }
  if (input.collection_permission_recorded_at !== undefined) {
    patch.collection_permission_recorded_at = input.collection_permission_recorded_at;
  }
  if (input.ai_processing_permission_basis !== undefined) {
    patch.ai_processing_permission_basis = input.ai_processing_permission_basis;
  }
  if (input.ai_processing_permission_reference !== undefined) {
    patch.ai_processing_permission_reference = input.ai_processing_permission_reference;
  }
  if (input.ai_processing_permission_recorded_at !== undefined) {
    patch.ai_processing_permission_recorded_at = input.ai_processing_permission_recorded_at;
  }

  const result = await ctx.store.updatePath({
    actorId: ctx.actorId,
    pathId: input.path_id,
    expectedUpdatedAt: input.expected_updated_at,
    patch,
  });
  if (isRowOutcome(result)) {
    return { path: requireOutcomeRow(result, 'updatePath') };
  }
  throw mapPathError(result, { action: 'paths.update', patch });
}

async function safeGetPathStatus(ctx: OperationContext, pathId: string): Promise<string | undefined> {
  try {
    const row = await ctx.store.getPath(pathId);
    return row?.status;
  } catch {
    return undefined;
  }
}

async function pathsVerifyEvidence(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const action = 'paths.verify_evidence';
  const targetType = 'kb_source_path';
  let input: VerifyEvidenceInput;
  try {
    input = parseVerifyEvidencePayload(payload);
  } catch (error) {
    if (error instanceof ValidationError) {
      const safeExtra: JsonObject = {};
      if (isPlainObject(payload)) {
        const safeCheck = toAuditSafeEnum(payload.check, ['public_access', 'collection', 'ai_processing']);
        if (safeCheck) safeExtra.check = safeCheck;
        if (safeCheck === 'public_access') {
          const safeDecision = toAuditSafeEnum(payload.decision, ['verified', 'blocked', 'unverified']);
          if (safeDecision) safeExtra.decision = safeDecision;
        } else if (safeCheck) {
          const safeDecision = toAuditSafeEnum(payload.decision, ['verified', 'unverified']);
          if (safeDecision) safeExtra.decision = safeDecision;
        }
      }
      await recordRejectedAudit(ctx, action, targetType, targetIdForPayload(action, payload), [
        'INVALID_PAYLOAD',
      ], safeExtra);
      throw new ApiError(400, 'INVALID_PAYLOAD', 'The request payload is invalid.', {
        issues: error.issues,
      });
    }
    throw error;
  }

  const result = await ctx.store.verifyPathEvidence({
    actorId: ctx.actorId,
    pathId: input.path_id,
    expectedUpdatedAt: input.expected_updated_at,
    check: input.check,
    decision: input.decision,
    evidenceUrl: input.evidence_url ?? null,
  });
  if (isRowOutcome(result)) {
    return { path: requireOutcomeRow(result, 'verifyPathEvidence') };
  }

  if (result.outcome === 'rejected' || result.outcome === 'conflict') {
    const extra: JsonObject = { check: input.check, decision: input.decision };
    if (result.outcome === 'conflict') {
      await recordRejectedAudit(ctx, action, targetType, input.path_id, ['CONCURRENT_MODIFICATION'], extra);
    } else if (result.reason === 'EVIDENCE_NOT_RECORDED') {
      await recordRejectedAudit(
        ctx,
        action,
        targetType,
        input.path_id,
        result.reason_codes && result.reason_codes.length > 0
          ? result.reason_codes
          : ['EVIDENCE_NOT_RECORDED'],
        extra,
      );
    } else {
      await recordRejectedAudit(ctx, action, targetType, input.path_id, [
        result.reason ?? 'REJECTED',
      ], extra);
    }
  }
  throw mapPathError(result, { action: 'paths.verify_evidence', check: input.check });
}

async function pathsSetStatus(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const action = 'paths.set_status';
  const targetType = 'kb_source_path';
  let input;
  try {
    input = parsePathSetStatusPayload(payload);
  } catch (error) {
    if (error instanceof ValidationError) {
      await recordRejectedAudit(ctx, action, targetType, targetIdForPayload(action, payload), [
        'INVALID_PAYLOAD',
      ]);
      throw new ApiError(400, 'INVALID_PAYLOAD', 'The request payload is invalid.', {
        issues: error.issues,
      });
    }
    throw error;
  }

  const result = await ctx.store.setPathStatus({
    actorId: ctx.actorId,
    pathId: input.path_id,
    expectedUpdatedAt: input.expected_updated_at,
    toStatus: input.status,
  });
  if (isRowOutcome(result)) {
    return { path: requireOutcomeRow(result, 'setPathStatus') };
  }

  if (result.outcome === 'rejected' || result.outcome === 'conflict') {
    const fromStatus = await safeGetPathStatus(ctx, input.path_id);
    const extra: JsonObject = { from_status: fromStatus, to_status: input.status };
    if (result.outcome === 'conflict') {
      await recordRejectedAudit(ctx, action, targetType, input.path_id, ['CONCURRENT_MODIFICATION'], extra);
    } else if (result.reason === 'APPROVAL_CHECKS_INCOMPLETE') {
      await recordRejectedAudit(ctx, action, targetType, input.path_id, ['APPROVAL_CHECKS_INCOMPLETE'], extra);
    } else {
      await recordRejectedAudit(ctx, action, targetType, input.path_id, [
        result.reason ?? 'REJECTED',
      ], extra);
    }
  }
  throw mapPathError(result, { action: 'paths.set_status' });
}

async function pathsDelete(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseDeletePayload(payload, 'path_id');
  const result = await ctx.store.deletePath({
    actorId: ctx.actorId,
    pathId: input.id,
    expectedUpdatedAt: input.expected_updated_at,
  });
  if (result.outcome === 'deleted') {
    return { deleted: true, id: result.id ?? input.id };
  }
  throw mapPathError(result, { action: 'paths.delete' });
}

// ---------------------------------------------------------------------------
// runs.*, documents.*, errors.list
// ---------------------------------------------------------------------------
function sanitizeText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, maxLength);
}

function sanitizeRunErrors(errors: unknown): JsonObject[] {
  if (!Array.isArray(errors)) return [];
  const out: JsonObject[] = [];
  for (const entry of errors) {
    if (!isPlainObject(entry)) continue;
    const safe: JsonObject = {};
    const url = sanitizeText(entry.url, 2000);
    const stage = sanitizeText(entry.stage, 80);
    const code = sanitizeText(entry.code, 80);
    const message = sanitizeText(entry.message, 500);
    const at = sanitizeText(entry.at, 80);
    if (url !== undefined) safe.url = url;
    if (stage !== undefined) safe.stage = stage;
    if (code !== undefined) safe.code = code;
    if (message !== undefined) safe.message = message;
    if (at !== undefined) safe.at = at;
    out.push(safe);
  }
  return out;
}

function countErrors(errors: unknown): number {
  return Array.isArray(errors) ? errors.length : 0;
}

async function runsList(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseRunsListPayload(payload);
  const runs = await ctx.store.listRuns({
    sourceId: input.source_id,
    limit: input.limit,
    offset: input.offset,
  });
  return {
    runs: runs.map((run) => {
      const { errors, ...rest } = run;
      return { ...rest, error_count: countErrors(errors) };
    }),
  };
}

function pathChecksComplete(path: KbSourcePathRow): boolean {
  return (
    path.public_access_status === 'verified' &&
    path.public_access_checked_at !== null &&
    path.public_access_verified_by !== null &&
    path.collection_permission_basis !== 'not_established' &&
    path.collection_permission_reference.trim().length >= 10 &&
    path.collection_permission_recorded_at !== null &&
    path.collection_evidence_verified_by !== null &&
    path.collection_evidence_verified_at !== null &&
    path.ai_processing_permission_basis !== 'not_established' &&
    path.ai_processing_permission_reference.trim().length >= 10 &&
    path.ai_processing_permission_recorded_at !== null &&
    path.ai_evidence_verified_by !== null &&
    path.ai_evidence_verified_at !== null
  );
}

async function runsStartManual(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseStartManualRunPayload(payload);
  if (ctx.ingestEnabled !== true) {
    throw new ApiError(
      503,
      'INGEST_DISABLED',
      'Ingestion is disabled. Enable KB_INGEST_ENABLED on the functions before starting a run.',
    );
  }
  const source = await ctx.store.getSource(input.source_id);
  if (!source) throw sourceNotFound();
  if (source.status !== 'approved') {
    throw new ApiError(
      422,
      'SOURCE_NOT_APPROVED',
      'Manual ingestion needs an approved source. Approve the source first.',
    );
  }
  if (source.include_pdf !== false) {
    throw new ApiError(422, 'PDF_NOT_ALLOWED', 'PDF ingestion is not allowed in this pilot.');
  }
  const paths = await ctx.store.listPathsBySource(source.id);
  const eligible = paths.filter((path) => path.status === 'approved' && pathChecksComplete(path));
  if (eligible.length === 0) {
    throw new ApiError(
      422,
      'NO_APPROVED_PATHS',
      'Manual ingestion needs at least one approved path with all three checks verified.',
    );
  }
  let targetPathIds: string[] | null = null;
  if (input.target_path_ids && input.target_path_ids.length > 0) {
    const eligibleIds = new Set(eligible.map((path) => path.id));
    if (input.target_path_ids.some((id) => !eligibleIds.has(id))) {
      throw new ApiError(
        422,
        'INVALID_TARGET_PATHS',
        'Every target path must be an approved path for this source with all three checks verified.',
      );
    }
    targetPathIds = input.target_path_ids;
  }
  if (await ctx.store.hasActiveRun()) {
    throw new ApiError(
      409,
      'RUN_ALREADY_ACTIVE',
      'An ingestion run is already queued or running. Wait for it to finish.',
    );
  }

  let run;
  try {
    run = await ctx.store.insertQueuedRun({
      sourceId: source.id,
      requestedBy: ctx.actorId,
      maxPages: input.max_pages,
      requestDelayMs: input.request_delay_ms,
      targetPathIds,
    });
  } catch (error) {
    if (error instanceof StoreError && error.pgCode === '23505') {
      throw new ApiError(
        409,
        'RUN_ALREADY_ACTIVE',
        'An ingestion run is already queued or running. Wait for it to finish.',
      );
    }
    throw error;
  }

  try {
    await ctx.store.insertAudit({
      actor_user_id: ctx.actorId,
      action: 'runs.start_manual',
      target_type: 'kb_ingestion_run',
      target_id: run.id,
      details: {
        outcome: 'accepted',
        source_id: source.id,
        max_pages: input.max_pages,
        request_delay_ms: input.request_delay_ms,
        target_path_ids: targetPathIds,
      },
    });
  } catch (error) {
    ctx.logError({
      event: 'kb_admin_run_audit_failed',
      run_id: run.id,
      error_name: errorName(error),
    });
  }

  const failDispatch = async (code: string): Promise<never> => {
    const safeCode =
      code === 'WORKER_NOT_CONFIGURED'
        ? 'WORKER_NOT_CONFIGURED'
        : code === 'INGEST_DISABLED'
          ? 'INGEST_DISABLED'
          : 'WORKER_UNAVAILABLE';
    const runErrorMessage =
      safeCode === 'INGEST_DISABLED'
        ? 'Ingestion is disabled. No page was fetched.'
        : 'The ingestion worker could not be started. No page was fetched.';
    const errorEntryMessage =
      safeCode === 'INGEST_DISABLED'
        ? 'Ingestion is disabled on the worker.'
        : safeCode === 'WORKER_NOT_CONFIGURED'
          ? 'The ingestion worker secret is not configured.'
          : 'The ingestion worker could not be started.';
    const responseMessage =
      safeCode === 'WORKER_NOT_CONFIGURED'
        ? 'The ingestion worker secret is not configured. The run was marked failed and no page was fetched.'
        : safeCode === 'INGEST_DISABLED'
          ? 'Ingestion is disabled on the worker. The run was marked failed and no page was fetched.'
          : 'The ingestion worker could not be started. The run was marked failed and no page was fetched.';
    try {
      await ctx.store.markRunDispatchFailed({
        runId: run.id,
        finishedAt: ctx.now().toISOString(),
        errorMessage: runErrorMessage,
        errorEntry: {
          stage: 'dispatch',
          code: safeCode,
          message: errorEntryMessage,
          at: ctx.now().toISOString(),
        },
      });
    } catch (error) {
      ctx.logError({
        event: 'kb_admin_run_fail_update_failed',
        run_id: run.id,
        error_name: errorName(error),
      });
    }
    throw new ApiError(503, safeCode, responseMessage);
  };

  if (!ctx.dispatchIngest) return failDispatch('WORKER_NOT_CONFIGURED');

  let dispatched: KbRunDispatchResult;
  try {
    dispatched = await ctx.dispatchIngest(run.id);
  } catch (error) {
    ctx.logError({ event: 'kb_admin_dispatch_failed', run_id: run.id, error_name: errorName(error) });
    return failDispatch('WORKER_UNAVAILABLE');
  }
  if (!dispatched.ok) {
    const code =
      dispatched.code === 'WORKER_NOT_CONFIGURED'
        ? 'WORKER_NOT_CONFIGURED'
        : dispatched.code === 'INGEST_DISABLED'
          ? 'INGEST_DISABLED'
          : 'WORKER_UNAVAILABLE';
    return failDispatch(code);
  }

  return {
    run: { ...run, source_name: source.name, error_count: 0 },
  };
}

async function runsGet(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseSourceIdPayload(payload, 'run_id');
  const run = await ctx.store.getRun(input.id);
  if (!run) throw new ApiError(404, 'RUN_NOT_FOUND', 'The ingestion run was not found.');
  const safeErrors = sanitizeRunErrors(run.errors);
  return {
    run: { ...run, errors: safeErrors, error_count: safeErrors.length },
  };
}

async function documentsList(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseDocumentsListPayload(payload);
  const documents = await ctx.store.listDocuments({
    sourceId: input.source_id,
    status: input.status,
    limit: input.limit,
    offset: input.offset,
  });
  return { documents };
}

async function documentsListVersions(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseSourceIdPayload(payload, 'document_id');
  const doc = await ctx.store.getDocument(input.id);
  if (!doc) throw new ApiError(404, 'DOCUMENT_NOT_FOUND', 'The document was not found.');
  const versions = await ctx.store.listDocumentVersions(doc.id);
  return {
    document: {
      id: doc.id,
      source_id: doc.source_id,
      path: doc.path,
      url: doc.url,
      title: doc.title,
      status: doc.status,
      last_http_status: doc.last_http_status,
      last_fetched_at: doc.last_fetched_at,
      last_success_at: doc.last_success_at,
    },
    versions,
  };
}

async function documentsEmbedPending(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseEmbedPendingPayload(payload);
  if (!ctx.dispatchEmbed) {
    throw new ApiError(
      503,
      'WORKER_NOT_CONFIGURED',
      'The embedding worker is not configured. Set KB_WORKER_SECRET on the functions.',
    );
  }
  let result;
  try {
    result = await ctx.dispatchEmbed(input.limit);
  } catch (error) {
    ctx.logError({ event: 'kb_admin_embed_dispatch_failed', error_name: errorName(error) });
    throw new ApiError(503, 'WORKER_UNAVAILABLE', 'The embedding worker could not be reached.');
  }
  if (!result.ok) {
    if (result.code === 'AI_NOT_CONFIGURED') {
      throw new ApiError(
        503,
        'AI_NOT_CONFIGURED',
        'The AI service is not configured on the server. Set GEMINI_API_KEY on the Edge Functions.',
      );
    }
    if (result.code === 'WORKER_NOT_CONFIGURED') {
      throw new ApiError(503, 'WORKER_NOT_CONFIGURED', 'The embedding worker is not configured.');
    }
    throw new ApiError(503, 'WORKER_UNAVAILABLE', 'The embedding worker could not complete the request.');
  }
  return { embed: result.data ?? {} };
}

async function errorsList(payload: unknown, ctx: OperationContext): Promise<unknown> {
  const input = parseErrorsListPayload(payload);
  const scanLimit = Math.min(Math.max(input.limit * 2, 50), 200);
  const runRows = await ctx.store.listErrorRuns({
    runId: input.run_id,
    sourceId: input.source_id,
    scanLimit,
  });
  const runErrors: JsonObject[] = [];
  for (const run of runRows) {
    const safe = sanitizeRunErrors(run.errors);
    for (const error of safe) {
      if (runErrors.length >= input.limit) break;
      runErrors.push({
        run_id: run.id,
        source_id: run.source_id,
        source_name: run.source_name,
        run_status: run.status,
        error,
      });
    }
    if (runErrors.length >= input.limit) break;
  }
  const failedDocs = await ctx.store.listFailedDocuments({
    runId: input.run_id,
    sourceId: input.source_id,
    limit: input.limit,
  });
  return { run_errors: runErrors, failed_documents: failedDocs };
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------
export async function dispatchAction(
  action: string,
  payload: unknown,
  ctx: OperationContext,
): Promise<unknown> {
  switch (action) {
    case 'sources.list':
      parseEmptyPayload(payload);
      return sourcesList(ctx);
    case 'sources.create':
      return sourcesCreate(payload, ctx);
    case 'sources.update':
      return sourcesUpdate(payload, ctx);
    case 'sources.set_status':
      return sourcesSetStatus(payload, ctx);
    case 'sources.delete':
      return sourcesDelete(payload, ctx);
    case 'paths.list':
      return pathsList(payload, ctx);
    case 'paths.create':
      return pathsCreate(payload, ctx);
    case 'paths.update':
      return pathsUpdate(payload, ctx);
    case 'paths.verify_evidence':
      return pathsVerifyEvidence(payload, ctx);
    case 'paths.set_status':
      return pathsSetStatus(payload, ctx);
    case 'paths.delete':
      return pathsDelete(payload, ctx);
    case 'runs.list':
      return runsList(payload, ctx);
    case 'runs.get':
      return runsGet(payload, ctx);
    case 'runs.start_manual':
      return runsStartManual(payload, ctx);
    case 'documents.list':
      return documentsList(payload, ctx);
    case 'documents.list_versions':
      return documentsListVersions(payload, ctx);
    case 'documents.embed_pending':
      return documentsEmbedPending(payload, ctx);
    case 'errors.list':
      return errorsList(payload, ctx);
    default:
      throw new ApiError(400, 'UNKNOWN_ACTION', 'The requested action is not supported.');
  }
}
