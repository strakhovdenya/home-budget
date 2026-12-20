export const MAX_STATEMENT_PDF_BYTES = 4 * 1024 * 1024;
export const MAX_STATEMENT_MULTIPART_OVERHEAD_BYTES = 64 * 1024;
export const MAX_STATEMENT_REQUEST_BYTES =
  MAX_STATEMENT_PDF_BYTES + MAX_STATEMENT_MULTIPART_OVERHEAD_BYTES;

export const STATEMENT_LIST_DEFAULT_LIMIT = 24;
export const STATEMENT_LIST_MAX_LIMIT = 50;

export const STATEMENT_ATTEMPT_LEASE_SECONDS = 90;
export const STATEMENT_FINAL_CLEANUP_GRACE_HOURS = 24;
export const STATEMENT_CLEANUP_DEFAULT_BATCH_LIMIT = 50;
export const STATEMENT_CLEANUP_MAX_BATCH_LIMIT = 200;

export type StatementDocumentStatus =
  | 'PENDING_UPLOAD'
  | 'ACTIVE'
  | 'FAILED_UPLOAD'
  | 'DELETED';

export type StatementEventKind = 'UPLOADED' | 'DELETED';

export type StatementStorageProvider = 'vercel_blob' | 'local_fs';

export type StatementDisposition = 'inline' | 'attachment';

export type StatementErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_INPUT'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FILE_TYPE'
  | 'FUTURE_PERIOD'
  | 'DUPLICATE_STATEMENT'
  | 'IDEMPOTENCY_CONFLICT'
  | 'UPLOAD_IN_PROGRESS'
  | 'UPLOAD_ATTEMPT_FAILED'
  | 'REQUEST_ALREADY_DELETED'
  | 'COMMIT_OUTCOME_UNKNOWN'
  | 'STORAGE_ENV_MISMATCH'
  | 'DATABASE_ENV_MISMATCH'
  | 'STORAGE_UNAVAILABLE'
  | 'STORAGE_ERROR';

export interface StatementDocument {
  readonly id: string;
  readonly statementPeriod: string;
  readonly status: StatementDocumentStatus;
  readonly originalFilename: string;
  readonly mimeType: 'application/pdf';
  readonly byteSize: number;
  readonly sha256Hex: string;
  readonly createdAt: string;
  readonly uploadedAt: string | null;
}

export interface StatementRecord extends StatementDocument {
  readonly ownerUserId: string;
  readonly accountId: string;
  readonly storageProvider: StatementStorageProvider;
  readonly storageKey: string | null;
  readonly requestId: string;
  readonly deleteRequestId: string | null;
  readonly uploadedBy: string;
  readonly deletedAt: string | null;
  readonly deletedBy: string | null;
  readonly blobDeletedAt: string | null;
}

export interface StatementCursor {
  readonly statementPeriod: string;
  readonly uploadedAt: string;
  readonly id: string;
}

export interface StatementListPage {
  readonly items: readonly StatementDocument[];
  readonly nextCursor: StatementCursor | null;
}

export interface StatementUploadOutcome {
  readonly document: StatementDocument;
  readonly created: boolean;
}

export interface StatementDeleteOutcome {
  readonly documentId: string;
  readonly deletedAt: string;
  readonly blobDeleted: boolean;
}

export type StatementResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly code: StatementErrorCode;
      readonly existingDocumentId?: string;
      readonly existingStatementPeriod?: string;
    };

export interface ReconcileCleanupOptions {
  readonly batchLimit?: number;
  readonly listCursor?: string | null;
  readonly now?: Date;
}

export interface ReconcileCleanupReport {
  readonly expiredPendingCount: number;
  readonly deletedBlobsCleaned: number;
  readonly failedUploadsCleaned: number;
  readonly failedUploadsFinalized: number;
  readonly orphanBlobsDeleted: number;
  readonly skippedActiveOrPendingKeys: number;
  readonly skippedUnknownKeys: number;
  readonly nextListCursor: string | null;
  readonly hasMoreList: boolean;
  readonly cleanupErrors: number;
}

export function toPublicStatementDocument(record: StatementRecord): StatementDocument {
  return {
    id: record.id,
    statementPeriod: record.statementPeriod,
    status: record.status,
    originalFilename: record.originalFilename,
    mimeType: record.mimeType,
    byteSize: record.byteSize,
    sha256Hex: record.sha256Hex,
    createdAt: record.createdAt,
    uploadedAt: record.uploadedAt,
  };
}
