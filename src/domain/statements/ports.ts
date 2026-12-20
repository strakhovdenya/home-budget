import type {
  StatementCursor,
  StatementListPage,
  StatementRecord,
  StatementStorageProvider,
} from './contracts';

export type StatementBlobHeadResult =
  | {
      readonly found: true;
      readonly size: number;
      readonly contentType: string | null;
    }
  | { readonly found: false };

export type StatementBlobGetResult =
  | {
      readonly found: true;
      readonly stream: ReadableStream<Uint8Array>;
      readonly size: number | null;
    }
  | { readonly found: false };

export interface StatementBlobListItem {
  readonly pathname: string;
  readonly size: number;
  readonly uploadedAt: Date;
}

export interface StatementBlobListPage {
  readonly keys: readonly StatementBlobListItem[];
  readonly cursor: string | null;
  readonly hasMore: boolean;
}

export interface StatementBlobStore {
  readonly provider: StatementStorageProvider;

  putPrivate(
    key: string,
    bytes: Uint8Array,
    options: {
      readonly contentType: 'application/pdf';
      readonly signal?: AbortSignal;
    },
  ): Promise<{ readonly url: string; readonly pathname: string }>;

  getPrivate(
    key: string,
    options?: { readonly signal?: AbortSignal },
  ): Promise<StatementBlobGetResult>;

  headPrivate(
    key: string,
    options?: { readonly signal?: AbortSignal },
  ): Promise<StatementBlobHeadResult>;

  deletePrivate(
    key: string,
    options?: { readonly signal?: AbortSignal },
  ): Promise<{ readonly deleted: boolean }>;

  listPrivate(options: {
    readonly prefix: string;
    readonly limit: number;
    readonly cursor?: string | null;
    readonly signal?: AbortSignal;
  }): Promise<StatementBlobListPage>;
}

export interface ReserveUploadInput {
  readonly documentId: string;
  readonly ownerUserId: string;
  readonly accountId: string;
  readonly statementPeriod: string;
  readonly originalFilename: string;
  readonly byteSize: number;
  readonly sha256Hex: string;
  readonly storageProvider: StatementStorageProvider;
  readonly storageKey: string;
  readonly requestId: string;
  readonly uploadedBy: string;
  readonly now: Date;
}

export type ReserveUploadResult =
  | { readonly outcome: 'RESERVED_NEW'; readonly record: StatementRecord }
  | { readonly outcome: 'EXISTING_ACTIVE'; readonly record: StatementRecord }
  | { readonly outcome: 'EXISTING_PENDING'; readonly record: StatementRecord }
  | { readonly outcome: 'EXISTING_DELETED' }
  | { readonly outcome: 'EXISTING_FAILED' }
  | {
      readonly outcome: 'DUPLICATE_ACTIVE_SHA';
      readonly existingDocumentId: string;
      readonly existingStatementPeriod: string;
    }
  | { readonly outcome: 'IDEMPOTENCY_CONFLICT' };

export interface ActivateUploadInput {
  readonly ownerUserId: string;
  readonly accountId: string;
  readonly documentId: string;
  readonly actorUserId: string;
  readonly requestId: string;
  readonly now: Date;
}

export type ActivateUploadResult =
  | { readonly outcome: 'ACTIVATED'; readonly record: StatementRecord }
  | { readonly outcome: 'ALREADY_ACTIVE'; readonly record: StatementRecord }
  | {
      readonly outcome: 'ALREADY_TERMINAL';
      readonly status: 'FAILED_UPLOAD' | 'DELETED';
    }
  | {
      readonly outcome: 'DUPLICATE_ACTIVE_SHA';
      readonly existingDocumentId: string | null;
      readonly existingStatementPeriod: string | null;
    }
  | { readonly outcome: 'NOT_FOUND' };

export interface MarkDeletedInput {
  readonly ownerUserId: string;
  readonly accountId: string;
  readonly documentId: string;
  readonly actorUserId: string;
  readonly deleteRequestId: string;
  readonly now: Date;
}

export type MarkDeletedResult =
  | {
      readonly outcome: 'DELETED';
      readonly record: StatementRecord;
      readonly previousStorageKey: string | null;
    }
  | {
      readonly outcome: 'ALREADY_DELETED_SAME_REQUEST';
      readonly record: StatementRecord;
    }
  | { readonly outcome: 'NOT_FOUND' };

export interface StatementRepository {
  reserveUpload(input: ReserveUploadInput): Promise<ReserveUploadResult>;

  activateUpload(input: ActivateUploadInput): Promise<ActivateUploadResult>;

  markUploadFailed(input: {
    readonly ownerUserId: string;
    readonly accountId: string;
    readonly documentId: string;
  }): Promise<{ readonly updated: boolean; readonly record: StatementRecord | null }>;

  listActive(input: {
    readonly ownerUserId: string;
    readonly accountId: string;
    readonly limit: number;
    readonly cursor: StatementCursor | null;
  }): Promise<StatementListPage>;

  findById(input: {
    readonly ownerUserId: string;
    readonly accountId: string;
    readonly documentId: string;
  }): Promise<StatementRecord | null>;

  markDeleted(input: MarkDeletedInput): Promise<MarkDeletedResult>;

  markBlobDeleted(input: {
    readonly ownerUserId: string;
    readonly accountId: string;
    readonly documentId: string;
    readonly now: Date;
  }): Promise<{ readonly updated: boolean }>;

  expireStalePendingUploads(input: {
    readonly ownerUserId: string;
    readonly accountId: string;
    readonly olderThan: Date;
    readonly limit: number;
  }): Promise<number>;

  listPendingBlobCleanups(input: {
    readonly ownerUserId: string;
    readonly accountId: string;
    readonly limit: number;
  }): Promise<readonly StatementRecord[]>;
}
