import { StoreError } from '../errors.ts';
import type {
  AuditInsert,
  JsonObject,
  KbDocumentRow,
  KbDocumentSummary,
  KbDocumentVersionSummary,
  KbFailedDocumentSummary,
  KbIngestionRunRow,
  KbRunWithSource,
  KbSourcePathRow,
  KbSourceRow,
  KbStore,
  ListDocumentsOptions,
  ListErrorRunsOptions,
  ListFailedDocumentsOptions,
  ListRunsOptions,
  PathCreateRpcInput,
  PathDeleteRpcInput,
  PathSetStatusRpcInput,
  PathStatusCountRow,
  PathUpdateRpcInput,
  PathVerifyEvidenceRpcInput,
  KbRunCreateInput,
  ProfileRoleRow,
  RpcWriteOutcome,
  RunFailureUpdate,
  SourceCreateRpcInput,
  SourceDeleteRpcInput,
  SourceSetStatusRpcInput,
  SourceUpdateRpcInput,
} from '../types.ts';

type FakeVersion = KbDocumentVersionSummary & { content_text?: string };

function clone<T>(value: T): T {
  return structuredClone(value);
}

const SOURCE_PATCH_FIELDS = [
  'name',
  'attribution_name',
  'attribution_text',
  'terms_url',
  'review_note',
] as const;

const PATH_PATCH_FIELDS = [
  'path',
  'collection_permission_basis',
  'collection_permission_reference',
  'collection_permission_recorded_at',
  'ai_processing_permission_basis',
  'ai_processing_permission_reference',
  'ai_processing_permission_recorded_at',
] as const;

function approvalIssueCodes(path: KbSourcePathRow): string[] {
  const codes: string[] = [];
  const publicOk =
    path.public_access_status === 'verified' &&
    path.public_access_checked_at !== null &&
    path.public_access_verified_by !== null;
  if (!publicOk) codes.push('PUBLIC_ACCESS_NOT_VERIFIED');

  const collectionEvidence =
    path.collection_permission_basis !== 'not_established' &&
    path.collection_permission_reference.trim().length >= 10 &&
    path.collection_permission_recorded_at !== null;
  const collectionVerified =
    path.collection_evidence_verified_by !== null && path.collection_evidence_verified_at !== null;
  if (!collectionEvidence) codes.push('COLLECTION_PERMISSION_EVIDENCE_INCOMPLETE');
  else if (!collectionVerified) codes.push('COLLECTION_PERMISSION_NOT_VERIFIED');

  const aiEvidence =
    path.ai_processing_permission_basis !== 'not_established' &&
    path.ai_processing_permission_reference.trim().length >= 10 &&
    path.ai_processing_permission_recorded_at !== null;
  const aiVerified = path.ai_evidence_verified_by !== null && path.ai_evidence_verified_at !== null;
  if (!aiEvidence) codes.push('AI_PROCESSING_PERMISSION_EVIDENCE_INCOMPLETE');
  else if (!aiVerified) codes.push('AI_PROCESSING_PERMISSION_NOT_VERIFIED');

  return codes;
}

function sourceAttributionComplete(source: KbSourceRow): boolean {
  return (
    source.attribution_name.trim().length >= 2 &&
    source.attribution_text.trim().length >= 10 &&
    /^https:\/\//.test(source.terms_url)
  );
}

export class FakeKbStore implements KbStore {
  profiles: Map<string, { role: unknown }> = new Map();
  sources: Map<string, KbSourceRow> = new Map();
  paths: Map<string, KbSourcePathRow> = new Map();
  runs: KbIngestionRunRow[] = [];
  documents: KbDocumentRow[] = [];
  versions: FakeVersion[] = [];
  chunkCounts: Map<string, number> = new Map();
  audit: AuditInsert[] = [];
  edgeAuditInserts: AuditInsert[] = [];
  rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  logs: Record<string, unknown>[] = [];

  failNextAuditInsert = false;
  failProfileLookup = false;
  failListSources = false;
  private tick = 0;
  private baseMs = Date.parse('2026-12-20T09:00:00.000Z');

  private nextTimestamp(): string {
    this.tick += 1;
    return new Date(this.baseMs + this.tick * 1000).toISOString();
  }

  private sourceName(sourceId: string): string | null {
    return this.sources.get(sourceId)?.name ?? null;
  }

  private recordRpc(name: string, args: Record<string, unknown>): void {
    this.rpcCalls.push({ name, args: clone(args) });
  }

  private assertActor(actorId: string): void {
    const profile = this.profiles.get(actorId);
    const role = profile?.role;
    if (typeof role !== 'string' || role.trim().toLowerCase() !== 'admin') {
      throw new StoreError('rpcActor', '42501');
    }
  }

  private appendAcceptedAudit(
    actorId: string,
    action: string,
    targetType: string,
    targetId: string | null,
    details: JsonObject,
  ): string {
    this.audit.push({
      actor_user_id: actorId,
      action,
      target_type: targetType,
      target_id: targetId,
      details: clone(details),
    });
    return crypto.randomUUID();
  }

