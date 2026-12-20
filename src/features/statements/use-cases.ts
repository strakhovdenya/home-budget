import {
  MAX_STATEMENT_PDF_BYTES,
  STATEMENT_ATTEMPT_LEASE_SECONDS,
  STATEMENT_CLEANUP_DEFAULT_BATCH_LIMIT,
  STATEMENT_CLEANUP_MAX_BATCH_LIMIT,
  STATEMENT_FINAL_CLEANUP_GRACE_HOURS,
  toPublicStatementDocument,
  type ReconcileCleanupOptions,
  type ReconcileCleanupReport,
  type StatementDeleteOutcome,
  type StatementDocument,
  type StatementListPage,
  type StatementRecord,
  type StatementResult,
  type StatementUploadOutcome,
} from '@/domain/statements/contracts';
import {
  buildStatementAccountPrefix,
  buildStatementStorageKey,
  isValidSha256Hex,
  isValidUuid,
  parseStatementCursor,
  parseStatementListLimit,
  parseStatementPeriod,
  parseStatementStorageKey,
  sanitizeStatementFilename,
  validatePdfBytes,
} from '@/domain/statements/validation';
import type {
  StatementBlobStore,
  StatementRepository,
} from '@/domain/statements/ports';
import {
  buildStatementDiagnosticEvent,
  type StatementDiagnosticEvent,
  type StatementDiagnosticPhase,
} from './diagnostics';

export interface StatementScope {
  readonly ownerUserId: string;
  readonly accountId: string;
}

export interface UploadStatementCommand {
  readonly statementPeriod: unknown;
  readonly requestId: unknown;
  readonly originalFilename: unknown;
  readonly bytes: Uint8Array;
  readonly sha256Hex: string;
}

export interface ListStatementsQuery {
  readonly limit?: unknown;
  readonly cursor?: unknown;
}

export interface DeleteStatementCommand {
  readonly documentId: unknown;
  readonly deleteRequestId: unknown;
}

export interface OpenedStatementFile {
  readonly document: StatementDocument;
  readonly stream: ReadableStream<Uint8Array>;
  readonly byteSize: number;
}

export interface StatementUseCaseDependencies {
  readonly repository: StatementRepository;
  readonly blobStore: StatementBlobStore;
  readonly computeSha256Hex: (bytes: Uint8Array) => string;
  readonly now: () => Date;
  readonly currentBerlinMonth: () => string;
  readonly newDocumentId: () => string;
  readonly putTimeoutMs?: number;
  readonly onFailure?: (event: StatementDiagnosticEvent) => void;
  readonly newCorrelationId?: () => string;
}

const DEFAULT_PUT_TIMEOUT_MS = 30_000;
const MS_PER_SECOND = 1000;
const MS_PER_HOUR = 3600 * MS_PER_SECOND;

function clampCleanupBatchLimit(raw: number | undefined): number {
  if (raw === undefined || !Number.isInteger(raw) || raw < 1) {
    return STATEMENT_CLEANUP_DEFAULT_BATCH_LIMIT;
  }
  return Math.min(raw, STATEMENT_CLEANUP_MAX_BATCH_LIMIT);
}

