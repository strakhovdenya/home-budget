import 'server-only';
import {
  MAX_STATEMENT_REQUEST_BYTES,
  STATEMENT_CLEANUP_MAX_BATCH_LIMIT,
  type ReconcileCleanupOptions,
  type ReconcileCleanupReport,
  type StatementErrorCode,
  type StatementResult,
  type StatementUploadOutcome,
} from '@/domain/statements/contracts';
import {
  buildSafeContentDisposition,
  parseStatementDisposition,
} from '@/domain/statements/validation';
import type {
  OpenedStatementFile,
  StatementScope,
  UploadStatementCommand,
} from '@/features/statements/use-cases';
import type { AuthorizedStatementScope } from './statements-boundary';

export interface StatementHttpDependencies {
  readonly authorize: () => Promise<AuthorizedStatementScope>;
  readonly computeSha256Hex: (bytes: Uint8Array) => string;
  readonly uploadStatement: (
    scope: StatementScope,
    command: UploadStatementCommand,
  ) => Promise<StatementResult<StatementUploadOutcome>>;
  readonly openStatementFile: (
    scope: StatementScope,
    documentId: unknown,
  ) => Promise<StatementResult<OpenedStatementFile>>;
  readonly reconcileStatements?: (
    scope: StatementScope,
    options?: ReconcileCleanupOptions,
  ) => Promise<ReconcileCleanupReport>;
  readonly allowedOrigins?: () => readonly string[];
}

const PDF_CSP_HEADER =
  "default-src 'none'; frame-ancestors 'none'; form-action 'none'";
const ALLOWED_MULTIPART_FIELDS = new Set(['file', 'statementPeriod', 'requestId']);

function jsonNoStore(
  body: Record<string, unknown>,
  status: number,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function mapStatementErrorToHttpStatus(code: StatementErrorCode): number {
  switch (code) {
    case 'UNAUTHORIZED':
      return 401;
    case 'FORBIDDEN':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'INVALID_INPUT':
      return 400;
    case 'FILE_TOO_LARGE':
      return 413;
    case 'UNSUPPORTED_FILE_TYPE':
    case 'FUTURE_PERIOD':
      return 422;
    case 'DUPLICATE_STATEMENT':
    case 'IDEMPOTENCY_CONFLICT':
    case 'UPLOAD_IN_PROGRESS':
    case 'UPLOAD_ATTEMPT_FAILED':
    case 'REQUEST_ALREADY_DELETED':
      return 409;
    case 'COMMIT_OUTCOME_UNKNOWN':
    case 'STORAGE_ENV_MISMATCH':
    case 'DATABASE_ENV_MISMATCH':
    case 'STORAGE_UNAVAILABLE':
    case 'STORAGE_ERROR':
      return 503;
  }
}

function resolveExpectedOrigins(
  request: Request,
  configuredOrigins?: readonly string[],
): Set<string> {
  const origins = new Set<string>();
  if (configuredOrigins) {
    for (const origin of configuredOrigins) {
      try {
        origins.add(new URL(origin).origin);
      } catch {
        // Ignore malformed configured origin.
      }
    }
  }
  try {
    origins.add(new URL(request.url).origin);
  } catch {
    // Ignore unparseable request URL.
  }
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto');
  if (host && proto && (proto === 'http' || proto === 'https')) {
    try {
      origins.add(new URL(`${proto}://${host}`).origin);
    } catch {
      // Ignore malformed forwarded headers.
    }
  }
  return origins;
}

/**
 * Fail-closed CSRF check for POST /api/statements:
 * requires exact Origin match and forbids cross-site Sec-Fetch-Site.
 */
export function verifyStatementUploadCsrf(
  request: Request,
  configuredOrigins?: readonly string[],
): boolean {
  const originHeader = request.headers.get('origin');
  if (!originHeader || originHeader === 'null') {
    return false;
  }

  let normalizedOrigin: string;
  try {
    normalizedOrigin = new URL(originHeader).origin;
  } catch {
    return false;
  }

  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin') {
    return false;
  }

  const expectedOrigins = resolveExpectedOrigins(request, configuredOrigins);
  return expectedOrigins.has(normalizedOrigin);
}