  private hasApprovedPath(sourceId: string, excludePathId: string | null): boolean {
    for (const path of this.paths.values()) {
      if (path.source_id !== sourceId) continue;
      if (excludePathId && path.id === excludePathId) continue;
      if (path.status === 'approved' && approvalIssueCodes(path).length === 0) return true;
    }
    return false;
  }

  private assertSourceConstraints(row: KbSourceRow): void {
    if (row.include_pdf !== false) throw new StoreError('fakeSource', '23514');
    if (row.status !== 'draft' && !sourceAttributionComplete(row)) {
      throw new StoreError('fakeSource', '23514');
    }
    const nameLen = row.name.trim().length;
    if (nameLen < 2 || nameLen > 80) throw new StoreError('fakeSource', '23514');
  }

  private assertPathConstraints(row: KbSourcePathRow): void {
    const publicOk =
      (row.public_access_status === 'not_checked' &&
        row.public_access_checked_at === null &&
        row.public_access_verified_by === null &&
        row.public_access_evidence_url === '') ||
      (row.public_access_status === 'verified' &&
        row.public_access_checked_at !== null &&
        row.public_access_verified_by !== null &&
        (row.public_access_evidence_url === '' ||
          row.public_access_evidence_url.startsWith('https://'))) ||
      row.public_access_status === 'blocked';
    if (!publicOk) throw new StoreError('fakePath', '23514');

    const collectionOk =
      (row.collection_permission_basis === 'not_established' &&
        row.collection_permission_reference === '' &&
        row.collection_permission_recorded_at === null &&
        row.collection_evidence_verified_by === null &&
        row.collection_evidence_verified_at === null) ||
      (row.collection_permission_basis !== 'not_established' &&
        row.collection_permission_reference.trim().length >= 10 &&
        row.collection_permission_recorded_at !== null &&
        ((row.collection_evidence_verified_by === null &&
          row.collection_evidence_verified_at === null) ||
          (row.collection_evidence_verified_by !== null &&
            row.collection_evidence_verified_at !== null)));
    if (!collectionOk) throw new StoreError('fakePath', '23514');

    const aiOk =
      (row.ai_processing_permission_basis === 'not_established' &&
        row.ai_processing_permission_reference === '' &&
        row.ai_processing_permission_recorded_at === null &&
        row.ai_evidence_verified_by === null &&
        row.ai_evidence_verified_at === null) ||
      (row.ai_processing_permission_basis !== 'not_established' &&
        row.ai_processing_permission_reference.trim().length >= 10 &&
        row.ai_processing_permission_recorded_at !== null &&
        ((row.ai_evidence_verified_by === null && row.ai_evidence_verified_at === null) ||
          (row.ai_evidence_verified_by !== null && row.ai_evidence_verified_at !== null)));
    if (!aiOk) throw new StoreError('fakePath', '23514');

    if (row.status === 'approved') {
      const approvedOk = approvalIssueCodes(row).length === 0;
      if (!approvedOk) throw new StoreError('fakePath', '23514');
    }
  }

  async getProfileRole(userId: string): Promise<ProfileRoleRow | null> {
    if (this.failProfileLookup) throw new StoreError('getProfileRole', '08006');
    const row = this.profiles.get(userId);
    return row ? { role: row.role } : null;
  }

  async listSources(): Promise<KbSourceRow[]> {
    if (this.failListSources) throw new StoreError('listSources', '42P01');
    return [...this.sources.values()]
      .map(clone)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  }

  async getSource(id: string): Promise<KbSourceRow | null> {
    const row = this.sources.get(id);
    return row ? clone(row) : null;
  }