async function readStreamBounded(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export function createStatementUseCases(deps: StatementUseCaseDependencies) {
  const putTimeoutMs = deps.putTimeoutMs ?? DEFAULT_PUT_TIMEOUT_MS;

  function reportFailure(phase: StatementDiagnosticPhase, error: unknown): void {
    if (!deps.onFailure) {
      return;
    }
    try {
      const correlationId = deps.newCorrelationId ? deps.newCorrelationId() : deps.newDocumentId();
      const event = buildStatementDiagnosticEvent(phase, error, {
        correlationId,
        timestamp: deps.now().toISOString(),
      });
      deps.onFailure(event);
    } catch {
      // Diagnostic reporting must never alter upload/delete/commit outcomes.
    }
  }

  async function runActivationPhase(
    scope: StatementScope,
    record: StatementRecord,
    now: Date,
  ): Promise<StatementResult<StatementUploadOutcome>> {
    let activation;
    try {
      activation = await deps.repository.activateUpload({
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        documentId: record.id,
        actorUserId: scope.ownerUserId,
        requestId: record.requestId,
        now,
      });
    } catch (error) {
      // H1 invariant: NEVER call deletePrivate when activation COMMIT outcome is unknown.
      reportFailure('ACTIVATE_UPLOAD', error);
      return { ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' };
    }

    if (activation.outcome === 'ACTIVATED') {
      return {
        ok: true,
        value: {
          document: toPublicStatementDocument(activation.record),
          created: true,
        },
      };
    }

    if (activation.outcome === 'ALREADY_ACTIVE') {
      return {
        ok: true,
        value: {
          document: toPublicStatementDocument(activation.record),
          created: false,
        },
      };
    }

    if (activation.outcome === 'ALREADY_TERMINAL') {
      return {
        ok: false,
        code:
          activation.status === 'DELETED'
            ? 'REQUEST_ALREADY_DELETED'
            : 'UPLOAD_ATTEMPT_FAILED',
      };
    }

    if (activation.outcome === 'DUPLICATE_ACTIVE_SHA') {
      // H1 invariant: commit FAILED_UPLOAD BEFORE best-effort deletePrivate of the loser key.
      try {
        const failed = await deps.repository.markUploadFailed({
          ownerUserId: scope.ownerUserId,
          accountId: scope.accountId,
          documentId: record.id,
        });
        if (failed.updated && record.storageKey) {
          try {
            const delResult = await deps.blobStore.deletePrivate(record.storageKey);
            if (delResult.deleted) {
              await deps.repository.markBlobDeleted({
                ownerUserId: scope.ownerUserId,
                accountId: scope.accountId,
                documentId: record.id,
                now: deps.now(),
              });
            }
          } catch {
            // Leave blob_deleted_at = NULL for explicit reconcile/cleanup.
          }
        }
      } catch {
        // Leave pending/failed row for explicit reconcile/cleanup.
      }

      return {
        ok: false,
        code: 'DUPLICATE_STATEMENT',
        existingDocumentId: activation.existingDocumentId ?? undefined,
        existingStatementPeriod: activation.existingStatementPeriod ?? undefined,
      };
    }

    return { ok: false, code: 'STORAGE_ERROR' };
  }

  async function uploadStatement(
    scope: StatementScope,
    command: UploadStatementCommand,
  ): Promise<StatementResult<StatementUploadOutcome>> {
    if (!isValidUuid(command.requestId)) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
    if (!isValidSha256Hex(command.sha256Hex)) {
      return { ok: false, code: 'INVALID_INPUT' };
    }

    const periodResult = parseStatementPeriod(
      command.statementPeriod,
      deps.currentBerlinMonth(),
    );
    if (!periodResult.ok) {
      return { ok: false, code: periodResult.code };
    }

    const pdfValidation = validatePdfBytes(command.bytes);
    if (!pdfValidation.ok) {
      return { ok: false, code: pdfValidation.code };
    }

    const normalizedRequestId = command.requestId.toLowerCase();
    const documentId = deps.newDocumentId().toLowerCase();
    const storageKey = buildStatementStorageKey(scope.accountId, documentId);
    const originalFilename = sanitizeStatementFilename(
      command.originalFilename,
      periodResult.value,
    );
    const now = deps.now();

    // Phase 1: DB-first atomic reservation before any Blob call.
    let reserved;
    try {
      reserved = await deps.repository.reserveUpload({
        documentId,
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        statementPeriod: periodResult.value,
        originalFilename,
        byteSize: command.bytes.byteLength,
        sha256Hex: command.sha256Hex,
        storageProvider: deps.blobStore.provider,
        storageKey,
        requestId: normalizedRequestId,
        uploadedBy: scope.ownerUserId,
        now,
      });
    } catch (error) {
      // Unknown DB reservation outcome: never start putPrivate without proven reservation ownership.
      reportFailure('RESERVE_UPLOAD', error);
      return { ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' };
    }

    if (reserved.outcome === 'DUPLICATE_ACTIVE_SHA') {
      return {
        ok: false,
        code: 'DUPLICATE_STATEMENT',
        existingDocumentId: reserved.existingDocumentId,
        existingStatementPeriod: reserved.existingStatementPeriod,
      };
    }

    if (reserved.outcome === 'IDEMPOTENCY_CONFLICT') {
      return { ok: false, code: 'IDEMPOTENCY_CONFLICT' };
    }

    if (reserved.outcome === 'EXISTING_ACTIVE') {
      return {
        ok: true,
        value: {
          document: toPublicStatementDocument(reserved.record),
          created: false,
        },
      };
    }

    if (reserved.outcome === 'EXISTING_DELETED') {
      return { ok: false, code: 'REQUEST_ALREADY_DELETED' };
    }

    if (reserved.outcome === 'EXISTING_FAILED') {
      return { ok: false, code: 'UPLOAD_ATTEMPT_FAILED' };
    }

    if (reserved.outcome === 'EXISTING_PENDING') {
      // H1 invariant: NEVER invoke a second putPrivate for an existing PENDING_UPLOAD.
      const existing = reserved.record;
      const expectedKey = buildStatementStorageKey(scope.accountId, existing.id);
      if (!existing.storageKey || existing.storageKey !== expectedKey) {
        return { ok: false, code: 'STORAGE_ERROR' };
      }

      let headResult;
      try {
        headResult = await deps.blobStore.headPrivate(existing.storageKey);
      } catch {
        // Distinguish confirmed absence from transient timeout/401/500.
        return { ok: false, code: 'STORAGE_ERROR' };
      }

      if (headResult.found) {
        const sizeMatches = headResult.size === existing.byteSize;
        const contentTypeMatches =
          headResult.contentType === null ||
          headResult.contentType === 'application/pdf';
        if (!sizeMatches || !contentTypeMatches) {
          return { ok: false, code: 'STORAGE_ERROR' };
        }

        // Verify actual stored PDF bytes SHA-256 before activating a recovered PENDING_UPLOAD.
        let storedBlob;
        try {
          storedBlob = await deps.blobStore.getPrivate(existing.storageKey);
        } catch {
          return { ok: false, code: 'STORAGE_ERROR' };
        }
        if (!storedBlob.found) {
          return { ok: false, code: 'STORAGE_ERROR' };
        }

        const recoveredBytes = await readStreamBounded(
          storedBlob.stream,
          MAX_STATEMENT_PDF_BYTES,
        );
        if (
          !recoveredBytes ||
          recoveredBytes.byteLength !== existing.byteSize ||
          deps.computeSha256Hex(recoveredBytes) !== existing.sha256Hex
        ) {
          return { ok: false, code: 'STORAGE_ERROR' };
        }

        return runActivationPhase(scope, existing, deps.now());
      }

      const ageMs = now.getTime() - Date.parse(existing.createdAt);
      if (ageMs < STATEMENT_ATTEMPT_LEASE_SECONDS * MS_PER_SECOND) {
        return { ok: false, code: 'UPLOAD_IN_PROGRESS' };
      }

      try {
        await deps.repository.markUploadFailed({
          ownerUserId: scope.ownerUserId,
          accountId: scope.accountId,
          documentId: existing.id,
        });
      } catch {
        return { ok: false, code: 'STORAGE_ERROR' };
      }
      return { ok: false, code: 'UPLOAD_ATTEMPT_FAILED' };
    }

    // Phase 2: Single logical putPrivate by the creator of the committed PENDING_UPLOAD row.
    const record = reserved.record;
    try {
      await deps.blobStore.putPrivate(storageKey, command.bytes, {
        contentType: 'application/pdf',
        signal: AbortSignal.timeout(putTimeoutMs),
      });
    } catch (error) {
      reportFailure('BLOB_PUT', error);
      try {
        await deps.repository.markUploadFailed({
          ownerUserId: scope.ownerUserId,
          accountId: scope.accountId,
          documentId: record.id,
        });
      } catch {
        // Row stays PENDING_UPLOAD and will be transitioned by replay or explicit cleanup.
      }
      return { ok: false, code: 'STORAGE_ERROR' };
    }

    // Phase 3: Atomic activation under FOR UPDATE.
    return runActivationPhase(scope, record, deps.now());
  }

  async function listStatements(
    scope: StatementScope,
    query: ListStatementsQuery = {},
  ): Promise<StatementResult<StatementListPage>> {
    const limit = parseStatementListLimit(query.limit);
    if (limit === null) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
    const parsedCursor = parseStatementCursor(query.cursor);
    if (!parsedCursor.ok) {
      return { ok: false, code: 'INVALID_INPUT' };
    }

    try {
      const page = await deps.repository.listActive({
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        limit,
        cursor: parsedCursor.value,
      });
      return { ok: true, value: page };
    } catch {
      return { ok: false, code: 'STORAGE_ERROR' };
    }
  }

  async function openStatementFile(
    scope: StatementScope,
    documentId: unknown,
  ): Promise<StatementResult<OpenedStatementFile>> {
    if (!isValidUuid(documentId)) {
      return { ok: false, code: 'NOT_FOUND' };
    }

    let record: StatementRecord | null;
    try {
      record = await deps.repository.findById({
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        documentId: documentId.toLowerCase(),
      });
    } catch {
      return { ok: false, code: 'STORAGE_ERROR' };
    }

    if (!record || record.status !== 'ACTIVE' || !record.storageKey) {
      return { ok: false, code: 'NOT_FOUND' };
    }

    try {
      const blob = await deps.blobStore.getPrivate(record.storageKey);
      if (!blob.found) {
        return { ok: false, code: 'NOT_FOUND' };
      }
      return {
        ok: true,
        value: {
          document: toPublicStatementDocument(record),
          stream: blob.stream,
          byteSize: blob.size ?? record.byteSize,
        },
      };
    } catch {
      return { ok: false, code: 'STORAGE_ERROR' };
    }
  }

  async function deleteStatement(
    scope: StatementScope,
    command: DeleteStatementCommand,
  ): Promise<StatementResult<StatementDeleteOutcome>> {
    if (!isValidUuid(command.documentId) || !isValidUuid(command.deleteRequestId)) {
      return { ok: false, code: 'INVALID_INPUT' };
    }

    const normalizedDocId = command.documentId.toLowerCase();
    const normalizedDeleteReqId = command.deleteRequestId.toLowerCase();
    const now = deps.now();

    let marked;
    try {
      marked = await deps.repository.markDeleted({
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        documentId: normalizedDocId,
        actorUserId: scope.ownerUserId,
        deleteRequestId: normalizedDeleteReqId,
        now,
      });
    } catch (error) {
      // Unknown COMMIT outcome for delete: do NOT call deletePrivate.
      reportFailure('MARK_DELETED', error);
      return { ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' };
    }

    if (marked.outcome === 'NOT_FOUND') {
      return { ok: false, code: 'NOT_FOUND' };
    }

    if (marked.outcome === 'ALREADY_DELETED_SAME_REQUEST') {
      return {
        ok: true,
        value: {
          documentId: marked.record.id,
          deletedAt: marked.record.deletedAt ?? now.toISOString(),
          blobDeleted: marked.record.blobDeletedAt !== null,
        },
      };
    }

    // Step 2: ONLY AFTER DELETED status is committed, physically delete Blob.
    let blobDeleted = false;
    if (marked.previousStorageKey) {
      try {
        const delResult = await deps.blobStore.deletePrivate(marked.previousStorageKey);
        if (delResult.deleted) {
          await deps.repository.markBlobDeleted({
            ownerUserId: scope.ownerUserId,
            accountId: scope.accountId,
            documentId: marked.record.id,
            now: deps.now(),
          });
          blobDeleted = true;
        }
      } catch {
        // Leave status = DELETED and blob_deleted_at = NULL for explicit cleanup.
        blobDeleted = false;
      }
    }

    return {
      ok: true,
      value: {
        documentId: marked.record.id,
        deletedAt: marked.record.deletedAt ?? now.toISOString(),
        blobDeleted,
      },
    };
  }

  /**
   * Explicit, bounded, paginated maintenance procedure (Clarification A).
   * Never invoked by ordinary read paths (listStatements / openStatementFile).
   * Re-verifies current PostgreSQL state and ownership immediately before every deletePrivate.
   */
  async function reconcileAndCleanupStatementBlobs(
    scope: StatementScope,
    options: ReconcileCleanupOptions = {},
  ): Promise<ReconcileCleanupReport> {
    const batchLimit = clampCleanupBatchLimit(options.batchLimit);
    const now = options.now ?? deps.now();
    const leaseCutoff = new Date(
      now.getTime() - STATEMENT_ATTEMPT_LEASE_SECONDS * MS_PER_SECOND,
    );
    const graceMs = STATEMENT_FINAL_CLEANUP_GRACE_HOURS * MS_PER_HOUR;

    let deletedBlobsCleaned = 0;
    let failedUploadsCleaned = 0;
    let failedUploadsFinalized = 0;
    let orphanBlobsDeleted = 0;
    let skippedActiveOrPendingKeys = 0;
    let skippedUnknownKeys = 0;
    let cleanupErrors = 0;

    // 1. Transition expired PENDING_UPLOAD rows to FAILED_UPLOAD first (does NOT prove write ended).
    const expiredPendingCount = await deps.repository.expireStalePendingUploads({
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      olderThan: leaseCutoff,
      limit: batchLimit,
    });

    // 2. Clean pending DELETED and FAILED_UPLOAD rows with storage_key IS NOT NULL.
    const pendingCleanups = await deps.repository.listPendingBlobCleanups({
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      limit: batchLimit,
    });

    for (const candidate of pendingCleanups) {
      if (!candidate.storageKey) {
        continue;
      }
      try {
        // Re-verify live PostgreSQL state immediately before deletePrivate.
        const live = await deps.repository.findById({
          ownerUserId: scope.ownerUserId,
          accountId: scope.accountId,
          documentId: candidate.id,
        });
        if (
          !live ||
          (live.status !== 'DELETED' && live.status !== 'FAILED_UPLOAD') ||
          live.blobDeletedAt !== null ||
          live.storageKey !== candidate.storageKey
        ) {
          continue;
        }

        if (live.status === 'DELETED') {
          const delResult = await deps.blobStore.deletePrivate(live.storageKey);
          if (delResult.deleted) {
            await deps.repository.markBlobDeleted({
              ownerUserId: scope.ownerUserId,
              accountId: scope.accountId,
              documentId: live.id,
              now,
            });
            deletedBlobsCleaned += 1;
          }
          continue;
        }

        // FAILED_UPLOAD: delete if present; finalize only after conservative 24h window + head absence.
        const headBefore = await deps.blobStore.headPrivate(live.storageKey);
        if (headBefore.found) {
          const delResult = await deps.blobStore.deletePrivate(live.storageKey);
          if (delResult.deleted) {
            failedUploadsCleaned += 1;
          }
        }

        const ageMs = now.getTime() - Date.parse(live.createdAt);
        if (ageMs >= graceMs) {
          const headAfter = await deps.blobStore.headPrivate(live.storageKey);
          if (!headAfter.found) {
            await deps.repository.markBlobDeleted({
              ownerUserId: scope.ownerUserId,
              accountId: scope.accountId,
              documentId: live.id,
              now,
            });
            failedUploadsFinalized += 1;
          }
        }
      } catch {
        cleanupErrors += 1;
      }
    }

    // 3. Authoritative paginated prefix reconciliation against live PostgreSQL rows.
    const prefix = buildStatementAccountPrefix(scope.accountId);
    const listPage = await deps.blobStore.listPrivate({
      prefix,
      limit: batchLimit,
      cursor: options.listCursor ?? null,
    });

    for (const item of listPage.keys) {
      const parsed = parseStatementStorageKey(item.pathname, scope.accountId);
      if (!parsed) {
        // Unrecognized/foreign key format: never delete without proven ownership.
        skippedUnknownKeys += 1;
        continue;
      }

      try {
        // Re-verify live PostgreSQL row immediately before deletePrivate (catches concurrent new PENDING/ACTIVE
        // AND catches late-arriving blobs for finalized tombstones whose storage_key is already NULL).
        const live = await deps.repository.findById({
          ownerUserId: scope.ownerUserId,
          accountId: scope.accountId,
          documentId: parsed.documentId,
        });

        if (!live) {
          // No proven ownership row in PostgreSQL: never delete unrecognized/foreign keys.
          skippedUnknownKeys += 1;
          continue;
        }

        if (live.status === 'ACTIVE' || live.status === 'PENDING_UPLOAD') {
          skippedActiveOrPendingKeys += 1;
          continue;
        }

        // Irreversible terminal status (FAILED_UPLOAD or DELETED, including tombstone with storage_key IS NULL).
        const delResult = await deps.blobStore.deletePrivate(item.pathname);
        if (delResult.deleted) {
          orphanBlobsDeleted += 1;
        }
      } catch {
        cleanupErrors += 1;
      }
    }

    return {
      expiredPendingCount,
      deletedBlobsCleaned,
      failedUploadsCleaned,
      failedUploadsFinalized,
      orphanBlobsDeleted,
      skippedActiveOrPendingKeys,
      skippedUnknownKeys,
      nextListCursor: listPage.cursor,
      hasMoreList: listPage.hasMore,
      cleanupErrors,
    };
  }

  return {
    uploadStatement,
    listStatements,
    openStatementFile,
    deleteStatement,
    reconcileAndCleanupStatementBlobs,
  };
}