async function readBoundedRequestBody(
  request: Request,
  maxBytes: number,
): Promise<{ readonly ok: true; readonly bytes: Uint8Array } | { readonly ok: false; readonly code: 'FILE_TOO_LARGE' | 'INVALID_INPUT' }> {
  const contentLengthRaw = request.headers.get('content-length');
  if (contentLengthRaw !== null) {
    const parsedLength = Number(contentLengthRaw);
    if (!Number.isFinite(parsedLength) || parsedLength < 0) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
    if (parsedLength > maxBytes) {
      return { ok: false, code: 'FILE_TOO_LARGE' };
    }
  }

  if (!request.body) {
    return { ok: false, code: 'INVALID_INPUT' };
  }

  const reader = request.body.getReader();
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
        return { ok: false, code: 'FILE_TOO_LARGE' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, code: 'INVALID_INPUT' };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, bytes: combined };
}

export function createStatementUploadHandler(deps: StatementHttpDependencies) {
  return async function handleUpload(request: Request): Promise<Response> {
    const configuredOrigins = deps.allowedOrigins?.();
    if (!verifyStatementUploadCsrf(request, configuredOrigins)) {
      return jsonNoStore({ ok: false, code: 'FORBIDDEN' }, 403);
    }

    const auth = await deps.authorize();
    if (!auth.ok) {
      return jsonNoStore(
        { ok: false, code: auth.code },
        mapStatementErrorToHttpStatus(auth.code),
      );
    }

    const contentType = request.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
      return jsonNoStore({ ok: false, code: 'INVALID_INPUT' }, 400);
    }

    const boundedBody = await readBoundedRequestBody(
      request,
      MAX_STATEMENT_REQUEST_BYTES,
    );
    if (!boundedBody.ok) {
      return jsonNoStore(
        { ok: false, code: boundedBody.code },
        mapStatementErrorToHttpStatus(boundedBody.code),
      );
    }

    let formData: FormData;
    try {
      const syntheticRequest = new Request('http://localhost/api/statements', {
        method: 'POST',
        headers: { 'content-type': contentType },
        body: Buffer.from(boundedBody.bytes),
      });
      formData = await syntheticRequest.formData();
    } catch {
      return jsonNoStore({ ok: false, code: 'INVALID_INPUT' }, 400);
    }

    // Enforce strict allowlist: no unknown fields, no duplicate fields.
    for (const key of formData.keys()) {
      if (!ALLOWED_MULTIPART_FIELDS.has(key)) {
        return jsonNoStore({ ok: false, code: 'INVALID_INPUT' }, 400);
      }
    }

    const files = formData.getAll('file');
    const periods = formData.getAll('statementPeriod');
    const requestIds = formData.getAll('requestId');

    if (files.length !== 1 || periods.length !== 1 || requestIds.length !== 1) {
      return jsonNoStore({ ok: false, code: 'INVALID_INPUT' }, 400);
    }

    const fileEntry = files[0];
    const periodEntry = periods[0];
    const requestIdEntry = requestIds[0];

    if (
      !(fileEntry instanceof File) ||
      typeof periodEntry !== 'string' ||
      typeof requestIdEntry !== 'string'
    ) {
      return jsonNoStore({ ok: false, code: 'INVALID_INPUT' }, 400);
    }

    const pdfBytes = new Uint8Array(await fileEntry.arrayBuffer());
    const sha256Hex = deps.computeSha256Hex(pdfBytes);

    const result = await deps.uploadStatement(auth.scope, {
      statementPeriod: periodEntry,
      requestId: requestIdEntry,
      originalFilename: fileEntry.name,
      bytes: pdfBytes,
      sha256Hex,
    });

    if (!result.ok) {
      return jsonNoStore(
        {
          ok: false,
          code: result.code,
          ...(result.existingDocumentId
            ? { existingDocumentId: result.existingDocumentId }
            : {}),
          ...(result.existingStatementPeriod
            ? { existingStatementPeriod: result.existingStatementPeriod }
            : {}),
        },
        mapStatementErrorToHttpStatus(result.code),
      );
    }

    return jsonNoStore(
      {
        ok: true,
        document: result.value.document,
        created: result.value.created,
      },
      result.value.created ? 201 : 200,
    );
  };
}

