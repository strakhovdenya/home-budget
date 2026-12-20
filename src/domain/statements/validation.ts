import {
  MAX_STATEMENT_PDF_BYTES,
  STATEMENT_LIST_DEFAULT_LIMIT,
  STATEMENT_LIST_MAX_LIMIT,
  type StatementCursor,
  type StatementDisposition,
} from './contracts';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERIOD_REGEX = /^([0-9]{4})-(0[1-9]|1[0-2])$/;
const SHA256_REGEX = /^[0-9a-f]{64}$/;
const PDF_HEADER_PREFIX_V1 = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e]; // %PDF-1.
const PDF_HEADER_PREFIX_V2 = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x32, 0x2e]; // %PDF-2.
const PDF_EOF_MARKER = [0x25, 0x25, 0x45, 0x4f, 0x46]; // %%EOF
const PDF_EOF_SEARCH_WINDOW = 1024;
const MAX_FILENAME_LENGTH = 180;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function isValidSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && SHA256_REGEX.test(value);
}

export function isValidStatementPeriodFormat(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const match = PERIOD_REGEX.exec(value);
  if (!match) {
    return false;
  }
  return match[1] !== '0000';
}

export function parseStatementPeriod(
  raw: unknown,
  currentBerlinMonth: string,
):
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly code: 'INVALID_INPUT' | 'FUTURE_PERIOD' } {
  if (!isValidStatementPeriodFormat(raw)) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  if (!isValidStatementPeriodFormat(currentBerlinMonth)) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  if (raw > currentBerlinMonth) {
    return { ok: false, code: 'FUTURE_PERIOD' };
  }
  return { ok: true, value: raw };
}

function startsWithBytes(bytes: Uint8Array, prefix: readonly number[]): boolean {
  if (bytes.byteLength < prefix.length) {
    return false;
  }
  for (let index = 0; index < prefix.length; index += 1) {
    if (bytes[index] !== prefix[index]) {
      return false;
    }
  }
  return true;
}

function containsBytesInTail(
  bytes: Uint8Array,
  marker: readonly number[],
  windowSize: number,
): boolean {
  if (bytes.byteLength < marker.length) {
    return false;
  }
  const start = Math.max(0, bytes.byteLength - windowSize);
  const lastStart = bytes.byteLength - marker.length;
  for (let pos = lastStart; pos >= start; pos -= 1) {
    let matched = true;
    for (let offset = 0; offset < marker.length; offset += 1) {
      if (bytes[pos + offset] !== marker[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return true;
    }
  }
  return false;
}

/**
 * Basic format filter for PDF files (%PDF-1.x / %PDF-2.x header at offset 0 and %%EOF marker in tail).
 * Does NOT constitute antivirus scanning or active-content sanitization.
 */
export function validatePdfBytes(
  bytes: Uint8Array,
):
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: 'INVALID_INPUT' | 'FILE_TOO_LARGE' | 'UNSUPPORTED_FILE_TYPE';
    } {
  if (bytes.byteLength === 0) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  if (bytes.byteLength > MAX_STATEMENT_PDF_BYTES) {
    return { ok: false, code: 'FILE_TOO_LARGE' };
  }
  const hasPdfHeader =
    startsWithBytes(bytes, PDF_HEADER_PREFIX_V1) ||
    startsWithBytes(bytes, PDF_HEADER_PREFIX_V2);
  if (!hasPdfHeader) {
    return { ok: false, code: 'UNSUPPORTED_FILE_TYPE' };
  }
  if (!containsBytesInTail(bytes, PDF_EOF_MARKER, PDF_EOF_SEARCH_WINDOW)) {
    return { ok: false, code: 'UNSUPPORTED_FILE_TYPE' };
  }
  return { ok: true };
}

export function sanitizeStatementFilename(
  raw: unknown,
  statementPeriod: string,
): string {
  const fallbackPeriod = isValidStatementPeriodFormat(statementPeriod)
    ? statementPeriod
    : 'archive';
  const fallback = `statement-${fallbackPeriod}.pdf`;

  if (typeof raw !== 'string') {
    return fallback;
  }

  // Strip directory components first, then control chars, quotes, and traversal markers.
  const withoutBackslashes = raw.replaceAll('\\', '/');
  const basename = withoutBackslashes.slice(withoutBackslashes.lastIndexOf('/') + 1);
  let cleaned = '';
  for (let index = 0; index < basename.length; index += 1) {
    const code = basename.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) {
      continue;
    }
    const ch = basename[index];
    if (ch === '"' || ch === "'" || ch === ';' || ch === '/' || ch === '\\') {
      cleaned += '_';
      continue;
    }
    cleaned += ch;
  }

  cleaned = cleaned
    .replaceAll('..', '_')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length === 0 || cleaned === '.pdf') {
    return fallback;
  }

  const lower = cleaned.toLowerCase();
  const stem = lower.endsWith('.pdf') ? cleaned.slice(0, -4).trim() : cleaned;
  if (stem.length === 0) {
    return fallback;
  }

  const maxStemLength = MAX_FILENAME_LENGTH - 4;
  const boundedStem =
    stem.length > maxStemLength ? stem.slice(0, maxStemLength).trim() : stem;
  if (boundedStem.length === 0) {
    return fallback;
  }

  return `${boundedStem}.pdf`;
}

