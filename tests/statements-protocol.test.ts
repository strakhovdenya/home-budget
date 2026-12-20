import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { StatementRecord } from '@/domain/statements/contracts';
import { toPublicStatementDocument } from '@/domain/statements/contracts';
import type {
  ActivateUploadResult,
  MarkDeletedResult,
  ReserveUploadResult,
  StatementRepository,
} from '@/domain/statements/ports';
import { createStatementUseCases } from '@/features/statements/use-cases';
import {
  createLocalFsStatementStore,
  createMemoryStatementStore,
} from '@/infrastructure/statements/local-statement-store';

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function makePdf(tag: string): { bytes: Uint8Array; sha256Hex: string } {
  const bytes = new TextEncoder().encode(`%PDF-1.4\n% synthetic-${tag}\n%%EOF\n`);
  const sha256Hex = sha256(bytes);
  return { bytes, sha256Hex };
}

function createInMemoryRepository() {
  const rows = new Map<string, StatementRecord>();
  const events: { documentId: string; eventKind: 'UPLOADED' | 'DELETED'; requestId: string }[] = [];

  let failNextReserve = false;
  let failNextActivate: 'NONE' | 'THROW_AFTER_COMMIT' | 'THROW_AFTER_ROLLBACK' = 'NONE';
  let onListPendingCleanups: (() => void) | null = null;

  const repository: StatementRepository = {
    async reserveUpload(input): Promise<ReserveUploadResult> {
      if (failNextReserve) {
        failNextReserve = false;
        throw new Error('SIMULATED_RESERVE_COMMIT_UNKNOWN');
      }

      const byRequest = [...rows.values()].find(
        (r) =>
          r.ownerUserId === input.ownerUserId &&
          r.accountId === input.accountId &&
          r.requestId === input.requestId,
      );

      if (byRequest) {
        if (
          byRequest.statementPeriod !== input.statementPeriod ||
          byRequest.sha256Hex !== input.sha256Hex
        ) {
          return { outcome: 'IDEMPOTENCY_CONFLICT' };
        }
        if (byRequest.status === 'ACTIVE') return { outcome: 'EXISTING_ACTIVE', record: byRequest };
        if (byRequest.status === 'PENDING_UPLOAD') {
          return { outcome: 'EXISTING_PENDING', record: byRequest };
        }
        if (byRequest.status === 'DELETED') return { outcome: 'EXISTING_DELETED' };
        return { outcome: 'EXISTING_FAILED' };
      }

      const activeSha = [...rows.values()].find(
        (r) =>
          r.ownerUserId === input.ownerUserId &&
          r.accountId === input.accountId &&
          r.sha256Hex === input.sha256Hex &&
          r.status === 'ACTIVE',
      );
      if (activeSha) {
        return {
          outcome: 'DUPLICATE_ACTIVE_SHA',
          existingDocumentId: activeSha.id,
          existingStatementPeriod: activeSha.statementPeriod,
        };
      }

      const record: StatementRecord = {
        id: input.documentId,
        ownerUserId: input.ownerUserId,
        accountId: input.accountId,
        statementPeriod: input.statementPeriod,
        status: 'PENDING_UPLOAD',
        originalFilename: input.originalFilename,
        mimeType: 'application/pdf',
        byteSize: input.byteSize,
        sha256Hex: input.sha256Hex,
        storageProvider: input.storageProvider,
        storageKey: input.storageKey,
        requestId: input.requestId,
        deleteRequestId: null,
        createdAt: input.now.toISOString(),
        uploadedAt: null,
        uploadedBy: input.uploadedBy,
        deletedAt: null,
        deletedBy: null,
        blobDeletedAt: null,
      };
      rows.set(record.id, record);
      return { outcome: 'RESERVED_NEW', record };
    },

    async activateUpload(input): Promise<ActivateUploadResult> {
      const current = rows.get(input.documentId);
      if (
        !current ||
        current.ownerUserId !== input.ownerUserId ||
        current.accountId !== input.accountId
      ) {
        return { outcome: 'NOT_FOUND' };
      }
      if (current.status === 'ACTIVE') {
        return { outcome: 'ALREADY_ACTIVE', record: current };
      }
      if (current.status === 'FAILED_UPLOAD' || current.status === 'DELETED') {
        return { outcome: 'ALREADY_TERMINAL', status: current.status };
      }

      if (failNextActivate === 'THROW_AFTER_ROLLBACK') {
        failNextActivate = 'NONE';
        throw new Error('SIMULATED_COMMIT_TCP_DROP_ROLLED_BACK');
      }

      const duplicateWinner = [...rows.values()].find(
        (r) =>
          r.ownerUserId === input.ownerUserId &&
          r.accountId === input.accountId &&
          r.sha256Hex === current.sha256Hex &&
          r.status === 'ACTIVE',
      );
      if (duplicateWinner) {
        return {
          outcome: 'DUPLICATE_ACTIVE_SHA',
          existingDocumentId: duplicateWinner.id,
          existingStatementPeriod: duplicateWinner.statementPeriod,
        };
      }

      const updated: StatementRecord = {
        ...current,
        status: 'ACTIVE',
        uploadedAt: input.now.toISOString(),
      };
      rows.set(updated.id, updated);
      events.push({
        documentId: updated.id,
        eventKind: 'UPLOADED',
        requestId: input.requestId,
      });

      if (failNextActivate === 'THROW_AFTER_COMMIT') {
        failNextActivate = 'NONE';
        throw new Error('SIMULATED_COMMIT_TCP_DROP_COMMITTED');
      }

      return { outcome: 'ACTIVATED', record: updated };
    },

    async markUploadFailed(input) {
      const current = rows.get(input.documentId);
      if (!current || current.status !== 'PENDING_UPLOAD') {
        return { updated: false, record: current ?? null };
      }
      const updated: StatementRecord = { ...current, status: 'FAILED_UPLOAD' };
      rows.set(updated.id, updated);
      return { updated: true, record: updated };
    },

    async listActive(input) {
      const active = [...rows.values()]
        .filter(
          (r) =>
            r.ownerUserId === input.ownerUserId &&
            r.accountId === input.accountId &&
            r.status === 'ACTIVE',
        )
        .sort((a, b) => {
          if (a.statementPeriod !== b.statementPeriod) {
            return b.statementPeriod.localeCompare(a.statementPeriod);
          }
          if ((a.uploadedAt ?? '') !== (b.uploadedAt ?? '')) {
            return (b.uploadedAt ?? '').localeCompare(a.uploadedAt ?? '');
          }
          return b.id.localeCompare(a.id);
        });
      return {
        items: active.slice(0, input.limit).map(toPublicStatementDocument),
        nextCursor: null,
      };
    },

    async findById(input) {
      const current = rows.get(input.documentId);
      if (
        !current ||
        current.ownerUserId !== input.ownerUserId ||
        current.accountId !== input.accountId
      ) {
        return null;
      }
      return current;
    },

    async markDeleted(input): Promise<MarkDeletedResult> {
      const current = rows.get(input.documentId);
      if (
        !current ||
        current.ownerUserId !== input.ownerUserId ||
        current.accountId !== input.accountId
      ) {
        return { outcome: 'NOT_FOUND' };
      }
      if (current.status === 'DELETED') {
        if (current.deleteRequestId === input.deleteRequestId) {
          return { outcome: 'ALREADY_DELETED_SAME_REQUEST', record: current };
        }
        return { outcome: 'NOT_FOUND' };
      }
      if (current.status !== 'ACTIVE') {
        return { outcome: 'NOT_FOUND' };
      }
      const updated: StatementRecord = {
        ...current,
        status: 'DELETED',
        deletedAt: input.now.toISOString(),
        deletedBy: input.actorUserId,
        deleteRequestId: input.deleteRequestId,
      };
      rows.set(updated.id, updated);
      events.push({
        documentId: updated.id,
        eventKind: 'DELETED',
        requestId: input.deleteRequestId,
      });
      return {
        outcome: 'DELETED',
        record: updated,
        previousStorageKey: current.storageKey,
      };
    },

    async markBlobDeleted(input) {
      const current = rows.get(input.documentId);
      if (!current || current.blobDeletedAt !== null) {
        return { updated: false };
      }
      rows.set(current.id, {
        ...current,
        blobDeletedAt: input.now.toISOString(),
        storageKey: null,
      });
      return { updated: true };
    },

    async expireStalePendingUploads(input) {
      let count = 0;
      for (const row of rows.values()) {
        if (
          row.ownerUserId === input.ownerUserId &&
          row.accountId === input.accountId &&
          row.status === 'PENDING_UPLOAD' &&
          Date.parse(row.createdAt) < input.olderThan.getTime()
        ) {
          rows.set(row.id, { ...row, status: 'FAILED_UPLOAD' });
          count += 1;
        }
      }
      return count;
    },

    async listPendingBlobCleanups(input) {
      onListPendingCleanups?.();
      return [...rows.values()]
        .filter(
          (r) =>
            r.ownerUserId === input.ownerUserId &&
            r.accountId === input.accountId &&
            (r.status === 'DELETED' || r.status === 'FAILED_UPLOAD') &&
            r.blobDeletedAt === null &&
            r.storageKey !== null,
        )
        .slice(0, input.limit);
    },
  };

  return {
    repository,
    rows,
    events,
    setFailNextReserve: (v: boolean) => {
      failNextReserve = v;
    },
    setFailNextActivate: (v: 'NONE' | 'THROW_AFTER_COMMIT' | 'THROW_AFTER_ROLLBACK') => {
      failNextActivate = v;
    },
    setOnListPendingCleanups: (fn: (() => void) | null) => {
      onListPendingCleanups = fn;
    },
  };
}

