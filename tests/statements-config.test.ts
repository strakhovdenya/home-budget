import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { requireLocalDatabaseTargets } from '@/infrastructure/db/local-target';
import {
  normalizeNeonEndpointHost,
  validateCloudDatabaseTargets,
  validateLocalRuntimeDatabaseTarget,
} from '@/infrastructure/db/target-guard';
import {
  assertPrivateBlobUrl,
  resolveStatementStorageConfig,
  StatementStorageConfigError,
} from '@/infrastructure/statements/config';
import { createStatementScopeAuthorizer } from '@/app/statements-boundary';
import {
  createVercelBlobStatementStore,
  type VercelBlobSdk,
} from '@/infrastructure/statements/vercel-blob-store';

// Strictly synthetic URLs and credentials only (never real production/preview values).
const PREVIEW_POOLED_URL =
  'postgresql://syn_user:syn_pass@ep-preview-synthetic-1234-pooler.eu-central-1.aws.neon.tech/hb_preview_syn?sslmode=require';
const PREVIEW_UNPOOLED_URL =
  'postgresql://syn_user:syn_pass@ep-preview-synthetic-1234.eu-central-1.aws.neon.tech/hb_preview_syn?sslmode=require';
const PROD_POOLED_URL =
  'postgresql://syn_user:syn_pass@ep-prod-synthetic-9999-pooler.eu-central-1.aws.neon.tech/hb_prod_syn?sslmode=require';
const PROD_UNPOOLED_URL =
  'postgresql://syn_user:syn_pass@ep-prod-synthetic-9999.eu-central-1.aws.neon.tech/hb_prod_syn?sslmode=require';

function makePreviewEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    NODE_ENV: 'production',
    VERCEL_ENV: 'preview',
    HB_STATEMENT_STORAGE_DRIVER: 'vercel_blob',
    HB_STATEMENT_STORAGE_TARGET: 'preview',
    HB_STATEMENT_BLOB_STORE_ID: 'store_prevSyn1234',
    HB_FORBIDDEN_PROD_BLOB_STORE_ID: 'store_prodSyn9999',
    BLOB_STORE_ID: 'store_prevSyn1234',
    DATABASE_URL: PREVIEW_POOLED_URL,
    DATABASE_URL_UNPOOLED: PREVIEW_UNPOOLED_URL,
    HB_EXPECTED_DB_HOST: 'ep-preview-synthetic-1234-pooler.eu-central-1.aws.neon.tech',
    HB_EXPECTED_DB_UNPOOLED_HOST: 'ep-preview-synthetic-1234.eu-central-1.aws.neon.tech',
    HB_EXPECTED_DB_NAME: 'hb_preview_syn',
    HB_FORBIDDEN_PROD_DB_HOST: 'ep-prod-synthetic-9999-pooler.eu-central-1.aws.neon.tech',
    HB_FORBIDDEN_PROD_DB_UNPOOLED_HOST: 'ep-prod-synthetic-9999.eu-central-1.aws.neon.tech',
    ...overrides,
  };
}