export function createStatementFileHandler(deps: StatementHttpDependencies) {
  return async function handleFileDownload(
    request: Request,
    documentId: string,
  ): Promise<Response> {
    const url = new URL(request.url);
    const rawDisposition = url.searchParams.get('disposition');
    const disposition =
      rawDisposition === null ? 'inline' : parseStatementDisposition(rawDisposition);

    if (!disposition) {
      return jsonNoStore({ ok: false, code: 'INVALID_INPUT' }, 400);
    }

    const auth = await deps.authorize();
    if (!auth.ok) {
      return jsonNoStore(
        { ok: false, code: auth.code },
        mapStatementErrorToHttpStatus(auth.code),
      );
    }

    const result = await deps.openStatementFile(auth.scope, documentId);
    if (!result.ok) {
      return jsonNoStore(
        { ok: false, code: result.code },
        mapStatementErrorToHttpStatus(result.code),
      );
    }

    const { document, stream, byteSize } = result.value;
    const contentDisposition = buildSafeContentDisposition(
      disposition,
      document.originalFilename,
      document.statementPeriod,
    );

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': PDF_CSP_HEADER,
        'Referrer-Policy': 'no-referrer',
        'Content-Disposition': contentDisposition,
        'Content-Length': String(byteSize),
      },
    });
  };
}

const ALLOWED_RECONCILE_FIELDS = new Set(['batchLimit', 'listCursor']);
const MAX_RECONCILE_BODY_BYTES = 4096;

export function parseReconcileInput(
  raw: unknown,
):
  | { readonly ok: true; readonly value: { readonly batchLimit?: number; readonly listCursor?: string | null } }
  | { readonly ok: false; readonly code: 'INVALID_INPUT' } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: {} };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_RECONCILE_FIELDS.has(key)) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
  }

  let batchLimit: number | undefined;
  if (obj.batchLimit !== undefined) {
    if (
      typeof obj.batchLimit !== 'number' ||
      !Number.isInteger(obj.batchLimit) ||
      obj.batchLimit < 1 ||
      obj.batchLimit > STATEMENT_CLEANUP_MAX_BATCH_LIMIT
    ) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
    batchLimit = obj.batchLimit;
  }

  let listCursor: string | null | undefined;
  if (obj.listCursor !== undefined) {
    if (
      obj.listCursor !== null &&
      (typeof obj.listCursor !== 'string' ||
        obj.listCursor.length === 0 ||
        obj.listCursor.length > 1024)
    ) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
    listCursor = obj.listCursor;
  }

  return { ok: true, value: { batchLimit, listCursor } };
}

export function createStatementReconcileHandler(deps: {
  readonly authorize: () => Promise<AuthorizedStatementScope>;
  readonly reconcileStatements: (
    scope: StatementScope,
    options?: ReconcileCleanupOptions,
  ) => Promise<ReconcileCleanupReport>;
  readonly allowedOrigins?: () => readonly string[];
}) {
  return async function handleReconcile(request: Request): Promise<Response> {
    if (!verifyStatementUploadCsrf(request, deps.allowedOrigins?.())) {
      return jsonNoStore({ ok: false, code: 'FORBIDDEN' }, 403);
    }

    const auth = await deps.authorize();
    if (!auth.ok) {
      return jsonNoStore(
        { ok: false, code: auth.code },
        mapStatementErrorToHttpStatus(auth.code),
      );
    }

    let rawBody: unknown = undefined;
    if (request.body) {
      const bounded = await readBoundedRequestBody(request, MAX_RECONCILE_BODY_BYTES);
      if (!bounded.ok) {
        return jsonNoStore(
          { ok: false, code: bounded.code },
          mapStatementErrorToHttpStatus(bounded.code),
        );
      }
      if (bounded.bytes.byteLength > 0) {
        try {
          rawBody = JSON.parse(new TextDecoder().decode(bounded.bytes));
        } catch {
          return jsonNoStore({ ok: false, code: 'INVALID_INPUT' }, 400);
        }
      }
    }

    const parsed = parseReconcileInput(rawBody);
    if (!parsed.ok) {
      return jsonNoStore({ ok: false, code: 'INVALID_INPUT' }, 400);
    }

    try {
      const report = await deps.reconcileStatements(auth.scope, {
        batchLimit: parsed.value.batchLimit,
        listCursor: parsed.value.listCursor,
      });
      return jsonNoStore({ ok: true, report }, 200);
    } catch {
      return jsonNoStore({ ok: false, code: 'STORAGE_ERROR' }, 503);
    }
  };
}
