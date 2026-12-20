import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { buildStatementDiagnosticEvent, type StatementDiagnosticEvent } from '@/features/statements/diagnostics';
import { createStatementUseCases } from '@/features/statements/use-cases';
import type { StatementBlobStore, StatementRepository } from '@/domain/statements/ports';
import type { StatementRecord } from '@/domain/statements/contracts';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
const DOC_ID = '33333333-3333-4333-8333-333333333333';
const REQ_ID = '44444444-4444-4444-8444-444444444444';
const DEL_REQ_ID = '55555555-5555-4555-8555-555555555555';
const CORR_ID = '66666666-6666-4666-8666-666666666666';
const NOW = new Date('2026-12-20T17:35:33.000Z');
const SYNTHETIC_PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
const SYNTHETIC_SHA = createHash('sha256').update(SYNTHETIC_PDF).digest('hex');

function createPendingRecord(): StatementRecord {
  return {
    id: DOC_ID,
    ownerUserId: OWNER_ID,
    accountId: ACCOUNT_ID,
    statementPeriod: '2026-12',
    status: 'PENDING_UPLOAD',
    originalFilename: 'secret-statement-name.pdf',
    mimeType: 'application/pdf',
    byteSize: SYNTHETIC_PDF.byteLength,
    sha256Hex: SYNTHETIC_SHA,
    storageProvider: 'vercel_blob',
    storageKey: `statements/${ACCOUNT_ID}/${DOC_ID}.pdf`,
    requestId: REQ_ID,
    deleteRequestId: null,
    createdAt: NOW.toISOString(),
    uploadedAt: null,
    uploadedBy: OWNER_ID,
    deletedAt: null,
    deletedBy: null,
    blobDeletedAt: null,
  };
}

function createBlobStoreStub(overrides: Partial<StatementBlobStore> = {}): StatementBlobStore {
  return {
    provider: 'vercel_blob',
    putPrivate: vi.fn(async () => ({
      url: 'https://example.private.blob.vercel-storage.com/test.pdf',
      pathname: `statements/${ACCOUNT_ID}/${DOC_ID}.pdf`,
    })),
    getPrivate: vi.fn(async () => ({ found: false as const })),
    headPrivate: vi.fn(async () => ({ found: false as const })),
    deletePrivate: vi.fn(async () => ({ deleted: true })),
    listPrivate: vi.fn(async () => ({ keys: [], cursor: null, hasMore: false })),
    ...overrides,
  };
}

function createRepositoryStub(overrides: Partial<StatementRepository> = {}): StatementRepository {
  return {
    reserveUpload: vi.fn(async () => ({
      outcome: 'RESERVED_NEW' as const,
      record: createPendingRecord(),
    })),
    activateUpload: vi.fn(async () => ({
      outcome: 'ACTIVATED' as const,
      record: { ...createPendingRecord(), status: 'ACTIVE' as const, uploadedAt: NOW.toISOString() },
    })),
    markUploadFailed: vi.fn(async () => ({ updated: true, record: null })),
    markDeleted: vi.fn(async () => ({ outcome: 'NOT_FOUND' as const })),
    markBlobDeleted: vi.fn(async () => ({ updated: true })),
    listActive: vi.fn(async () => ({ items: [], nextCursor: null })),
    findById: vi.fn(async () => null),
    expireStalePendingUploads: vi.fn(async () => 0),
    listPendingBlobCleanups: vi.fn(async () => []),
    ...overrides,
  };
}

