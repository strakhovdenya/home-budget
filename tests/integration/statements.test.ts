import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabase } from '../../src/infrastructure/db/client';
import { requireLocalDatabaseTargets } from '../../src/infrastructure/db/local-target';
import * as s from '../../src/infrastructure/db/schema';
import { createStatementRepository } from '../../src/infrastructure/db/statement-repository';
import {
  createLocalFsStatementStore,
  createMemoryStatementStore,
} from '../../src/infrastructure/statements/local-statement-store';
import { createStatementUseCases } from '../../src/features/statements/use-cases';
import { createStatementReconcileHandler } from '../../src/app/statements-http';
import { commitBatch } from '../fixtures/legacy-commit';

let database: ReturnType<typeof createDatabase>;
let admin: pg.Pool;

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function makePdf(tag: string): { bytes: Uint8Array; sha256Hex: string } {
  const bytes = new TextEncoder().encode(`%PDF-1.4\n% pg-synthetic-${tag}\n%%EOF\n`);
  const sha256Hex = sha256(bytes);
  return { bytes, sha256Hex };
}

async function seedOwnerAndAccount() {
  const ownerUserId = randomUUID();
  const accountId = randomUUID();
  await database.db.insert(s.users).values({ id: ownerUserId });
  await database.db.insert(s.accounts).values({
    id: accountId,
    ownerUserId,
    displayName: 'Synthetic HB-025 Card',
  });
  return { ownerUserId, accountId };
}

beforeAll(async () => {
  if (
    process.env.HB_TEST_DATABASE_TARGET !== 'disposable-local-container' ||
    !process.env.TEST_DATABASE_URL
  ) {
    throw new Error(
      'DB tests require TEST_DATABASE_URL and HB_TEST_DATABASE_TARGET=disposable-local-container',
    );
  }
  const targets = requireLocalDatabaseTargets(process.env);
  const url = new URL(targets.TEST_DATABASE_URL);
  admin = new pg.Pool({ connectionString: url.toString() });
  const name = 'hb_stmt_test_' + randomUUID().replaceAll('-', '');
  await admin.query('CREATE DATABASE "' + name + '"');
  url.pathname = '/' + name;
  database = createDatabase(url.toString());
  await migrate(database.db, { migrationsFolder: './drizzle' });
});

afterAll(async () => {
  await database?.close();
  await admin?.end();
});