  async createSource(input: SourceCreateRpcInput): Promise<RpcWriteOutcome<KbSourceRow>> {
    this.recordRpc('kb_admin_source_create_v1', {
      p_actor: input.actorId,
      p_name: input.name,
      p_attribution_name: input.attribution_name,
      p_attribution_text: input.attribution_text,
      p_terms_url: input.terms_url,
      p_review_note: input.review_note,
    });
    this.assertActor(input.actorId);
    const timestamp = this.nextTimestamp();
    const row: KbSourceRow = {
      id: crypto.randomUUID(),
      name: input.name,
      status: 'draft',
      attribution_name: input.attribution_name,
      attribution_text: input.attribution_text,
      terms_url: input.terms_url,
      review_note: input.review_note,
      include_pdf: false,
      created_by: input.actorId,
      updated_by: input.actorId,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.assertSourceConstraints(row);
    this.sources.set(row.id, row);
    const auditId = this.appendAcceptedAudit(input.actorId, 'sources.create', 'kb_source', row.id, {
      outcome: 'accepted',
      initial_status: 'draft',
    });
    return { outcome: 'created', row: clone(row), audit_id: auditId };
  }

  async updateSource(input: SourceUpdateRpcInput): Promise<RpcWriteOutcome<KbSourceRow>> {
    this.recordRpc('kb_admin_source_update_v1', {
      p_actor: input.actorId,
      p_source_id: input.sourceId,
      p_expected_updated_at: input.expectedUpdatedAt,
      p_patch: input.patch,
    });
    this.assertActor(input.actorId);
    const prior = this.sources.get(input.sourceId);
    if (!prior) return { outcome: 'not_found' };
    if (prior.updated_at !== input.expectedUpdatedAt) {
      return { outcome: 'conflict', current_updated_at: prior.updated_at };
    }

    const next: KbSourceRow = { ...prior };
    for (const field of SOURCE_PATCH_FIELDS) {
      if (input.patch[field] !== undefined) {
        (next as unknown as Record<string, unknown>)[field] = input.patch[field];
      }
    }
    const changedFields: string[] = [];
    for (const field of SOURCE_PATCH_FIELDS) {
      if (next[field] !== prior[field]) changedFields.push(field);
    }
    if (changedFields.length === 0) return { outcome: 'unchanged', row: clone(prior) };

    if (next.status !== 'draft' && !sourceAttributionComplete(next)) {
      return { outcome: 'rejected', reason: 'SOURCE_ATTRIBUTION_INCOMPLETE' };
    }
    if (next.status === 'approved' && !this.hasApprovedPath(next.id, null)) {
      return { outcome: 'rejected', reason: 'NO_APPROVED_PATH' };
    }

    next.updated_by = input.actorId;
    next.updated_at = this.nextTimestamp();
    this.assertSourceConstraints(next);
    this.sources.set(next.id, next);
    const auditId = this.appendAcceptedAudit(input.actorId, 'sources.update', 'kb_source', next.id, {
      outcome: 'accepted',
      from_status: prior.status,
      to_status: next.status,
      changed_fields: changedFields,
    });
    return { outcome: 'updated', row: clone(next), audit_id: auditId };
  }

  async setSourceStatus(input: SourceSetStatusRpcInput): Promise<RpcWriteOutcome<KbSourceRow>> {
    this.recordRpc('kb_admin_source_set_status_v1', {
      p_actor: input.actorId,
      p_source_id: input.sourceId,
      p_expected_updated_at: input.expectedUpdatedAt,
      p_to_status: input.toStatus,
    });
    this.assertActor(input.actorId);
    const prior = this.sources.get(input.sourceId);
    if (!prior) return { outcome: 'not_found' };
    if (prior.updated_at !== input.expectedUpdatedAt) {
      return { outcome: 'conflict', current_updated_at: prior.updated_at };
    }

    const targetStatus = input.toStatus;
    if (targetStatus === 'approved') {
      if (prior.status === 'approved') {
        return { outcome: 'rejected', reason: 'INVALID_SOURCE_TRANSITION' };
      }
      if (!sourceAttributionComplete(prior)) {
        return { outcome: 'rejected', reason: 'SOURCE_ATTRIBUTION_INCOMPLETE' };
      }
      if (!this.hasApprovedPath(prior.id, null)) {
        return { outcome: 'rejected', reason: 'NO_APPROVED_PATH' };
      }
    } else {
      if (prior.status !== 'approved') {
        return { outcome: 'rejected', reason: 'INVALID_SOURCE_TRANSITION' };
      }
      if (!sourceAttributionComplete(prior)) {
        return { outcome: 'rejected', reason: 'SOURCE_ATTRIBUTION_INCOMPLETE' };
      }
    }

    const next: KbSourceRow = {
      ...prior,
      status: targetStatus,
      updated_by: input.actorId,
      updated_at: this.nextTimestamp(),
    };
    this.sources.set(next.id, next);
    const auditId = this.appendAcceptedAudit(
      input.actorId,
      'sources.set_status',
      'kb_source',
      next.id,
      { outcome: 'accepted', from_status: prior.status, to_status: next.status },
    );
    return { outcome: 'updated', row: clone(next), audit_id: auditId };
  }

  async deleteSource(input: SourceDeleteRpcInput): Promise<RpcWriteOutcome<KbSourceRow>> {
    this.recordRpc('kb_admin_source_delete_v1', {
      p_actor: input.actorId,
      p_source_id: input.sourceId,
      p_expected_updated_at: input.expectedUpdatedAt,
    });
    this.assertActor(input.actorId);
    const prior = this.sources.get(input.sourceId);
    if (!prior) return { outcome: 'not_found' };
    if (prior.updated_at !== input.expectedUpdatedAt) {
      return { outcome: 'conflict', current_updated_at: prior.updated_at };
    }

    const runs = this.runs.filter((run) => run.source_id === prior.id).length;
    const documents = this.documents.filter((doc) => doc.source_id === prior.id).length;
    if (runs > 0 || documents > 0) {
      return { outcome: 'in_use', runs, documents };
    }

    const pathIds = [...this.paths.values()]
      .filter((path) => path.source_id === prior.id)
      .map((path) => path.id)
      .sort();
    this.sources.delete(prior.id);
    for (const pathId of pathIds) {
      this.paths.delete(pathId);
      this.appendAcceptedAudit(input.actorId, 'paths.delete', 'kb_source_path', pathId, {
        outcome: 'accepted',
        cause: 'source_delete',
        source_id: prior.id,
      });
    }
    const auditId = this.appendAcceptedAudit(input.actorId, 'sources.delete', 'kb_source', prior.id, {
      outcome: 'accepted',
      cascaded_paths: pathIds.length,
    });
    return {
      outcome: 'deleted',
      id: prior.id,
      cascaded_paths: pathIds.length,
      audit_id: auditId,
    };
  }

  async listPathsBySource(sourceId: string): Promise<KbSourcePathRow[]> {
    return [...this.paths.values()]
      .filter((path) => path.source_id === sourceId)
      .map(clone)
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }

  async listPathStatusRows(): Promise<PathStatusCountRow[]> {
    return [...this.paths.values()].map((path) => ({
      source_id: path.source_id,
      status: path.status,
    }));
  }

  async getPath(id: string): Promise<KbSourcePathRow | null> {
    const row = this.paths.get(id);
    return row ? clone(row) : null;
  }

  async createPath(input: PathCreateRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>> {
    this.recordRpc('kb_admin_path_create_v1', {
      p_actor: input.actorId,
      p_source_id: input.sourceId,
      p_path: input.path,
    });
    this.assertActor(input.actorId);
    if (!this.sources.has(input.sourceId)) return { outcome: 'not_found' };
    for (const existing of this.paths.values()) {
      if (existing.source_id === input.sourceId && existing.path === input.path) {
        return { outcome: 'conflict', reason: 'PATH_ALREADY_EXISTS' };
      }
    }
    const timestamp = this.nextTimestamp();
    const row: KbSourcePathRow = {
      id: crypto.randomUUID(),
      source_id: input.sourceId,
      path: input.path,
      status: 'pending',
      public_access_status: 'not_checked',
      public_access_checked_at: null,
      public_access_verified_by: null,
      public_access_evidence_url: '',
      collection_permission_basis: 'not_established',
      collection_permission_reference: '',
      collection_permission_recorded_at: null,
      collection_evidence_verified_by: null,
      collection_evidence_verified_at: null,
      ai_processing_permission_basis: 'not_established',
      ai_processing_permission_reference: '',
      ai_processing_permission_recorded_at: null,
      ai_evidence_verified_by: null,
      ai_evidence_verified_at: null,
      created_by: input.actorId,
      updated_by: input.actorId,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.paths.set(row.id, row);
    const auditId = this.appendAcceptedAudit(input.actorId, 'paths.create', 'kb_source_path', row.id, {
      outcome: 'accepted',
      initial_status: 'pending',
    });
    return { outcome: 'created', row: clone(row), audit_id: auditId };
  }

  async updatePath(input: PathUpdateRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>> {
    this.recordRpc('kb_admin_path_update_v1', {
      p_actor: input.actorId,
      p_path_id: input.pathId,
      p_expected_updated_at: input.expectedUpdatedAt,
      p_patch: input.patch,
    });
    this.assertActor(input.actorId);
    const prior = this.paths.get(input.pathId);
    if (!prior) return { outcome: 'not_found' };
    const source = this.sources.get(prior.source_id);
    if (!source) return { outcome: 'not_found' };
    if (prior.updated_at !== input.expectedUpdatedAt) {
      return { outcome: 'conflict', current_updated_at: prior.updated_at };
    }

    const patch = input.patch;
    const pathChanged = patch.path !== undefined && patch.path !== prior.path;

    let next: KbSourcePathRow;
    let collectionChanged: boolean;
    let aiChanged: boolean;

    if (pathChanged) {
      const documents = this.documents.filter((doc) => doc.path_id === input.pathId).length;
      if (documents > 0) return { outcome: 'in_use', documents };
      next = {
        ...prior,
        path: patch.path as string,
        status: 'pending',
        public_access_status: 'not_checked',
        public_access_checked_at: null,
        public_access_verified_by: null,
        public_access_evidence_url: '',
        collection_permission_basis: 'not_established',
        collection_permission_reference: '',
        collection_permission_recorded_at: null,
        collection_evidence_verified_by: null,
        collection_evidence_verified_at: null,
        ai_processing_permission_basis: 'not_established',
        ai_processing_permission_reference: '',
        ai_processing_permission_recorded_at: null,
        ai_evidence_verified_by: null,
        ai_evidence_verified_at: null,
      };
      if (patch.collection_permission_basis !== undefined) {
        next.collection_permission_basis = patch.collection_permission_basis;
      }
      if (patch.collection_permission_reference !== undefined) {
        next.collection_permission_reference = patch.collection_permission_reference;
      }
      if (patch.collection_permission_recorded_at !== undefined) {
        next.collection_permission_recorded_at = patch.collection_permission_recorded_at;
      }
      if (patch.ai_processing_permission_basis !== undefined) {
        next.ai_processing_permission_basis = patch.ai_processing_permission_basis;
      }
      if (patch.ai_processing_permission_reference !== undefined) {
        next.ai_processing_permission_reference = patch.ai_processing_permission_reference;
      }
      if (patch.ai_processing_permission_recorded_at !== undefined) {
        next.ai_processing_permission_recorded_at = patch.ai_processing_permission_recorded_at;
      }
      collectionChanged = true;
      aiChanged = true;
    } else {
      collectionChanged =
        (patch.collection_permission_basis !== undefined &&
          patch.collection_permission_basis !== prior.collection_permission_basis) ||
        (patch.collection_permission_reference !== undefined &&
          patch.collection_permission_reference !== prior.collection_permission_reference) ||
        (patch.collection_permission_recorded_at !== undefined &&
          patch.collection_permission_recorded_at !== prior.collection_permission_recorded_at);
      aiChanged =
        (patch.ai_processing_permission_basis !== undefined &&
          patch.ai_processing_permission_basis !== prior.ai_processing_permission_basis) ||
        (patch.ai_processing_permission_reference !== undefined &&
          patch.ai_processing_permission_reference !== prior.ai_processing_permission_reference) ||
        (patch.ai_processing_permission_recorded_at !== undefined &&
          patch.ai_processing_permission_recorded_at !== prior.ai_processing_permission_recorded_at);
      if (!collectionChanged && !aiChanged) return { outcome: 'unchanged', row: clone(prior) };
      next = {
        ...prior,
        collection_permission_basis:
          patch.collection_permission_basis ?? prior.collection_permission_basis,
        collection_permission_reference:
          patch.collection_permission_reference ?? prior.collection_permission_reference,
        collection_permission_recorded_at:
          patch.collection_permission_recorded_at !== undefined
            ? patch.collection_permission_recorded_at
            : prior.collection_permission_recorded_at,
        ai_processing_permission_basis:
          patch.ai_processing_permission_basis ?? prior.ai_processing_permission_basis,
        ai_processing_permission_reference:
          patch.ai_processing_permission_reference ?? prior.ai_processing_permission_reference,
        ai_processing_permission_recorded_at:
          patch.ai_processing_permission_recorded_at !== undefined
            ? patch.ai_processing_permission_recorded_at
            : prior.ai_processing_permission_recorded_at,
      };
      if (collectionChanged) {
        next.collection_evidence_verified_by = null;
        next.collection_evidence_verified_at = null;
      }
      if (aiChanged) {
        next.ai_evidence_verified_by = null;
        next.ai_evidence_verified_at = null;
      }
      if (next.status === 'approved') next.status = 'pending';
    }

    const reasonCodes: string[] = [];
    if (next.collection_permission_basis === 'not_established') {
      if (next.collection_permission_reference !== '' || next.collection_permission_recorded_at !== null) {
        reasonCodes.push('COLLECTION_EVIDENCE_INCONSISTENT');
      }
    } else {
      if (next.collection_permission_reference.trim().length < 10) {
        reasonCodes.push('COLLECTION_REFERENCE_TOO_SHORT');
      }
      if (next.collection_permission_recorded_at === null) {
        reasonCodes.push('COLLECTION_RECORDED_AT_REQUIRED');
      }
    }
    if (next.ai_processing_permission_basis === 'not_established') {
      if (
        next.ai_processing_permission_reference !== '' ||
        next.ai_processing_permission_recorded_at !== null
      ) {
        reasonCodes.push('AI_EVIDENCE_INCONSISTENT');
      }
    } else {
      if (next.ai_processing_permission_reference.trim().length < 10) {
        reasonCodes.push('AI_REFERENCE_TOO_SHORT');
      }
      if (next.ai_processing_permission_recorded_at === null) {
        reasonCodes.push('AI_RECORDED_AT_REQUIRED');
      }
    }
    if (reasonCodes.length > 0) {
      return { outcome: 'rejected', reason: 'EVIDENCE_INVALID', reason_codes: reasonCodes };
    }

    const note = source.review_note.trim();
    if (note.length > 0) {
      if (
        (pathChanged || collectionChanged) &&
        next.collection_permission_reference.trim() === note
      ) {
        return { outcome: 'rejected', reason: 'REFERENCE_IS_REVIEW_NOTE' };
      }
      if ((pathChanged || aiChanged) && next.ai_processing_permission_reference.trim() === note) {
        return { outcome: 'rejected', reason: 'REFERENCE_IS_REVIEW_NOTE' };
      }
    }

    if (
      source.status === 'approved' &&
      prior.status === 'approved' &&
      next.status !== 'approved' &&
      !this.hasApprovedPath(source.id, prior.id)
    ) {
      return { outcome: 'rejected', reason: 'LAST_APPROVED_PATH' };
    }

    const changedFields: string[] = [];
    for (const field of PATH_PATCH_FIELDS) {
      if (next[field] !== prior[field]) changedFields.push(field);
    }
    next.updated_by = input.actorId;
    next.updated_at = this.nextTimestamp();
    this.assertPathConstraints(next);
    this.paths.set(next.id, next);
    const auditId = this.appendAcceptedAudit(input.actorId, 'paths.update', 'kb_source_path', next.id, {
      outcome: 'accepted',
      from_status: prior.status,
      to_status: next.status,
      path_changed: pathChanged,
      public_access_reset: pathChanged,
      collection_verification_reset: pathChanged || collectionChanged,
      ai_verification_reset: pathChanged || aiChanged,
      changed_fields: changedFields,
    });
    return { outcome: 'updated', row: clone(next), audit_id: auditId };
  }

  async verifyPathEvidence(
    input: PathVerifyEvidenceRpcInput,
  ): Promise<RpcWriteOutcome<KbSourcePathRow>> {
    this.recordRpc('kb_admin_path_verify_evidence_v1', {
      p_actor: input.actorId,
      p_path_id: input.pathId,
      p_expected_updated_at: input.expectedUpdatedAt,
      p_check: input.check,
      p_decision: input.decision,
      p_evidence_url: input.evidenceUrl,
    });
    this.assertActor(input.actorId);
    const prior = this.paths.get(input.pathId);
    if (!prior) return { outcome: 'not_found' };
    const source = this.sources.get(prior.source_id);
    if (!source) return { outcome: 'not_found' };
    if (prior.updated_at !== input.expectedUpdatedAt) {
      return { outcome: 'conflict', current_updated_at: prior.updated_at };
    }

    const now = this.nextTimestamp();
    const next: KbSourcePathRow = { ...prior };
    let evidenceChanged = false;
    const check = input.check;
    const decision = input.decision;

    if (check === 'public_access') {
      if (decision === 'verified') {
        const newUrl = input.evidenceUrl !== null ? input.evidenceUrl : prior.public_access_evidence_url;
        evidenceChanged = newUrl !== prior.public_access_evidence_url;
        next.public_access_status = 'verified';
        next.public_access_checked_at = now;
        next.public_access_verified_by = input.actorId;
        next.public_access_evidence_url = newUrl;
        if (
          prior.status === 'approved' &&
          (prior.public_access_status !== 'verified' || evidenceChanged)
        ) {
          next.status = 'pending';
        }
      } else if (decision === 'blocked') {
        const newUrl = input.evidenceUrl !== null ? input.evidenceUrl : prior.public_access_evidence_url;
        evidenceChanged = newUrl !== prior.public_access_evidence_url;
        next.public_access_status = 'blocked';
        next.public_access_checked_at = now;
        next.public_access_verified_by = null;
        next.public_access_evidence_url = newUrl;
        if (prior.status === 'approved') next.status = 'pending';
      } else {
        next.public_access_status = 'not_checked';
        next.public_access_checked_at = null;
        next.public_access_verified_by = null;
        next.public_access_evidence_url = '';
        if (prior.status === 'approved') next.status = 'pending';
      }
    } else if (check === 'collection') {
      if (decision === 'verified') {
        const reasonCodes: string[] = [];
        if (prior.collection_permission_basis === 'not_established') {
          reasonCodes.push('BASIS_NOT_ESTABLISHED');
        }
        if (prior.collection_permission_reference.trim().length < 10) {
          reasonCodes.push('REFERENCE_TOO_SHORT');
        }
        if (prior.collection_permission_recorded_at === null) {
          reasonCodes.push('RECORDED_AT_MISSING');
        }
        if (reasonCodes.length > 0) {
          return { outcome: 'rejected', reason: 'EVIDENCE_NOT_RECORDED', reason_codes: reasonCodes };
        }
        next.collection_evidence_verified_by = input.actorId;
        next.collection_evidence_verified_at = now;
      } else {
        next.collection_evidence_verified_by = null;
        next.collection_evidence_verified_at = null;
        if (prior.status === 'approved') next.status = 'pending';
      }
    } else {
      if (decision === 'verified') {
        const reasonCodes: string[] = [];
        if (prior.ai_processing_permission_basis === 'not_established') {
          reasonCodes.push('BASIS_NOT_ESTABLISHED');
        }
        if (prior.ai_processing_permission_reference.trim().length < 10) {
          reasonCodes.push('REFERENCE_TOO_SHORT');
        }
        if (prior.ai_processing_permission_recorded_at === null) {
          reasonCodes.push('RECORDED_AT_MISSING');
        }
        if (reasonCodes.length > 0) {
          return { outcome: 'rejected', reason: 'EVIDENCE_NOT_RECORDED', reason_codes: reasonCodes };
        }
        next.ai_evidence_verified_by = input.actorId;
        next.ai_evidence_verified_at = now;
      } else {
        next.ai_evidence_verified_by = null;
        next.ai_evidence_verified_at = null;
        if (prior.status === 'approved') next.status = 'pending';
      }
    }

    if (
      source.status === 'approved' &&
      prior.status === 'approved' &&
      next.status !== 'approved' &&
      !this.hasApprovedPath(source.id, prior.id)
    ) {
      return { outcome: 'rejected', reason: 'LAST_APPROVED_PATH' };
    }

    next.updated_by = input.actorId;
    next.updated_at = this.nextTimestamp();
    this.assertPathConstraints(next);
    this.paths.set(next.id, next);
    const auditId = this.appendAcceptedAudit(
      input.actorId,
      'paths.verify_evidence',
      'kb_source_path',
      next.id,
      {
        outcome: 'accepted',
        check,
        decision,
        previous_status: prior.status,
        new_status: next.status,
        evidence_changed: evidenceChanged,
      },
    );
    return { outcome: 'updated', row: clone(next), audit_id: auditId };
  }

  async setPathStatus(input: PathSetStatusRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>> {
    this.recordRpc('kb_admin_path_set_status_v1', {
      p_actor: input.actorId,
      p_path_id: input.pathId,
      p_expected_updated_at: input.expectedUpdatedAt,
      p_to_status: input.toStatus,
    });
    this.assertActor(input.actorId);
    const prior = this.paths.get(input.pathId);
    if (!prior) return { outcome: 'not_found' };
    const source = this.sources.get(prior.source_id);
    if (!source) return { outcome: 'not_found' };
    if (prior.updated_at !== input.expectedUpdatedAt) {
      return { outcome: 'conflict', current_updated_at: prior.updated_at };
    }

    if (input.toStatus === 'approved') {
      if (prior.status === 'approved') {
        return { outcome: 'rejected', reason: 'INVALID_PATH_TRANSITION' };
      }
      const issues = approvalIssueCodes(prior);
      if (issues.length > 0) {
        return {
          outcome: 'rejected',
          reason: 'APPROVAL_CHECKS_INCOMPLETE',
          reason_codes: issues,
        };
      }
    } else if (input.toStatus === 'rejected') {
      if (prior.status === 'rejected') {
        return { outcome: 'rejected', reason: 'INVALID_PATH_TRANSITION' };
      }
    } else if (prior.status === 'pending') {
      return { outcome: 'rejected', reason: 'INVALID_PATH_TRANSITION' };
    }

    if (
      source.status === 'approved' &&
      prior.status === 'approved' &&
      input.toStatus !== 'approved' &&
      !this.hasApprovedPath(source.id, prior.id)
    ) {
      return { outcome: 'rejected', reason: 'LAST_APPROVED_PATH' };
    }

    const next: KbSourcePathRow = {
      ...prior,
      status: input.toStatus,
      updated_by: input.actorId,
      updated_at: this.nextTimestamp(),
    };
    this.assertPathConstraints(next);
    this.paths.set(next.id, next);
    const auditId = this.appendAcceptedAudit(
      input.actorId,
      'paths.set_status',
      'kb_source_path',
      next.id,
      { outcome: 'accepted', from_status: prior.status, to_status: next.status },
    );
    return { outcome: 'updated', row: clone(next), audit_id: auditId };
  }

  async deletePath(input: PathDeleteRpcInput): Promise<RpcWriteOutcome<KbSourcePathRow>> {
    this.recordRpc('kb_admin_path_delete_v1', {
      p_actor: input.actorId,
      p_path_id: input.pathId,
      p_expected_updated_at: input.expectedUpdatedAt,
    });
    this.assertActor(input.actorId);
    const prior = this.paths.get(input.pathId);
    if (!prior) return { outcome: 'not_found' };
    const source = this.sources.get(prior.source_id);
    if (!source) return { outcome: 'not_found' };
    if (prior.updated_at !== input.expectedUpdatedAt) {
      return { outcome: 'conflict', current_updated_at: prior.updated_at };
    }

    const documents = this.documents.filter((doc) => doc.path_id === prior.id).length;
    if (documents > 0) return { outcome: 'in_use', documents };

    if (
      source.status === 'approved' &&
      prior.status === 'approved' &&
      !this.hasApprovedPath(source.id, prior.id)
    ) {
      return { outcome: 'rejected', reason: 'LAST_APPROVED_PATH' };
    }

    this.paths.delete(prior.id);
    const auditId = this.appendAcceptedAudit(input.actorId, 'paths.delete', 'kb_source_path', prior.id, {
      outcome: 'accepted',
      was_approved: prior.status === 'approved',
    });
    return { outcome: 'deleted', id: prior.id, audit_id: auditId };
  }

  async insertQueuedRun(input: KbRunCreateInput): Promise<KbIngestionRunRow> {
    this.assertActor(input.requestedBy);
    if (this.runs.some((run) => run.status === 'queued' || run.status === 'running')) {
      throw new StoreError('insertQueuedRun', '23505');
    }
    const timestamp = this.nextTimestamp();
    const run: KbIngestionRunRow = {
      id: crypto.randomUUID(),
      source_id: input.sourceId,
      trigger_type: 'manual',
      status: 'queued',
      requested_by: input.requestedBy,
      max_pages: input.maxPages,
      request_delay_ms: input.requestDelayMs,
      target_path_ids: input.targetPathIds ?? null,
      pages_attempted: 0,
      pages_succeeded: 0,
      pages_failed: 0,
      pages_skipped: 0,
      documents_created: 0,
      documents_updated: 0,
      documents_unchanged: 0,
      chunks_created: 0,
      errors: [],
      error_message: null,
      started_at: null,
      finished_at: null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.runs.push(run);
    return clone(run);
  }

  async hasActiveRun(): Promise<boolean> {
    return this.runs.some((run) => run.status === 'queued' || run.status === 'running');
  }

  async markRunDispatchFailed(input: RunFailureUpdate): Promise<void> {
    const run = this.runs.find((item) => item.id === input.runId);
    if (!run || run.status !== 'queued') return;
    run.status = 'failed';
    run.finished_at = input.finishedAt;
    run.error_message = input.errorMessage;
    run.errors = [clone(input.errorEntry)];
    run.updated_at = this.nextTimestamp();
  }

  async insertAudit(entry: AuditInsert): Promise<void> {
    if (this.failNextAuditInsert) {
      this.failNextAuditInsert = false;
      throw new StoreError('insertAudit', 'XX000');
    }
    if (entry.action.trim().length < 3 || entry.target_type.trim().length < 3) {
      throw new StoreError('insertAudit', '23514');
    }
    if (typeof entry.details !== 'object' || entry.details === null || Array.isArray(entry.details)) {
      throw new StoreError('insertAudit', '23514');
    }
    this.edgeAuditInserts.push(clone(entry));
    this.audit.push(clone(entry));
  }

  private withSource(run: KbIngestionRunRow): KbRunWithSource {
    return { ...clone(run), source_name: this.sourceName(run.source_id) };
  }

  async listRuns(options: ListRunsOptions): Promise<KbRunWithSource[]> {
    const filtered = this.runs
      .filter((run) => !options.sourceId || run.source_id === options.sourceId)
      .slice()
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    return filtered.slice(options.offset, options.offset + options.limit).map((run) => this.withSource(run));
  }

  async getRun(id: string): Promise<KbRunWithSource | null> {
    const run = this.runs.find((item) => item.id === id);
    return run ? this.withSource(run) : null;
  }

  async listErrorRuns(options: ListErrorRunsOptions): Promise<KbRunWithSource[]> {
    const filtered = this.runs
      .filter((run) => !options.runId || run.id === options.runId)
      .filter((run) => !options.sourceId || run.source_id === options.sourceId)
      .slice()
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    return filtered.slice(0, options.scanLimit).map((run) => this.withSource(run));
  }

  async listDocuments(options: ListDocumentsOptions): Promise<KbDocumentSummary[]> {
    const filtered = this.documents
      .filter((doc) => !options.sourceId || doc.source_id === options.sourceId)
      .filter((doc) => !options.status || doc.status === options.status)
      .slice()
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    return filtered
      .slice(options.offset, options.offset + options.limit)
      .map((doc) => {
        const docVersions = this.versions
          .filter((version) => version.document_id === doc.id)
          .slice()
          .sort((a, b) => b.version_number - a.version_number);
        const latest = docVersions[0];
        return {
          ...clone(doc),
          source_name: this.sourceName(doc.source_id),
          latest_version: latest
            ? {
                id: latest.id,
                version_number: latest.version_number,
                created_at: latest.created_at,
                content_sha256: latest.content_sha256,
                chunk_count: this.chunkCounts.get(latest.id) ?? 0,
              }
            : null,
        };
      });
  }

  async getDocument(id: string): Promise<KbDocumentRow | null> {
    const doc = this.documents.find((item) => item.id === id);
    return doc ? clone(doc) : null;
  }

  async listDocumentVersions(documentId: string): Promise<KbDocumentVersionSummary[]> {
    return this.versions
      .filter((version) => version.document_id === documentId)
      .slice()
      .sort((a, b) => b.version_number - a.version_number)
      .map((version) => {
        const { content_text: _contentText, ...summary } = version;
        return clone(summary);
      });
  }

  async listFailedDocuments(
    options: ListFailedDocumentsOptions,
  ): Promise<KbFailedDocumentSummary[]> {
    return this.documents
      .filter((doc) => doc.status === 'failed')
      .filter((doc) => !options.sourceId || doc.source_id === options.sourceId)
      .filter(
        (doc) =>
          !options.runId ||
          doc.last_run_id === options.runId ||
          doc.first_seen_run_id === options.runId,
      )
      .slice()
      .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
      .slice(0, options.limit)
      .map((doc) => ({
        id: doc.id,
        source_id: doc.source_id,
        source_name: this.sourceName(doc.source_id),
        path: doc.path,
        url: doc.url,
        status: doc.status,
        last_http_status: doc.last_http_status,
        last_fetched_at: doc.last_fetched_at,
        last_run_id: doc.last_run_id,
        updated_at: doc.updated_at,
      }));
  }
}
