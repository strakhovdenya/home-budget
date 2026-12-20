export type StatementDiagnosticPhase =
  | 'RESERVE_UPLOAD'
  | 'ACTIVATE_UPLOAD'
  | 'MARK_DELETED'
  | 'BLOB_PUT';

export type StatementDiagnosticErrorName =
  | 'Error'
  | 'TypeError'
  | 'RangeError'
  | 'TimeoutError'
  | 'AbortError'
  | 'DatabaseError'
  | 'DrizzleQueryError'
  | 'DrizzleError'
  | 'BlobError'
  | 'BlobAccessError'
  | 'BlobNotFoundError'
  | 'BlobUnknownError'
  | 'UNKNOWN';

export interface StatementDiagnosticEvent {
  readonly category: 'STATEMENT_OPERATION_FAILED';
  readonly phase: StatementDiagnosticPhase;
  readonly errorName: StatementDiagnosticErrorName;
  readonly pgCode: string | null;
  readonly constraint: string | null;
  readonly causeErrorName: StatementDiagnosticErrorName | null;
  readonly correlationId: string;
  readonly timestamp: string;
}

const ALLOWED_ERROR_NAMES = new Set<StatementDiagnosticErrorName>([
  'Error',
  'TypeError',
  'RangeError',
  'TimeoutError',
  'AbortError',
  'DatabaseError',
  'DrizzleQueryError',
  'DrizzleError',
  'BlobError',
  'BlobAccessError',
  'BlobNotFoundError',
  'BlobUnknownError',
]);

const ALLOWED_CONSTRAINTS = new Set<string>([
  'statement_documents_pkey',
  'statement_docs_scope_id_uq',
  'statement_docs_scope_req_uq',
  'statement_docs_account_fk',
  'statement_documents_uploaded_by_users_id_fk',
  'statement_documents_deleted_by_users_id_fk',
  'statement_documents_active_sha256_uq',
  'statement_documents_storage_key_uq',
  'statement_documents_delete_request_uq',
  'statement_period_format',
  'statement_status_valid',
  'statement_mime_pdf',
  'statement_byte_size_bounds',
  'statement_sha256_hex_format',
  'statement_storage_provider_valid',
  'statement_status_columns_consistent',
  'statement_document_events_pkey',
  'statement_events_doc_kind_uq',
  'statement_events_req_kind_uq',
  'statement_events_doc_fk',
  'statement_document_events_actor_user_id_users_id_fk',
  'statement_event_kind_valid',
]);

const SQLSTATE_CODE_PATTERN = /^[0-9A-Z]{5}$/;

function allowlistedErrorName(value: unknown): StatementDiagnosticErrorName {
  if (typeof value === 'string' && ALLOWED_ERROR_NAMES.has(value as StatementDiagnosticErrorName)) {
    return value as StatementDiagnosticErrorName;
  }
  return 'UNKNOWN';
}

function allowlistedPgCode(value: unknown): string | null {
  if (typeof value === 'string' && SQLSTATE_CODE_PATTERN.test(value)) {
    return value;
  }
  return null;
}

function allowlistedConstraint(value: unknown): string | null {
  if (typeof value === 'string' && ALLOWED_CONSTRAINTS.has(value)) {
    return value;
  }
  return null;
}

/**
 * Closed technical projection for statement upload/delete/commit failures.
 * Never reads or emits error.message, stack, detail, URLs, credentials,
 * filenames, PDF contents, or user/account/document identifiers.
 */
export function buildStatementDiagnosticEvent(
  phase: StatementDiagnosticPhase,
  error: unknown,
  meta: {
    readonly correlationId: string;
    readonly timestamp: string;
  },
): StatementDiagnosticEvent {
  let errorName: StatementDiagnosticErrorName = 'UNKNOWN';
  let causeErrorName: StatementDiagnosticErrorName | null = null;
  let pgCode: string | null = null;
  let constraint: string | null = null;

  if (typeof error === 'object' && error !== null) {
    const direct = error as {
      name?: unknown;
      code?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    errorName = allowlistedErrorName(direct.name);
    pgCode = allowlistedPgCode(direct.code);
    constraint = allowlistedConstraint(direct.constraint);

    if (typeof direct.cause === 'object' && direct.cause !== null) {
      const cause = direct.cause as {
        name?: unknown;
        code?: unknown;
        constraint?: unknown;
      };
      causeErrorName = allowlistedErrorName(cause.name);
      if (pgCode === null) {
        pgCode = allowlistedPgCode(cause.code);
      }
      if (constraint === null) {
        constraint = allowlistedConstraint(cause.constraint);
      }
    }
  }

  return {
    category: 'STATEMENT_OPERATION_FAILED',
    phase,
    errorName,
    pgCode,
    constraint,
    causeErrorName,
    correlationId: meta.correlationId,
    timestamp: meta.timestamp,
  };
}