describe('HB-025 safe upload diagnostics', () => {
  it('emits only closed-projection technical fields and drops message, stack, detail, URLs and secrets', () => {
    const rawError = Object.assign(
      new Error('postgres://user:super-secret@ep-host/neondb secret-statement-name.pdf'),
      {
        name: 'DrizzleQueryError',
        detail: 'Key (owner_user_id)=(11111111-1111-4111-8111-111111111111) failed',
        cause: Object.assign(new Error('sensitive cause text'), {
          name: 'DatabaseError',
          code: '23514',
          constraint: 'statement_status_columns_consistent',
        }),
      },
    );

    const event = buildStatementDiagnosticEvent('RESERVE_UPLOAD', rawError, {
      correlationId: CORR_ID,
      timestamp: NOW.toISOString(),
    });

    expect(event).toEqual({
      category: 'STATEMENT_OPERATION_FAILED',
      phase: 'RESERVE_UPLOAD',
      errorName: 'DrizzleQueryError',
      pgCode: '23514',
      constraint: 'statement_status_columns_consistent',
      causeErrorName: 'DatabaseError',
      correlationId: CORR_ID,
      timestamp: NOW.toISOString(),
    });

    expect(Object.keys(event).sort()).toEqual([
      'category',
      'causeErrorName',
      'constraint',
      'correlationId',
      'errorName',
      'pgCode',
      'phase',
      'timestamp',
    ]);

    const serialized = JSON.stringify(event);
    expect(serialized).not.toContain('super-secret');
    expect(serialized).not.toContain('postgres://');
    expect(serialized).not.toContain('secret-statement-name.pdf');
    expect(serialized).not.toContain('sensitive cause text');
    expect(serialized).not.toContain(OWNER_ID);
  });

  it('normalizes unknown error names, non-SQLSTATE codes, and unknown constraint names', () => {
    const rawError = {
      name: 'CustomSecretError_password123',
      code: 'SECRET_URL_TOKEN',
      constraint: 'unknown_user_table_constraint',
      cause: {
        name: 'AnotherLeakedName',
        code: 'bad',
        constraint: 'other_constraint',
      },
    };

    const event = buildStatementDiagnosticEvent('ACTIVATE_UPLOAD', rawError, {
      correlationId: CORR_ID,
      timestamp: NOW.toISOString(),
    });

    expect(event.errorName).toBe('UNKNOWN');
    expect(event.causeErrorName).toBe('UNKNOWN');
    expect(event.pgCode).toBeNull();
    expect(event.constraint).toBeNull();
  });

  it('keeps COMMIT_OUTCOME_UNKNOWN and does not invoke putPrivate when reserveUpload throws', async () => {
    const events: StatementDiagnosticEvent[] = [];
    const blobStore = createBlobStoreStub();
    const repository = createRepositoryStub({
      reserveUpload: vi.fn(async () => {
        throw Object.assign(new Error('leaked db url'), {
          name: 'DatabaseError',
          code: '08006',
        });
      }),
    });

    const useCases = createStatementUseCases({
      repository,
      blobStore,
      computeSha256Hex: (bytes) => createHash('sha256').update(bytes).digest('hex'),
      now: () => NOW,
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => DOC_ID,
      newCorrelationId: () => CORR_ID,
      onFailure: (event) => {
        events.push(event);
      },
    });

    const result = await useCases.uploadStatement(
      { ownerUserId: OWNER_ID, accountId: ACCOUNT_ID },
      {
        statementPeriod: '2026-12',
        requestId: REQ_ID,
        originalFilename: 'secret-statement-name.pdf',
        bytes: SYNTHETIC_PDF,
        sha256Hex: SYNTHETIC_SHA,
      },
    );

    expect(result).toEqual({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' });
    expect(blobStore.putPrivate).not.toHaveBeenCalled();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      phase: 'RESERVE_UPLOAD',
      errorName: 'DatabaseError',
      pgCode: '08006',
      constraint: null,
    });
  });

  it('keeps COMMIT_OUTCOME_UNKNOWN and does not invoke deletePrivate when activateUpload or markDeleted throws', async () => {
    const events: StatementDiagnosticEvent[] = [];
    const blobStore = createBlobStoreStub();
    const repository = createRepositoryStub({
      activateUpload: vi.fn(async () => {
        throw Object.assign(new Error('commit lost'), {
          name: 'TimeoutError',
        });
      }),
      markDeleted: vi.fn(async () => {
        throw Object.assign(new Error('delete commit lost'), {
          name: 'DatabaseError',
          code: '57P01',
        });
      }),
    });

    const useCases = createStatementUseCases({
      repository,
      blobStore,
      computeSha256Hex: (bytes) => createHash('sha256').update(bytes).digest('hex'),
      now: () => NOW,
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => DOC_ID,
      newCorrelationId: () => CORR_ID,
      onFailure: (event) => {
        events.push(event);
      },
    });

    const uploadResult = await useCases.uploadStatement(
      { ownerUserId: OWNER_ID, accountId: ACCOUNT_ID },
      {
        statementPeriod: '2026-12',
        requestId: REQ_ID,
        originalFilename: 'secret.pdf',
        bytes: SYNTHETIC_PDF,
        sha256Hex: SYNTHETIC_SHA,
      },
    );

    const deleteResult = await useCases.deleteStatement(
      { ownerUserId: OWNER_ID, accountId: ACCOUNT_ID },
      {
        documentId: DOC_ID,
        deleteRequestId: DEL_REQ_ID,
      },
    );

    expect(uploadResult).toEqual({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' });
    expect(deleteResult).toEqual({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' });
    expect(blobStore.deletePrivate).not.toHaveBeenCalled();
    expect(events.map((e) => e.phase)).toEqual(['ACTIVATE_UPLOAD', 'MARK_DELETED']);
  });

  it('swallows diagnostic callback failures without changing COMMIT_OUTCOME_UNKNOWN', async () => {
    const repository = createRepositoryStub({
      reserveUpload: vi.fn(async () => {
        throw new Error('db down');
      }),
    });

    const useCases = createStatementUseCases({
      repository,
      blobStore: createBlobStoreStub(),
      computeSha256Hex: (bytes) => createHash('sha256').update(bytes).digest('hex'),
      now: () => NOW,
      currentBerlinMonth: () => '2026-12',
      newDocumentId: () => DOC_ID,
      onFailure: () => {
        throw new Error('logger crashed');
      },
    });

    const result = await useCases.uploadStatement(
      { ownerUserId: OWNER_ID, accountId: ACCOUNT_ID },
      {
        statementPeriod: '2026-12',
        requestId: REQ_ID,
        originalFilename: 'test.pdf',
        bytes: SYNTHETIC_PDF,
        sha256Hex: SYNTHETIC_SHA,
      },
    );

    expect(result).toEqual({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' });
  });
});