describe('HB-025 PostgreSQL Integration (S01, S02, S04, S05, S07, S10, S11, S14, S16)', () => {
  it('S01, S02, S04: uploads arbitrary past months without budget_periods, deduplicates active SHA-256, and paginates deterministically', async () => {
    const scope = await seedOwnerAndAccount();
    const repo = createStatementRepository(database.db);
    const store = createMemoryStatementStore();
    const fixedTime = new Date('2026-12-20T10:00:00.000Z');
    const useCases = createStatementUseCases({
      repository: repo,
      blobStore: store,
      computeSha256Hex: sha256,
      now: () => fixedTime,
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => randomUUID(),
    });

    const p1 = makePdf('oct-1');
    const p2 = makePdf('oct-2');
    const p3 = makePdf('mar-2024');
    const p4 = makePdf('nov-2026');

    const r1 = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-10',
      requestId: randomUUID(),
      originalFilename: 'oct-1.pdf',
      ...p1,
    });
    const r2 = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-10',
      requestId: randomUUID(),
      originalFilename: 'oct-2.pdf',
      ...p2,
    });
    const r3 = await useCases.uploadStatement(scope, {
      statementPeriod: '2024-03',
      requestId: randomUUID(),
      originalFilename: 'mar-2024.pdf',
      ...p3,
    });
    const r4 = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-11',
      requestId: randomUUID(),
      originalFilename: 'nov-2026.pdf',
      ...p4,
    });

    expect(r1.ok && r2.ok && r3.ok && r4.ok).toBe(true);

    // S04: duplicate active SHA-256 rejected BEFORE Blob write
    const putCountBefore = store.putCountByKey.size;
    const dup = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-11',
      requestId: randomUUID(),
      originalFilename: 'copy-of-oct-1.pdf',
      ...p1,
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.code).toBe('DUPLICATE_STATEMENT');
      expect(dup.existingStatementPeriod).toBe('2026-10');
    }
    expect(store.putCountByKey.size).toBe(putCountBefore);

    // S02: keyset pagination with limit = 2 returns all 4 unique docs in exact order without skips/dups
    const page1 = await useCases.listStatements(scope, { limit: 2 });
    expect(page1.ok).toBe(true);
    if (!page1.ok) throw new Error('expected page1');
    expect(page1.value.items).toHaveLength(2);
    expect(page1.value.nextCursor).not.toBeNull();

    const page2 = await useCases.listStatements(scope, {
      limit: 2,
      cursor: page1.value.nextCursor,
    });
    expect(page2.ok).toBe(true);
    if (!page2.ok) throw new Error('expected page2');
    expect(page2.value.items).toHaveLength(2);
    expect(page2.value.nextCursor).toBeNull();

    const all = [...page1.value.items, ...page2.value.items];
    expect(new Set(all.map((d) => d.id)).size).toBe(4);
    expect(all.map((d) => d.statementPeriod)).toEqual(['2026-11', '2026-10', '2026-10', '2024-03']);
  });

  it('S05, S07, S10, S11: idempotency, cross-owner 404, safe delete + re-upload, and DB immutability triggers', async () => {
    const scopeA = await seedOwnerAndAccount();
    const scopeB = await seedOwnerAndAccount();
    const repo = createStatementRepository(database.db);
    const store = createMemoryStatementStore();
    const useCases = createStatementUseCases({
      repository: repo,
      blobStore: store,
      computeSha256Hex: sha256,
      now: () => new Date('2026-12-20T11:00:00.000Z'),
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => randomUUID(),
    });

    const pdf = makePdf('delete-lifecycle');
    const req1 = randomUUID();
    const uploaded = await useCases.uploadStatement(scopeA, {
      statementPeriod: '2026-10',
      requestId: req1,
      originalFilename: 'sensitive-iban-name.pdf',
      ...pdf,
    });
    expect(uploaded.ok).toBe(true);
    if (!uploaded.ok) throw new Error('expected upload');
    const docId = uploaded.value.document.id;

    // S05: idempotent replay & payload conflict
    const replay = await useCases.uploadStatement(scopeA, {
      statementPeriod: '2026-10',
      requestId: req1,
      originalFilename: 'sensitive-iban-name.pdf',
      ...pdf,
    });
    expect(replay.ok).toBe(true);
    if (replay.ok) expect(replay.value.created).toBe(false);

    const conflict = await useCases.uploadStatement(scopeA, {
      statementPeriod: '2026-09',
      requestId: req1,
      originalFilename: 'sensitive-iban-name.pdf',
      ...pdf,
    });
    expect(conflict).toEqual({ ok: false, code: 'IDEMPOTENCY_CONFLICT' });

    // S07: owner B cannot view or delete owner A's document
    expect(await useCases.openStatementFile(scopeB, docId)).toEqual({
      ok: false,
      code: 'NOT_FOUND',
    });
    expect(
      await useCases.deleteStatement(scopeB, { documentId: docId, deleteRequestId: randomUUID() }),
    ).toEqual({ ok: false, code: 'NOT_FOUND' });

    // S10: delete + idempotent repeat delete + new deleteRequestId -> 404 + old upload req1 -> REQUEST_ALREADY_DELETED
    const delReq1 = randomUUID();
    const deleted = await useCases.deleteStatement(scopeA, {
      documentId: docId,
      deleteRequestId: delReq1,
    });
    expect(deleted.ok).toBe(true);
    if (deleted.ok) expect(deleted.value.blobDeleted).toBe(true);

    const repeatDel = await useCases.deleteStatement(scopeA, {
      documentId: docId,
      deleteRequestId: delReq1,
    });
    expect(repeatDel.ok).toBe(true);

    const newDel = await useCases.deleteStatement(scopeA, {
      documentId: docId,
      deleteRequestId: randomUUID(),
    });
    expect(newDel).toEqual({ ok: false, code: 'NOT_FOUND' });

    const replayOldUpload = await useCases.uploadStatement(scopeA, {
      statementPeriod: '2026-10',
      requestId: req1,
      originalFilename: 'sensitive-iban-name.pdf',
      ...pdf,
    });
    expect(replayOldUpload).toEqual({ ok: false, code: 'REQUEST_ALREADY_DELETED' });

    // Re-upload same PDF with NEW requestId succeeds and creates a new document ID
    const reuploaded = await useCases.uploadStatement(scopeA, {
      statementPeriod: '2026-10',
      requestId: randomUUID(),
      originalFilename: 'reupload.pdf',
      ...pdf,
    });
    expect(reuploaded.ok).toBe(true);
    if (reuploaded.ok) {
      expect(reuploaded.value.document.id).not.toBe(docId);
    }

    // S11: DB triggers forbid physical DELETE, illegal status transition, and event mutation
    await expect(
      database.db.delete(s.statementDocuments).where(eq(s.statementDocuments.id, docId)),
    ).rejects.toThrow();

    await expect(
      database.db
        .update(s.statementDocuments)
        .set({ status: 'ACTIVE' })
        .where(eq(s.statementDocuments.id, docId)),
    ).rejects.toThrow();

    await expect(
      database.db
        .update(s.statementDocuments)
        .set({ statementPeriod: '2026-01' })
        .where(eq(s.statementDocuments.id, docId)),
    ).rejects.toThrow();

    const events = await database.db
      .select()
      .from(s.statementDocumentEvents)
      .where(eq(s.statementDocumentEvents.documentId, docId));
    expect(events).toHaveLength(2);
    // Verify metadata_json never stores original_filename or storage_key
    for (const ev of events) {
      const jsonStr = JSON.stringify(ev.metadataJson);
      expect(jsonStr).not.toContain('sensitive-iban-name');
      expect(jsonStr).not.toContain('statements/');
    }

    await expect(
      database.db
        .delete(s.statementDocumentEvents)
        .where(eq(s.statementDocumentEvents.documentId, docId)),
    ).rejects.toThrow();
  });

  it('S14: negative financial invariants — archive upload/list/open/delete/cleanup causes ZERO mutation of financial state', async () => {
    const scope = await seedOwnerAndAccount();
    const periodId = randomUUID();
    await database.db.insert(s.budgetPeriods).values({
      id: periodId,
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      period: '2026-12',
    });

    // Seed real synthetic financial checkpoint + allocation via commitBatch
    const checkpointId = randomUUID();
    const revisionId = randomUUID();
    const positionId = randomUUID();
    await commitBatch(
      database.db,
      {
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        requestId: randomUUID(),
        expectedRevision: BigInt(0),
        kind: 'TEST_SEED',
        payload: { balance: '80000' },
      },
      async (tx, batch) => {
        const base = {
          ownerUserId: scope.ownerUserId,
          accountId: scope.accountId,
          budgetUpdateId: batch.id,
          recordedSeq: batch.recordedSeq,
        };
        await tx.insert(s.historicalPositions).values({
          ...base,
          id: positionId,
          historicalDate: '2026-12-10',
          kind: 'CONFIRMED',
        });
        await tx.insert(s.balanceCheckpoints).values({
          ...base,
          id: checkpointId,
          logicalFactId: checkpointId,
          positionId,
          observedDate: '2026-12-10',
          balanceCents: BigInt(80000),
          reason: 'Synthetic seed',
        });
        await tx.insert(s.allocationRevisions).values({
          ...base,
          id: revisionId,
          logicalFactId: revisionId,
          checkpointId,
          positionId,
          effectiveDate: '2026-12-10',
          changeKind: 'ACTUAL_CHECK',
        });
        await tx.insert(s.periodAllocations).values({
          id: randomUUID(),
          ownerUserId: scope.ownerUserId,
          accountId: scope.accountId,
          allocationRevisionId: revisionId,
          periodId,
          amountCents: BigInt(80000),
        });
        await tx
          .update(s.accounts)
          .set({ activeAllocationRevisionId: revisionId })
          .where(eq(s.accounts.id, scope.accountId));
      },
    );

    const snapshotFinance = async () => {
      const [acct] = await database.db
        .select()
        .from(s.accounts)
        .where(eq(s.accounts.id, scope.accountId));
      const updates = await database.db
        .select()
        .from(s.budgetUpdates)
        .where(eq(s.budgetUpdates.accountId, scope.accountId));
      const checks = await database.db
        .select()
        .from(s.balanceCheckpoints)
        .where(eq(s.balanceCheckpoints.accountId, scope.accountId));
      const allocs = await database.db
        .select()
        .from(s.periodAllocations)
        .where(eq(s.periodAllocations.accountId, scope.accountId));
      const closings = await database.db
        .select()
        .from(s.monthClosings)
        .where(eq(s.monthClosings.accountId, scope.accountId));
      const audits = await database.db
        .select()
        .from(s.auditEvents)
        .where(eq(s.auditEvents.accountId, scope.accountId));
      return {
        aggregateRevision: acct.aggregateRevision,
        recordedSeq: acct.recordedSeq,
        activeAllocationRevisionId: acct.activeAllocationRevisionId,
        updatesCount: updates.length,
        checksBalance: checks.map((c) => c.balanceCents),
        allocsAmount: allocs.map((a) => a.amountCents),
        closingsCount: closings.length,
        auditsCount: audits.length,
      };
    };

    const before = await snapshotFinance();

    const repo = createStatementRepository(database.db);
    const store = createMemoryStatementStore();
    const useCases = createStatementUseCases({
      repository: repo,
      blobStore: store,
      computeSha256Hex: sha256,
      now: () => new Date('2026-12-20T12:00:00.000Z'),
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => randomUUID(),
    });

    const pdf = makePdf('finance-isolation');
    const uploaded = await useCases.uploadStatement(scope, {
      statementPeriod: '2026-12',
      requestId: randomUUID(),
      originalFilename: 'dec.pdf',
      ...pdf,
    });
    expect(uploaded.ok).toBe(true);
    if (!uploaded.ok) throw new Error('expected upload');

    await useCases.listStatements(scope);
    const opened = await useCases.openStatementFile(scope, uploaded.value.document.id);
    expect(opened.ok).toBe(true);
    await useCases.deleteStatement(scope, {
      documentId: uploaded.value.document.id,
      deleteRequestId: randomUUID(),
    });
    await useCases.reconcileAndCleanupStatementBlobs(scope);

    const after = await snapshotFinance();
    expect(after).toEqual(before);
  });

  it('S16: explicit reconcile handles expired PENDING, 24h FAILED_UPLOAD grace, finalized tombstone late object, and skips unknown keys', async () => {
    const scope = await seedOwnerAndAccount();
    const repo = createStatementRepository(database.db);
    const store = createMemoryStatementStore();
    const t0 = new Date('2026-12-20T12:00:00.000Z');
    const useCases = createStatementUseCases({
      repository: repo,
      blobStore: store,
      computeSha256Hex: sha256,
      now: () => t0,
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => randomUUID(),
    });

    // Seed stale PENDING_UPLOAD (120s old > 90s lease)
    const stalePendingId = randomUUID();
    const staleKey = `statements/${scope.accountId}/${stalePendingId}.pdf`;
    await repo.reserveUpload({
      documentId: stalePendingId,
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      statementPeriod: '2026-10',
      originalFilename: 'stale.pdf',
      byteSize: 64,
      sha256Hex: makePdf('stale').sha256Hex,
      storageProvider: 'local_fs',
      storageKey: staleKey,
      requestId: randomUUID(),
      uploadedBy: scope.ownerUserId,
      now: new Date(t0.getTime() - 120_000),
    });

    // Seed finalized tombstone (FAILED_UPLOAD, storage_key = NULL) + late object in Blob!
    const tombstoneId = randomUUID();
    const tombstoneKey = `statements/${scope.accountId}/${tombstoneId}.pdf`;
    await repo.reserveUpload({
      documentId: tombstoneId,
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      statementPeriod: '2026-09',
      originalFilename: 'tomb.pdf',
      byteSize: 64,
      sha256Hex: makePdf('tomb').sha256Hex,
      storageProvider: 'local_fs',
      storageKey: tombstoneKey,
      requestId: randomUUID(),
      uploadedBy: scope.ownerUserId,
      now: new Date(t0.getTime() - 26 * 3600 * 1000),
    });
    await repo.markUploadFailed({
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      documentId: tombstoneId,
    });
    await repo.markBlobDeleted({
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      documentId: tombstoneId,
      now: new Date(t0.getTime() - 1 * 3600 * 1000),
    });
    // Late object arrives after finalization!
    store.seedObject(tombstoneKey, makePdf('tomb').bytes);

    // Seed unrecognized key without DB row
    const unknownKey = `statements/${scope.accountId}/untracked-file.pdf`;
    store.seedObject(unknownKey, makePdf('unknown').bytes);

    const report = await useCases.reconcileAndCleanupStatementBlobs(scope, {
      batchLimit: 50,
      now: t0,
    });

    expect(report.expiredPendingCount).toBe(1);
    expect(report.orphanBlobsDeleted).toBe(1);
    expect(report.skippedUnknownKeys).toBe(1);
    expect(store.entries.has(tombstoneKey)).toBe(false);
    expect(store.entries.has(unknownKey)).toBe(true);

    // Verify stalePending transitioned to FAILED_UPLOAD and is NOT finalized yet (< 24h)
    const staleRow = await repo.findById({
      ownerUserId: scope.ownerUserId,
      accountId: scope.accountId,
      documentId: stalePendingId,
    });
    expect(staleRow?.status).toBe('FAILED_UPLOAD');
    expect(staleRow?.blobDeletedAt).toBeNull();
    expect(staleRow?.storageKey).toBe(staleKey);

    // Confirm raw SQL migration table count check works cleanly
    const tables = await database.db.execute(
      sql`SELECT table_name FROM information_schema.tables WHERE table_schema='public'`,
    );
    expect(tables.rows).toHaveLength(22);
  });

  it('Fix #1 & Fix #3 (real PG + LocalFsStatementStore): protected POST /api/statements/reconcile cleans paginated local blobs and rejects same-size tampered PENDING_UPLOAD recovery', async () => {
    const scope = await seedOwnerAndAccount();
    const dir = await mkdtemp(join(tmpdir(), 'hb-025-pg-reconcile-'));
    try {
      const repo = createStatementRepository(database.db);
      const localStore = createLocalFsStatementStore(dir);
      const t0 = new Date('2026-12-20T12:00:00.000Z');
      const useCases = createStatementUseCases({
        repository: repo,
        blobStore: localStore,
        computeSha256Hex: sha256,
        now: () => t0,
        currentBerlinMonth: () => '2026-12',
        newDocumentId: () => randomUUID(),
      });

      // 1. Upload an ACTIVE document (must be preserved by reconcile)
      const activePdf = makePdf('keep-active-1');
      const uploaded = await useCases.uploadStatement(scope, {
        statementPeriod: '2026-11',
        requestId: randomUUID(),
        originalFilename: 'active.pdf',
        ...activePdf,
      });
      expect(uploaded.ok).toBe(true);
      if (!uploaded.ok) throw new Error('expected active upload');

      // 2. Seed a finalized tombstone (storage_key = NULL) whose late file exists on LocalFs
      const tombId = randomUUID();
      const tombKey = `statements/${scope.accountId}/${tombId}.pdf`;
      await repo.reserveUpload({
        documentId: tombId,
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        statementPeriod: '2026-08',
        originalFilename: 'late-tomb.pdf',
        byteSize: 64,
        sha256Hex: makePdf('late-tomb-1').sha256Hex,
        storageProvider: 'local_fs',
        storageKey: tombKey,
        requestId: randomUUID(),
        uploadedBy: scope.ownerUserId,
        now: new Date(t0.getTime() - 30 * 3600 * 1000),
      });
      await repo.markUploadFailed({
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        documentId: tombId,
      });
      await repo.markBlobDeleted({
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        documentId: tombId,
        now: new Date(t0.getTime() - 2 * 3600 * 1000),
      });
      await localStore.putPrivate(tombKey, makePdf('late-tomb-1').bytes, {
        contentType: 'application/pdf',
      });

      // 3. Seed a PENDING_UPLOAD with tampered same-byte-size content (Fix #3)
      const expectedPdf = makePdf('pg-same-size-1111');
      const tamperedPdf = makePdf('pg-same-size-2222');
      expect(expectedPdf.bytes.byteLength).toBe(tamperedPdf.bytes.byteLength);
      const pendingId = randomUUID();
      const pendingReqId = randomUUID();
      const pendingKey = `statements/${scope.accountId}/${pendingId}.pdf`;
      await repo.reserveUpload({
        documentId: pendingId,
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        statementPeriod: '2026-10',
        originalFilename: 'pending.pdf',
        byteSize: expectedPdf.bytes.byteLength,
        sha256Hex: expectedPdf.sha256Hex,
        storageProvider: 'local_fs',
        storageKey: pendingKey,
        requestId: pendingReqId,
        uploadedBy: scope.ownerUserId,
        now: t0,
      });
      await localStore.putPrivate(pendingKey, tamperedPdf.bytes, {
        contentType: 'application/pdf',
      });

      const recoveryResult = await useCases.uploadStatement(scope, {
        statementPeriod: '2026-10',
        requestId: pendingReqId,
        originalFilename: 'pending.pdf',
        ...expectedPdf,
      });
      expect(recoveryResult).toEqual({ ok: false, code: 'STORAGE_ERROR' });
      const pendingAfter = await repo.findById({
        ownerUserId: scope.ownerUserId,
        accountId: scope.accountId,
        documentId: pendingId,
      });
      expect(pendingAfter?.status).toBe('PENDING_UPLOAD');

      // 4. Invoke protected POST /api/statements/reconcile entry point with pagination (batchLimit = 1)
      const handler = createStatementReconcileHandler({
        authorize: async () => ({ ok: true, scope }),
        reconcileStatements: useCases.reconcileAndCleanupStatementBlobs,
      });

      let cursor: string | null = null;
      let totalOrphansDeleted = 0;
      let totalSkippedActiveOrPending = 0;
      for (let step = 0; step < 5; step += 1) {
        const res = await handler(
          new Request('http://127.0.0.1:3000/api/statements/reconcile', {
            method: 'POST',
            headers: {
              origin: 'http://127.0.0.1:3000',
              'sec-fetch-site': 'same-origin',
              'content-type': 'application/json',
            },
            body: JSON.stringify({ batchLimit: 1, listCursor: cursor }),
          }),
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
          ok: boolean;
          report: {
            orphanBlobsDeleted: number;
            skippedActiveOrPendingKeys: number;
            nextListCursor: string | null;
            hasMoreList: boolean;
          };
        };
        expect(body.ok).toBe(true);
        totalOrphansDeleted += body.report.orphanBlobsDeleted;
        totalSkippedActiveOrPending += body.report.skippedActiveOrPendingKeys;
        cursor = body.report.nextListCursor;
        if (!body.report.hasMoreList) {
          break;
        }
      }

      expect(totalOrphansDeleted).toBe(1);
      expect(totalSkippedActiveOrPending).toBe(2);
      expect(await localStore.headPrivate(tombKey)).toEqual({ found: false });
      const activeKey = `statements/${scope.accountId}/${uploaded.value.document.id}.pdf`;
      expect((await localStore.headPrivate(activeKey)).found).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