export function buildSafeContentDisposition(
  disposition: StatementDisposition,
  filename: string,
  statementPeriod: string,
): string {
  const sanitized = sanitizeStatementFilename(filename, statementPeriod);
  const asciiFallback = sanitized
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\;]/g, '_');
  const safeAscii =
    asciiFallback.length > 4 && asciiFallback.toLowerCase().endsWith('.pdf')
      ? asciiFallback
      : `statement-${isValidStatementPeriodFormat(statementPeriod) ? statementPeriod : 'archive'}.pdf`;

  const encodedUtf8 = encodeURIComponent(sanitized).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  return `${disposition}; filename="${safeAscii}"; filename*=UTF-8''${encodedUtf8}`;
}

export function buildStatementStorageKey(
  accountId: string,
  documentId: string,
): string {
  if (!isValidUuid(accountId) || !isValidUuid(documentId)) {
    throw new Error('INVALID_STORAGE_KEY_INPUT');
  }
  return `statements/${accountId.toLowerCase()}/${documentId.toLowerCase()}.pdf`;
}

export function buildStatementAccountPrefix(accountId: string): string {
  if (!isValidUuid(accountId)) {
    throw new Error('INVALID_STORAGE_KEY_INPUT');
  }
  return `statements/${accountId.toLowerCase()}/`;
}

export function parseStatementStorageKey(
  key: string,
  expectedAccountId: string,
): { readonly documentId: string } | null {
  if (!isValidUuid(expectedAccountId)) {
    return null;
  }
  const prefix = `statements/${expectedAccountId.toLowerCase()}/`;
  if (!key.startsWith(prefix) || !key.endsWith('.pdf')) {
    return null;
  }
  const documentId = key.slice(prefix.length, -4);
  if (!isValidUuid(documentId) || documentId !== documentId.toLowerCase()) {
    return null;
  }
  return { documentId };
}

export function parseStatementDisposition(
  raw: unknown,
): StatementDisposition | null {
  if (raw === 'inline' || raw === 'attachment') {
    return raw;
  }
  return null;
}

export function parseStatementListLimit(raw: unknown): number | null {
  if (raw === undefined || raw === null) {
    return STATEMENT_LIST_DEFAULT_LIMIT;
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    return null;
  }
  if (raw < 1 || raw > STATEMENT_LIST_MAX_LIMIT) {
    return null;
  }
  return raw;
}

export function parseStatementCursor(
  raw: unknown,
):
  | { readonly ok: true; readonly value: StatementCursor | null }
  | { readonly ok: false; readonly code: 'INVALID_INPUT' } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  const candidate = raw as Record<string, unknown>;
  const { statementPeriod, uploadedAt, id } = candidate;
  if (!isValidStatementPeriodFormat(statementPeriod)) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  if (typeof uploadedAt !== 'string' || Number.isNaN(Date.parse(uploadedAt))) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  if (!isValidUuid(id)) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  return {
    ok: true,
    value: {
      statementPeriod,
      uploadedAt,
      id: id.toLowerCase(),
    },
  };
}