describe('HB-025 H1 fault-injection protocol & Clarification A cleanup/reconcile (S05, S06, S16)', () => {
  const scope = {
    ownerUserId: '11111111-1111-4111-8111-111111111111',
    accountId: '22222222-2222-4222-8222-222222222222',
  };

  it('S06-2a & S06-2b: unknown activation COMMIT NEVER calls deletePrivate; replay recovers cleanly without second putPrivate', async () => {
    const repo = createInMemoryRepository();
    const store = createMemoryStatementStore();
    let clock = new Date('2026-12-20T10:00:00.000Z');
    const useCases = createStatementUseCases({
      repository: repo.repository,
      blobStore: store,
      computeSha256Hex: sha256,
      now: () => clock,
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => randomUUID(),
    });

    // Subcase A: DB actually committed ACTIVE, then TCP dropped
    const pdfA = makePdf('commit-unknown-a');
    const reqA = randomUUID();
    repo.setFailNextActivate('THROW_AFTER_COMMIT');

    const resA1 = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-10',
      requestId: reqA,
      originalFilename: 'a.pdf',
      ...pdfA,
    });
    expect(resA1).toEqual({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' });
    expect(store.deleteCountByKey.size).toBe(0);

    const resA2 = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-10',
      requestId: reqA,
      originalFilename: 'a.pdf',
      ...pdfA,
    });
    expect(resA2.ok).toBe(true);
    if (resA2.ok) {
      expect(resA2.value.created).toBe(false);
      expect(resA2.value.document.status).toBe('ACTIVE');
    }
    expect([...store.putCountByKey.values()]).toEqual([1]);
    expect(store.deleteCountByKey.size).toBe(0);

    // Subcase B: DB rolled back (remained PENDING_UPLOAD), then TCP dropped
    const pdfB = makePdf('commit-unknown-b');
    const reqB = randomUUID();
    repo.setFailNextActivate('THROW_AFTER_ROLLBACK');

    const resB1 = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-11',
      requestId: reqB,
      originalFilename: 'b.pdf',
      ...pdfB,
    });
    expect(resB1).toEqual({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' });
    expect(store.deleteCountByKey.size).toBe(0);

    // Replay recovers via headPrivate without a second putPrivate
    clock = new Date('2026-12-20T10:00:10.000Z');
    const resB2 = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-11',
      requestId: reqB,
      originalFilename: 'b.pdf',
      ...pdfB,
    });
    expect(resB2.ok).toBe(true);
    if (resB2.ok) {
      expect(resB2.value.document.status).toBe('ACTIVE');
    }
    expect([...store.putCountByKey.values()]).toEqual([1, 1]);
    expect(store.deleteCountByKey.size).toBe(0);
  });

  it('does not call putPrivate when reservation COMMIT outcome is unknown', async () => {
    const repo = createInMemoryRepository();
    const store = createMemoryStatementStore();
    const useCases = createStatementUseCases({
      repository: repo.repository,
      blobStore: store,
      computeSha256Hex: sha256,
      now: () => new Date('2026-12-20T10:00:00.000Z'),
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => randomUUID(),
    });

    repo.setFailNextReserve(true);
    const pdf = makePdf('reserve-unknown');
    const res = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-10',
      requestId: randomUUID(),
      originalFilename: 'r.pdf',
      ...pdf,
    });
    expect(res).toEqual({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' });
    expect(store.putCountByKey.size).toBe(0);
  });

  it('Clarification A (S16): preserves brand-new PENDING/ACTIVE arising between snapshot and listPrivate, deletes late object after tombstone (storage_key=NULL), and never deletes unknown keys', async () => {
    const repo = createInMemoryRepository();
    const store = createMemoryStatementStore();
    const clock = new Date('2026-12-20T12:00:00.000Z');

    const useCases = createStatementUseCases({
      repository: repo.repository,
      blobStore: store,
      computeSha256Hex: sha256,
      now: () => clock,
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => randomUUID(),
    });

    // 1. Seed ACTIVE doc-a
    const pdfA = makePdf('active-a');
    const uploadedA = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-10',
      requestId: randomUUID(),
      originalFilename: 'a.pdf',
      ...pdfA,
    });
    expect(uploadedA.ok).toBe(true);

    // 2. Seed already-finalized tombstone (FAILED_UPLOAD, storage_key = NULL) whose late putPrivate arrived after finalization!
    const tombstoneId = '44444444-4444-4444-8444-444444444444';
    const tombstoneKey = `statements/${scope.accountId}/${tombstoneId}.pdf`;
    repo.rows.set(tombstoneId, {
      id: tombstoneId,
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      statementPeriod: '2026-09',
      status: 'FAILED_UPLOAD',
      originalFilename: 'late.pdf',
      mimeType: 'application/pdf',
      byteSize: 32,
      sha256Hex: makePdf('late').sha256Hex,
      storageProvider: 'local_fs',
      storageKey: null,
      requestId: randomUUID(),
      deleteRequestId: null,
      createdAt: '2026-12-18T00:00:00.000Z',
      uploadedAt: null,
      uploadedBy: scope.ownerUserId,
      deletedAt: null,
      deletedBy: null,
      blobDeletedAt: '2026-12-19T01:00:00.000Z',
    });
    store.seedObject(tombstoneKey, makePdf('late').bytes);

    // 3. Seed unrecognized / foreign key without DB ownership proof
    const foreignKey = `statements/${scope.accountId}/untracked-foreign.pdf`;
    store.seedObject(foreignKey, makePdf('foreign').bytes);

    // 4. Simulate a new PENDING_UPLOAD arising between pendingCleanups snapshot and listPrivate!
    const concurrentPendingId = '55555555-5555-4555-8555-555555555555';
    const concurrentPendingKey = `statements/${scope.accountId}/${concurrentPendingId}.pdf`;
    repo.setOnListPendingCleanups(() => {
      repo.rows.set(concurrentPendingId, {
        id: concurrentPendingId,
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        statementPeriod: '2026-12',
        status: 'PENDING_UPLOAD',
        originalFilename: 'concurrent.pdf',
        mimeType: 'application/pdf',
        byteSize: 32,
        sha256Hex: makePdf('concurrent').sha256Hex,
        storageProvider: 'local_fs',
        storageKey: concurrentPendingKey,
        requestId: randomUUID(),
        deleteRequestId: null,
        createdAt: clock.toISOString(),
        uploadedAt: null,
        uploadedBy: scope.ownerUserId,
        deletedAt: null,
        deletedBy: null,
        blobDeletedAt: null,
      });
      store.seedObject(concurrentPendingKey, makePdf('concurrent').bytes);
    });

    // Ordinary reads must perform 0 deletePrivate / 0 listPrivate calls
    await useCases.listStatements(scope);
    expect(store.listCallCount()).toBe(0);
    expect(store.deleteCountByKey.size).toBe(0);

    // Explicit reconcile runs
    const report = await useCases.reconcileAndCleanupStatementBlobs(scope, {
      batchLimit: 50,
      now: clock,
    });

    // Tombstone late object deleted, concurrent PENDING & ACTIVE preserved, unknown key skipped!
    expect(report.orphanBlobsDeleted).toBe(1);
    expect(report.skippedActiveOrPendingKeys).toBe(2);
    expect(report.skippedUnknownKeys).toBe(1);
    expect(store.entries.has(tombstoneKey)).toBe(false);
    expect(store.entries.has(concurrentPendingKey)).toBe(true);
    expect(store.entries.has(foreignKey)).toBe(true);
    if (uploadedA.ok) {
      const activeKey = `statements/${scope.accountId}/${uploadedA.value.document.id}.pdf`;
      expect(store.entries.has(activeKey)).toBe(true);
    }
  });

  it('Fix #3: rejects PENDING_UPLOAD recovery when stored object has SAME byte size but DIFFERENT SHA-256 content', async () => {
    const repo = createInMemoryRepository();
    const store = createMemoryStatementStore();
    const clock = new Date('2026-12-20T12:00:00.000Z');
    const useCases = createStatementUseCases({
      repository: repo.repository,
      blobStore: store,
      computeSha256Hex: sha256,
      now: () => clock,
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => randomUUID(),
    });

    const expectedPdf = makePdf('same-size-AAAA');
    const tamperedPdf = makePdf('same-size-BBBB');
    expect(expectedPdf.bytes.byteLength).toBe(tamperedPdf.bytes.byteLength);
    expect(expectedPdf.sha256Hex).not.toBe(tamperedPdf.sha256Hex);

    const docId = '77777777-7777-4777-8777-777777777777';
    const reqId = randomUUID();
    const storageKey = `statements/${scope.accountId}/${docId}.pdf`;

    // Seed PENDING_UPLOAD expecting expectedPdf, but place tamperedPdf (same byte size!) in Blob
    repo.rows.set(docId, {
      id: docId,
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      statementPeriod: '2026-10',
      status: 'PENDING_UPLOAD',
      originalFilename: 'expected.pdf',
      mimeType: 'application/pdf',
      byteSize: expectedPdf.bytes.byteLength,
      sha256Hex: expectedPdf.sha256Hex,
      storageProvider: 'local_fs',
      storageKey,
      requestId: reqId,
      deleteRequestId: null,
      createdAt: clock.toISOString(),
      uploadedAt: null,
      uploadedBy: scope.ownerUserId,
      deletedAt: null,
      deletedBy: null,
      blobDeletedAt: null,
    });
    store.seedObject(storageKey, tamperedPdf.bytes);

    const replay = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-10',
      requestId: reqId,
      originalFilename: 'expected.pdf',
      ...expectedPdf,
    });

    expect(replay).toEqual({ ok: false, code: 'STORAGE_ERROR' });
    expect(repo.rows.get(docId)?.status).toBe('PENDING_UPLOAD');
    expect(repo.events).toHaveLength(0);
    expect(store.putCountByKey.size).toBe(0);
  });

  it('LocalFsStatementStore writes, reads, enforces allowOverwrite:false, lists and deletes in isolated temp dir', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hb-025-localfs-'));
    try {
      const store = createLocalFsStatementStore(dir);
      const key = `statements/${scope.accountId}/66666666-6666-4666-8666-666666666666.pdf`;
      const pdf = makePdf('local-fs');

      await store.putPrivate(key, pdf.bytes, { contentType: 'application/pdf' });

      // allowOverwrite: false enforced via atomic wx flag
      await expect(
        store.putPrivate(key, pdf.bytes, { contentType: 'application/pdf' }),
      ).rejects.toThrow();

      const head = await store.headPrivate(key);
      expect(head).toEqual({
        found: true,
        size: pdf.bytes.byteLength,
        contentType: 'application/pdf',
      });

      const list = await store.listPrivate({ prefix: `statements/${scope.accountId}/`, limit: 10 });
      expect(list.keys.map((k) => k.pathname)).toEqual([key]);

      const del = await store.deletePrivate(key);
      expect(del).toEqual({ deleted: true });
      expect(await store.headPrivate(key)).toEqual({ found: false });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
