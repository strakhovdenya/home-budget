import { describe, expect, it } from 'vitest';
import {
  MAX_STATEMENT_PDF_BYTES,
} from '@/domain/statements/contracts';
import {
  buildSafeContentDisposition,
  buildStatementAccountPrefix,
  buildStatementStorageKey,
  parseStatementCursor,
  parseStatementDisposition,
  parseStatementListLimit,
  parseStatementPeriod,
  parseStatementStorageKey,
  sanitizeStatementFilename,
  validatePdfBytes,
} from '@/domain/statements/validation';

function makeSyntheticPdf(body = 'synthetic statement'): Uint8Array {
  return new TextEncoder().encode(`%PDF-1.4\n% ${body}\n%%EOF\n`);
}

describe('HB-025 domain/statements validation (S01, S03, S09)', () => {
  it('accepts current and arbitrary past YYYY-MM periods and rejects future or malformed periods', () => {
    expect(parseStatementPeriod('2026-12', '2026-12')).toEqual({ ok: true, value: '2026-12' });
    expect(parseStatementPeriod('2026-10', '2026-12')).toEqual({ ok: true, value: '2026-10' });
    expect(parseStatementPeriod('2024-03', '2026-12')).toEqual({ ok: true, value: '2024-03' });
    expect(parseStatementPeriod('2027-01', '2026-12')).toEqual({ ok: false, code: 'FUTURE_PERIOD' });
    expect(parseStatementPeriod('2026-13', '2026-12')).toEqual({ ok: false, code: 'INVALID_INPUT' });
    expect(parseStatementPeriod('0000-01', '2026-12')).toEqual({ ok: false, code: 'INVALID_INPUT' });
    expect(parseStatementPeriod('2026-1', '2026-12')).toEqual({ ok: false, code: 'INVALID_INPUT' });
    expect(parseStatementPeriod(null, '2026-12')).toEqual({ ok: false, code: 'INVALID_INPUT' });
  });

  it('validates PDF magic bytes, %%EOF tail, empty and > 4 MiB bounds (S03)', () => {
    expect(validatePdfBytes(makeSyntheticPdf())).toEqual({ ok: true });
    expect(validatePdfBytes(new TextEncoder().encode('%PDF-2.0\ncontent\n%%EOF'))).toEqual({
      ok: true,
    });

    // Empty file
    expect(validatePdfBytes(new Uint8Array(0))).toEqual({ ok: false, code: 'INVALID_INPUT' });

    // Oversize (> 4 MiB)
    const oversized = new Uint8Array(MAX_STATEMENT_PDF_BYTES + 1);
    oversized.set(new TextEncoder().encode('%PDF-1.4\n'), 0);
    oversized.set(new TextEncoder().encode('%%EOF'), oversized.length - 5);
    expect(validatePdfBytes(oversized)).toEqual({ ok: false, code: 'FILE_TOO_LARGE' });

    // HTML / script disguised as PDF
    expect(
      validatePdfBytes(new TextEncoder().encode('<html><script>alert(1)</script></html>')),
    ).toEqual({ ok: false, code: 'UNSUPPORTED_FILE_TYPE' });

    // Truncated PDF without %%EOF
    expect(validatePdfBytes(new TextEncoder().encode('%PDF-1.4\ntruncated body'))).toEqual({
      ok: false,
      code: 'UNSUPPORTED_FILE_TYPE',
    });
  });

  it('sanitizes dangerous filenames and prevents path traversal and header injection (S09)', () => {
    const dangerous = '../../secret\r\nX-Injected: 1.pdf';
    const sanitized = sanitizeStatementFilename(dangerous, '2026-10');
    expect(sanitized).not.toContain('..');
    expect(sanitized).not.toContain('/');
    expect(sanitized).not.toContain('\\');
    expect(sanitized).not.toContain('\r');
    expect(sanitized).not.toContain('\n');
    expect(sanitized.endsWith('.pdf')).toBe(true);

    const header = buildSafeContentDisposition('inline', dangerous, '2026-10');
    expect(header).toMatch(/^inline; filename="[^"\r\n]+"; filename\*=UTF-8''[^\r\n]+$/);
    expect(header).not.toContain('\r');
    expect(header).not.toContain('\n');
    expect(header).not.toContain('..');

    // Empty or invalid filename falls back safely
    expect(sanitizeStatementFilename('', '2026-10')).toBe('statement-2026-10.pdf');
    expect(sanitizeStatementFilename('   .pdf', '2026-10')).toBe('statement-2026-10.pdf');
  });

  it('builds and strictly parses deterministic storage keys without accepting foreign keys', () => {
    const accountId = '11111111-1111-4111-8111-111111111111';
    const otherAccountId = '22222222-2222-4222-8222-222222222222';
    const docId = '33333333-3333-4333-8333-333333333333';

    const key = buildStatementStorageKey(accountId, docId);
    expect(key).toBe(`statements/${accountId}/${docId}.pdf`);
    expect(buildStatementAccountPrefix(accountId)).toBe(`statements/${accountId}/`);

    expect(parseStatementStorageKey(key, accountId)).toEqual({ documentId: docId });
    expect(parseStatementStorageKey(key, otherAccountId)).toBeNull();
    expect(parseStatementStorageKey(`statements/${accountId}/untracked.pdf`, accountId)).toBeNull();
    expect(parseStatementStorageKey(`other/${accountId}/${docId}.pdf`, accountId)).toBeNull();
  });

  it('validates disposition, list limit, and keyset cursor', () => {
    expect(parseStatementDisposition('inline')).toBe('inline');
    expect(parseStatementDisposition('attachment')).toBe('attachment');
    expect(parseStatementDisposition('bad')).toBeNull();

    expect(parseStatementListLimit(undefined)).toBe(24);
    expect(parseStatementListLimit(10)).toBe(10);
    expect(parseStatementListLimit(0)).toBeNull();
    expect(parseStatementListLimit(51)).toBeNull();

    const validCursor = {
      statementPeriod: '2026-10',
      uploadedAt: '2026-12-20T10:00:00.000Z',
      id: '33333333-3333-4333-8333-333333333333',
    };
    expect(parseStatementCursor(validCursor)).toEqual({ ok: true, value: validCursor });
    expect(parseStatementCursor({ ...validCursor, statementPeriod: '2026-99' })).toEqual({
      ok: false,
      code: 'INVALID_INPUT',
    });
    expect(parseStatementCursor({ ...validCursor, id: 'not-a-uuid' })).toEqual({
      ok: false,
      code: 'INVALID_INPUT',
    });
  });
});