describe('HB-025 fail-closed environment isolation — Neon pooled/direct & Blob identity (S15, S19 preflight)', () => {
  it('normalizes Neon pooled and direct endpoint hostnames consistently (Clarification C)', () => {
    expect(
      normalizeNeonEndpointHost('ep-preview-synthetic-1234-pooler.eu-central-1.aws.neon.tech'),
    ).toBe('ep-preview-synthetic-1234.eu-central-1.aws.neon.tech');
    expect(
      normalizeNeonEndpointHost('ep-preview-synthetic-1234.eu-central-1.aws.neon.tech'),
    ).toBe('ep-preview-synthetic-1234.eu-central-1.aws.neon.tech');
  });

  it('accepts legitimate Neon pooled + direct pair on preview and rejects mixed/wrong/missing targets (Clarification C)', () => {
    const verified = validateCloudDatabaseTargets(makePreviewEnv(), 'preview');
    expect(verified.target).toBe('preview');
    expect(verified.databaseName).toBe('hb_preview_syn');
    expect(verified.pooledHost).toContain('-pooler.');
    expect(verified.unpooledHost).not.toContain('-pooler.');

    // Mixed preview pooled + prod direct -> rejected before connecting
    expect(() =>
      validateCloudDatabaseTargets(
        makePreviewEnv({ DATABASE_URL_UNPOOLED: PROD_UNPOOLED_URL }),
        'preview',
      ),
    ).toThrow('DATABASE_ENV_MISMATCH');

    // Mixed prod pooled + preview direct -> rejected before connecting
    expect(() =>
      validateCloudDatabaseTargets(
        makePreviewEnv({ DATABASE_URL: PROD_POOLED_URL }),
        'preview',
      ),
    ).toThrow('DATABASE_ENV_MISMATCH');

    // Both pointing to prod with preview labels -> rejected
    expect(() =>
      validateCloudDatabaseTargets(
        makePreviewEnv({
          DATABASE_URL: PROD_POOLED_URL,
          DATABASE_URL_UNPOOLED: PROD_UNPOOLED_URL,
          HB_EXPECTED_DB_HOST: 'ep-prod-synthetic-9999-pooler.eu-central-1.aws.neon.tech',
          HB_EXPECTED_DB_UNPOOLED_HOST: 'ep-prod-synthetic-9999.eu-central-1.aws.neon.tech',
          HB_EXPECTED_DB_NAME: 'hb_prod_syn',
        }),
        'preview',
      ),
    ).toThrow('DATABASE_ENV_MISMATCH');

    // Wrong database name in unpooled URL -> rejected
    expect(() =>
      validateCloudDatabaseTargets(
        makePreviewEnv({
          DATABASE_URL_UNPOOLED:
            'postgresql://syn_user:syn_pass@ep-preview-synthetic-1234.eu-central-1.aws.neon.tech/wrong_db?sslmode=require',
        }),
        'preview',
      ),
    ).toThrow('DATABASE_ENV_MISMATCH');

    // Missing forbidden prod DB host on preview -> rejected
    expect(() =>
      validateCloudDatabaseTargets(
        makePreviewEnv({ HB_FORBIDDEN_PROD_DB_HOST: undefined }),
        'preview',
      ),
    ).toThrow('DATABASE_ENV_MISMATCH');
  });

  it('preserves existing local-only DB guard requireLocalDatabaseTargets', () => {
    expect(() =>
      requireLocalDatabaseTargets({
        DATABASE_URL: PREVIEW_POOLED_URL,
        DATABASE_URL_UNPOOLED: PREVIEW_UNPOOLED_URL,
        TEST_DATABASE_URL: PREVIEW_UNPOOLED_URL,
      }),
    ).toThrow('DATABASE_URL_EXPLICIT_LOCAL_DATABASE_REQUIRED');
  });

  it('validates effective Blob Store identity for OIDC and static token, rejecting conflicts and mismatches with 0 provider calls (Clarification B)', () => {
    // 1. Valid OIDC preview config
    const oidcConfig = resolveStatementStorageConfig(makePreviewEnv());
    expect(oidcConfig.driver).toBe('vercel_blob');
    if (oidcConfig.driver === 'vercel_blob') {
      expect(oidcConfig.authMode).toBe('oidc');
      expect(oidcConfig.storeId).toBe('store_prevSyn1234');
    }

    // 2. Valid static token preview config (without BLOB_STORE_ID)
    const tokenConfig = resolveStatementStorageConfig(
      makePreviewEnv({
        BLOB_STORE_ID: undefined,
        BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_prevSyn1234_syntheticSecretValueOnly',
      }),
    );
    expect(tokenConfig.driver).toBe('vercel_blob');
    if (tokenConfig.driver === 'vercel_blob') {
      expect(tokenConfig.authMode).toBe('token');
    }

    // 3. Conflict: BOTH OIDC BLOB_STORE_ID and static BLOB_READ_WRITE_TOKEN set -> fail-closed
    expect(() =>
      resolveStatementStorageConfig(
        makePreviewEnv({
          BLOB_STORE_ID: 'store_prevSyn1234',
          BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_prevSyn1234_syntheticSecretValueOnly',
        }),
      ),
    ).toThrow(StatementStorageConfigError);

    // 4. Correct preview labels, but actual storeId is production store -> fail-closed
    expect(() =>
      resolveStatementStorageConfig(
        makePreviewEnv({
          BLOB_STORE_ID: undefined,
          BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_prodSyn9999_syntheticSecretValueOnly',
        }),
      ),
    ).toThrow('STORAGE_ENV_MISMATCH');

    // 5. Correct preview labels, OIDC BLOB_STORE_ID points to production store -> fail-closed
    expect(() =>
      resolveStatementStorageConfig(
        makePreviewEnv({
          BLOB_STORE_ID: 'store_prodSyn9999',
        }),
      ),
    ).toThrow('STORAGE_ENV_MISMATCH');

    // 6. Incomplete credentials (neither OIDC nor static token) -> fail-closed
    expect(() =>
      resolveStatementStorageConfig(
        makePreviewEnv({
          BLOB_STORE_ID: undefined,
          BLOB_READ_WRITE_TOKEN: undefined,
        }),
      ),
    ).toThrow('STORAGE_UNAVAILABLE');

    // 7. Malformed static token without documented storeId prefix -> fail-closed
    expect(() =>
      resolveStatementStorageConfig(
        makePreviewEnv({
          BLOB_STORE_ID: undefined,
          BLOB_READ_WRITE_TOKEN: 'opaque_unstructured_token',
        }),
      ),
    ).toThrow('STORAGE_ENV_MISMATCH');

    // 8. Mismatched environment labels (S15 cases 1-4)
    expect(() =>
      resolveStatementStorageConfig({
        VERCEL_ENV: 'production',
        HB_STATEMENT_STORAGE_DRIVER: 'local_fs',
        HB_STATEMENT_STORAGE_TARGET: 'production',
      }),
    ).toThrow('STORAGE_ENV_MISMATCH');

    expect(() =>
      resolveStatementStorageConfig({
        VERCEL_ENV: 'preview',
        HB_STATEMENT_STORAGE_DRIVER: 'vercel_blob',
        HB_STATEMENT_STORAGE_TARGET: 'production',
      }),
    ).toThrow('STORAGE_ENV_MISMATCH');

    expect(() =>
      resolveStatementStorageConfig({
        NODE_ENV: 'test',
        HB_STATEMENT_STORAGE_DRIVER: 'vercel_blob',
        HB_STATEMENT_STORAGE_TARGET: 'preview',
      }),
    ).toThrow('STORAGE_ENV_MISMATCH');

    // Local dir inside public/ or repo root -> rejected
    expect(() =>
      resolveStatementStorageConfig(
        {
          NODE_ENV: 'test',
          HB_STATEMENT_STORAGE_DRIVER: 'local_fs',
          HB_STATEMENT_STORAGE_TARGET: 'isolated-local',
          HB_LOCAL_STATEMENT_DIR: resolve(process.cwd(), 'public', 'statements'),
        },
        { repoRoot: process.cwd() },
      ),
    ).toThrow('STORAGE_ENV_MISMATCH');

    // Valid isolated local dir outside repo root + explicit local loopback DB passes
    const localConfig = resolveStatementStorageConfig(
      {
        NODE_ENV: 'test',
        HB_STATEMENT_STORAGE_DRIVER: 'local_fs',
        HB_STATEMENT_STORAGE_TARGET: 'isolated-local',
        HB_LOCAL_STATEMENT_DIR: join(tmpdir(), 'hb-025-isolated-test-dir'),
        DATABASE_URL: 'postgresql://hb_test:hb_syn_pass@127.0.0.1:5432/hb_local_syn',
      },
      { repoRoot: process.cwd() },
    );
    expect(localConfig.driver).toBe('local_fs');

    // Fix #2: LocalFsStatementStore MUST NOT work with production or preview Neon DATABASE_URL
    expect(() =>
      resolveStatementStorageConfig(
        {
          NODE_ENV: 'development',
          HB_STATEMENT_STORAGE_DRIVER: 'local_fs',
          HB_STATEMENT_STORAGE_TARGET: 'isolated-local',
          HB_LOCAL_STATEMENT_DIR: join(tmpdir(), 'hb-025-isolated-test-dir'),
          DATABASE_URL: PROD_POOLED_URL,
        },
        { repoRoot: process.cwd() },
      ),
    ).toThrow('DATABASE_ENV_MISMATCH');

    // LocalFsStatementStore with local DATABASE_URL but remote Neon DATABASE_URL_UNPOOLED -> rejected
    expect(() =>
      validateLocalRuntimeDatabaseTarget({
        DATABASE_URL: 'postgresql://hb_test:hb_syn_pass@127.0.0.1:5432/hb_local_syn',
        DATABASE_URL_UNPOOLED: PROD_UNPOOLED_URL,
      }),
    ).toThrow('DATABASE_ENV_MISMATCH');

    // LocalFsStatementStore with missing DATABASE_URL -> rejected fail-closed
    expect(() =>
      resolveStatementStorageConfig(
        {
          NODE_ENV: 'test',
          HB_STATEMENT_STORAGE_DRIVER: 'local_fs',
          HB_STATEMENT_STORAGE_TARGET: 'isolated-local',
          HB_LOCAL_STATEMENT_DIR: join(tmpdir(), 'hb-025-isolated-test-dir'),
        },
        { repoRoot: process.cwd() },
      ),
    ).toThrow('DATABASE_ENV_MISMATCH');
  });

  it('Fix #2: fails closed BEFORE Server Actions / route authorization touches the database when DB target is invalid', async () => {
    const resolveAccount = vi.fn();
    const requireOwned = vi.fn();

    const authorize = createStatementScopeAuthorizer({
      env: () => ({
        NODE_ENV: 'development',
        HB_STATEMENT_STORAGE_DRIVER: 'local_fs',
        HB_STATEMENT_STORAGE_TARGET: 'isolated-local',
        HB_LOCAL_STATEMENT_DIR: join(tmpdir(), 'hb-025-isolated-test-dir'),
        DATABASE_URL: PROD_POOLED_URL,
      }),
      resolveAccount,
      requireOwned,
    });

    const result = await authorize();
    expect(result).toEqual({ ok: false, code: 'DATABASE_ENV_MISMATCH' });
    expect(resolveAccount).not.toHaveBeenCalled();
    expect(requireOwned).not.toHaveBeenCalled();
  });

  it('explicitly binds verified auth options to every @vercel/blob SDK call and enforces private URL host', async () => {
    const mockSdk: VercelBlobSdk = {
      put: vi.fn().mockResolvedValue({
        url: 'https://prevsyn1234.private.blob.vercel-storage.com/statements/acc/doc.pdf',
        pathname: 'statements/acc/doc.pdf',
      }),
      get: vi.fn().mockResolvedValue({
        statusCode: 200,
        stream: new ReadableStream(),
        blob: {
          url: 'https://prevsyn1234.private.blob.vercel-storage.com/statements/acc/doc.pdf',
          size: 16,
        },
      }),
      head: vi.fn().mockResolvedValue({
        url: 'https://prevsyn1234.private.blob.vercel-storage.com/statements/acc/doc.pdf',
        size: 16,
        contentType: 'application/pdf',
      }),
      del: vi.fn().mockResolvedValue(undefined),
      list: vi.fn().mockResolvedValue({ blobs: [], hasMore: false }),
    };

    const oidcConfig = resolveStatementStorageConfig(makePreviewEnv());
    if (oidcConfig.driver !== 'vercel_blob') {
      throw new Error('Expected vercel_blob config');
    }

    const store = createVercelBlobStatementStore(oidcConfig, mockSdk);
    await store.putPrivate('statements/acc/doc.pdf', new Uint8Array([1, 2, 3]), {
      contentType: 'application/pdf',
    });

    expect(mockSdk.put).toHaveBeenCalledWith(
      'statements/acc/doc.pdf',
      expect.any(Buffer),
      expect.objectContaining({
        storeId: 'store_prevSyn1234',
        access: 'private',
        allowOverwrite: false,
        addRandomSuffix: false,
        contentType: 'application/pdf',
      }),
    );

    // Public blob URL is rejected fail-closed
    expect(() =>
      assertPrivateBlobUrl(
        'https://prevsyn1234.public.blob.vercel-storage.com/statements/acc/doc.pdf',
      ),
    ).toThrow('STORAGE_ENV_MISMATCH');
  });
});
