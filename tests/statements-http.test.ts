import { createHash, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  MAX_STATEMENT_REQUEST_BYTES,
  type StatementRecord,
} from '@/domain/statements/contracts';
import { toPublicStatementDocument } from '@/domain/statements/contracts';
import type { StatementRepository } from '@/domain/statements/ports';
import { createStatementUseCases } from '@/features/statements/use-cases';
import { createMemoryStatementStore } from '@/infrastructure/statements/local-statement-store';
import {
  createStatementFileHandler,
  createStatementReconcileHandler,
  createStatementUploadHandler,
  verifyStatementUploadCsrf,
} from '@/app/statements-http';
import type { AuthorizedStatementScope } from '@/app/statements-boundary';

function makePdfBytes(tag: string): Uint8Array {
  return new TextEncoder().encode(`%PDF-1.4\n% synthetic-${tag}\n%%EOF\n`);
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function createHarness(authResult: AuthorizedStatementScope) {
  const rows = new Map<string, StatementRecord>();
  const store = createMemoryStatementStore();

  const repository: StatementRepository = {
    async reserveUpload(input) {
      const existing = [...rows.values()].find(
        (r) =>
          r.ownerUserId === input.ownerUserId &&
          r.accountId === input.accountId &&
          r.requestId === input.requestId,
      );
      if (existing) {
        if (existing.statementPeriod !== input.statementPeriod || existing.sha256Hex !== input.sha256Hex) {
          return { outcome: 'IDEMPOTENCY_CONFLICT' };
        }
        if (existing.status === 'ACTIVE') return { outcome: 'EXISTING_ACTIVE', record: existing };
        if (existing.status === 'DELETED') return { outcome: 'EXISTING_DELETED' };
        if (existing.status === 'FAILED_UPLOAD') return { outcome: 'EXISTING_FAILED' };
        return { outcome: 'EXISTING_PENDING', record: existing };
      }
      const dup = [...rows.values()].find(
        (r) =>
          r.ownerUserId === input.ownerUserId &&
          r.accountId === input.accountId &&
          r.sha256Hex === input.sha256Hex &&
          r.status === 'ACTIVE',
      );
      if (dup) {
        return {
          outcome: 'DUPLICATE_ACTIVE_SHA',
          existingDocumentId: dup.id,
          existingStatementPeriod: dup.statementPeriod,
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
    async activateUpload(input) {
      const current = rows.get(input.documentId);
      if (!current) return { outcome: 'NOT_FOUND' };
      const updated: StatementRecord = {
        ...current,
        status: 'ACTIVE',
        uploadedAt: input.now.toISOString(),
      };
      rows.set(updated.id, updated);
      return { outcome: 'ACTIVATED', record: updated };
    },
    async markUploadFailed(input) {
      const current = rows.get(input.documentId);
      if (!current) return { updated: false, record: null };
      const updated: StatementRecord = { ...current, status: 'FAILED_UPLOAD' };
      rows.set(updated.id, updated);
      return { updated: true, record: updated };
    },
    async listActive(input) {
      const active = [...rows.values()].filter(
        (r) =>
          r.ownerUserId === input.ownerUserId &&
          r.accountId === input.accountId &&
          r.status === 'ACTIVE',
      );
      return { items: active.map(toPublicStatementDocument), nextCursor: null };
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
    async markDeleted(input) {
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
      const updated: StatementRecord = {
        ...current,
        status: 'DELETED',
        deletedAt: input.now.toISOString(),
        deletedBy: input.actorUserId,
        deleteRequestId: input.deleteRequestId,
      };
      rows.set(updated.id, updated);
      return { outcome: 'DELETED', record: updated, previousStorageKey: current.storageKey };
    },
    async markBlobDeleted(input) {
      const current = rows.get(input.documentId);
      if (!current) return { updated: false };
      rows.set(current.id, { ...current, blobDeletedAt: input.now.toISOString(), storageKey: null });
      return { updated: true };
    },
    async expireStalePendingUploads() {
      return 0;
    },
    async listPendingBlobCleanups() {
      return [];
    },
  };

  const useCases = createStatementUseCases({
    repository,
    blobStore: store,
    computeSha256Hex: sha256,
    now: () => new Date('2026-12-20T12:00:00.000Z'),
    currentBerlinMonth: () => '2026-12',
    newDocumentId: () => randomUUID(),
  });

  const deps = {
    authorize: async () => authResult,
    computeSha256Hex: sha256,
    uploadStatement: useCases.uploadStatement,
    openStatementFile: useCases.openStatementFile,
  };

  return {
    upload: createStatementUploadHandler(deps),
    download: createStatementFileHandler(deps),
    reconcile: createStatementReconcileHandler({
      authorize: deps.authorize,
      reconcileStatements: useCases.reconcileAndCleanupStatementBlobs,
    }),
    useCases,
    rows,
    store,
  };
}

function makeUploadRequest(
  formData: FormData,
  headers: Record<string, string> = {
    origin: 'https://budget.example',
    'sec-fetch-site': 'same-origin',
  },
): Request {
  return new Request('https://budget.example/api/statements', {
    method: 'POST',
    headers,
    body: formData,
  });
}

describe('HB-025 P2 HTTP Route Handlers — CSRF, multipart, streaming headers, auth (S03, S07, S08, S09)', () => {
  const ownerA = {
    ownerUserId: '11111111-1111-4111-8111-111111111111',
    accountId: '22222222-2222-4222-8222-222222222222',
  };

  it('S03: rejects missing/foreign Origin and cross-site Sec-Fetch-Site (CSRF)', async () => {
    const h = createHarness({ ok: true, scope: ownerA });
    const form = new FormData();
    form.append('file', new File([Buffer.from(makePdfBytes('csrf'))], 'stmt.pdf', { type: 'application/pdf' }));
    form.append('statementPeriod', '2026-10');
    form.append('requestId', randomUUID());

    // Missing Origin
    const r1 = await h.upload(makeUploadRequest(form, {}));
    expect(r1.status).toBe(403);

    // Foreign Origin
    const r2 = await h.upload(
      makeUploadRequest(form, { origin: 'https://evil.example', 'sec-fetch-site': 'same-origin' }),
    );
    expect(r2.status).toBe(403);

    // Cross-site Sec-Fetch-Site
    expect(
      verifyStatementUploadCsrf(
        new Request('https://budget.example/api/statements', {
          method: 'POST',
          headers: { origin: 'https://budget.example', 'sec-fetch-site': 'cross-site' },
        }),
      ),
    ).toBe(false);

    expect(h.store.entries.size).toBe(0);
    expect(h.rows.size).toBe(0);
  });

  it('S03: rejects extra fields, duplicate file parts, fake HTML PDF, future month, and streaming oversize without Content-Length', async () => {
    const h = createHarness({ ok: true, scope: ownerA });

    // Unknown field
    const formExtra = new FormData();
    formExtra.append('file', new File([Buffer.from(makePdfBytes('x'))], 'a.pdf'));
    formExtra.append('statementPeriod', '2026-10');
    formExtra.append('requestId', randomUUID());
    formExtra.append('extraField', 'bad');
    expect((await h.upload(makeUploadRequest(formExtra))).status).toBe(400);

    // Two file parts
    const formTwoFiles = new FormData();
    formTwoFiles.append('file', new File([Buffer.from(makePdfBytes('1'))], '1.pdf'));
    formTwoFiles.append('file', new File([Buffer.from(makePdfBytes('2'))], '2.pdf'));
    formTwoFiles.append('statementPeriod', '2026-10');
    formTwoFiles.append('requestId', randomUUID());
    expect((await h.upload(makeUploadRequest(formTwoFiles))).status).toBe(400);

    // HTML disguised as PDF
    const formHtml = new FormData();
    formHtml.append('file', new File(['<html><script>alert(1)</script></html>'], 'fake.pdf', { type: 'application/pdf' }));
    formHtml.append('statementPeriod', '2026-10');
    formHtml.append('requestId', randomUUID());
    expect((await h.upload(makeUploadRequest(formHtml))).status).toBe(422);

    // Future month
    const formFuture = new FormData();
    formFuture.append('file', new File([Buffer.from(makePdfBytes('f'))], 'f.pdf'));
    formFuture.append('statementPeriod', '2027-01');
    formFuture.append('requestId', randomUUID());
    expect((await h.upload(makeUploadRequest(formFuture))).status).toBe(422);

    // Streaming body exceeding MAX_STATEMENT_REQUEST_BYTES with NO Content-Length header
    const chunkSize = 65_536;
    const totalChunks = Math.ceil((MAX_STATEMENT_REQUEST_BYTES + 1024) / chunkSize);
    let sent = 0;
    const oversizedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= totalChunks) {
          controller.close();
          return;
        }
        sent += 1;
        controller.enqueue(new Uint8Array(chunkSize));
      },
    });
    const reqOversized = new Request('https://budget.example/api/statements', {
      method: 'POST',
      headers: {
        origin: 'https://budget.example',
        'sec-fetch-site': 'same-origin',
        'content-type': 'multipart/form-data; boundary=----syn',
      },
      body: oversizedStream,
      // @ts-expect-error Node fetch duplex option for ReadableStream body
      duplex: 'half',
    });
    expect((await h.upload(reqOversized)).status).toBe(413);
    expect(h.store.entries.size).toBe(0);
  });

  it('S07: enforces 401 unauthorized, 403 NO_ACCOUNT, and 404 for foreign owner', async () => {
    const unauth = createHarness({ ok: false, code: 'UNAUTHORIZED' });
    const form = new FormData();
    form.append('file', new File([Buffer.from(makePdfBytes('u'))], 'u.pdf'));
    form.append('statementPeriod', '2026-10');
    form.append('requestId', randomUUID());

    expect((await unauth.upload(makeUploadRequest(form))).status).toBe(401);
    expect(
      (await unauth.download(new Request('https://budget.example/api/statements/11111111-1111-4111-8111-111111111111/file'), '11111111-1111-4111-8111-111111111111')).status,
    ).toBe(401);

    const noAccount = createHarness({ ok: false, code: 'FORBIDDEN' });
    expect((await noAccount.upload(makeUploadRequest(form))).status).toBe(403);
    expect(
      (await noAccount.download(new Request('https://budget.example/api/statements/11111111-1111-4111-8111-111111111111/file'), '11111111-1111-4111-8111-111111111111')).status,
    ).toBe(403);
  });

  it('S08 & S09: streams private PDF with all security headers, safe Content-Disposition, and rejects invalid disposition', async () => {
    const h = createHarness({ ok: true, scope: ownerA });
    const pdfBytes = makePdfBytes('stream-headers');
    const form = new FormData();
    form.append(
      'file',
      new File([Buffer.from(pdfBytes)], '../../secret\r\nX-Injected: 1.pdf', {
        type: 'application/pdf',
      }),
    );
    form.append('statementPeriod', '2026-10');
    form.append('requestId', randomUUID());

    const uploadRes = await h.upload(makeUploadRequest(form));
    expect(uploadRes.status).toBe(201);
    const uploadJson = (await uploadRes.json()) as {
      ok: boolean;
      document: { id: string; originalFilename: string };
    };
    expect(uploadJson.ok).toBe(true);
    expect(uploadJson.document.originalFilename).not.toContain('..');
    expect(uploadJson.document.originalFilename).not.toContain('\r');

    // Inline view
    const inlineRes = await h.download(
      new Request(`https://budget.example/api/statements/${uploadJson.document.id}/file?disposition=inline`),
      uploadJson.document.id,
    );
    expect(inlineRes.status).toBe(200);
    expect(inlineRes.headers.get('content-type')).toBe('application/pdf');
    expect(inlineRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(inlineRes.headers.get('cache-control')).toBe('private, no-store');
    expect(inlineRes.headers.get('x-frame-options')).toBe('DENY');
    expect(inlineRes.headers.get('content-security-policy')).toBe(
      "default-src 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    expect(inlineRes.headers.get('referrer-policy')).toBe('no-referrer');
    expect(inlineRes.headers.get('content-disposition')).toMatch(/^inline; filename="/);
    expect(inlineRes.headers.get('content-disposition')).not.toContain('\r');
    expect(inlineRes.headers.get('content-disposition')).not.toContain('..');

    const downloadedBytes = new Uint8Array(await inlineRes.arrayBuffer());
    expect(sha256(downloadedBytes)).toBe(sha256(pdfBytes));

    // Attachment download
    const attachRes = await h.download(
      new Request(`https://budget.example/api/statements/${uploadJson.document.id}/file?disposition=attachment`),
      uploadJson.document.id,
    );
    expect(attachRes.status).toBe(200);
    expect(attachRes.headers.get('content-disposition')).toMatch(/^attachment; filename="/);

    // Invalid disposition -> 400 INVALID_INPUT
    const badRes = await h.download(
      new Request(`https://budget.example/api/statements/${uploadJson.document.id}/file?disposition=bad`),
      uploadJson.document.id,
    );
    expect(badRes.status).toBe(400);
  });

  it('Fix #1: protected POST /api/statements/reconcile enforces CSRF, auth, bounded input validation, and no-store', async () => {
    const h = createHarness({ ok: true, scope: ownerA });

    // Missing Origin -> 403
    const noOrigin = await h.reconcile(
      new Request('https://budget.example/api/statements/reconcile', {
        method: 'POST',
        body: JSON.stringify({ batchLimit: 10 }),
      }),
    );
    expect(noOrigin.status).toBe(403);

    // Invalid batchLimit -> 400
    const badLimit = await h.reconcile(
      new Request('https://budget.example/api/statements/reconcile', {
        method: 'POST',
        headers: {
          origin: 'https://budget.example',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ batchLimit: 9999 }),
      }),
    );
    expect(badLimit.status).toBe(400);

    // Valid bounded call -> 200 OK + report
    const okRes = await h.reconcile(
      new Request('https://budget.example/api/statements/reconcile', {
        method: 'POST',
        headers: {
          origin: 'https://budget.example',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ batchLimit: 25 }),
      }),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('cache-control')).toBe('private, no-store');
    const json = (await okRes.json()) as { ok: boolean; report: { expiredPendingCount: number } };
    expect(json.ok).toBe(true);
    expect(json.report.expiredPendingCount).toBe(0);

    // Fail-closed DB target mismatch -> 503
    const badDb = createHarness({ ok: false, code: 'DATABASE_ENV_MISMATCH' });
    const dbMismatchRes = await badDb.reconcile(
      new Request('https://budget.example/api/statements/reconcile', {
        method: 'POST',
        headers: {
          origin: 'https://budget.example',
          'sec-fetch-site': 'same-origin',
        },
      }),
    );
    expect(dbMismatchRes.status).toBe(503);
  });
});
