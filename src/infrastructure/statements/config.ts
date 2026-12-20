import { isAbsolute, relative, resolve } from 'node:path';
import {
  validateCloudDatabaseTargets,
  validateLocalRuntimeDatabaseTarget,
  type VerifiedCloudDatabaseTarget,
  type VerifiedLocalRuntimeDatabaseTarget,
} from '@/infrastructure/db/target-guard';

export type StatementStorageConfigErrorCode =
  | 'STORAGE_ENV_MISMATCH'
  | 'DATABASE_ENV_MISMATCH'
  | 'STORAGE_UNAVAILABLE';

export class StatementStorageConfigError extends Error {
  readonly code: StatementStorageConfigErrorCode;

  constructor(code: StatementStorageConfigErrorCode) {
    super(code);
    this.name = 'StatementStorageConfigError';
    this.code = code;
  }
}

export type VerifiedVercelBlobConfig =
  | {
      readonly driver: 'vercel_blob';
      readonly target: 'production' | 'preview';
      readonly authMode: 'oidc';
      readonly storeId: string;
      readonly database: VerifiedCloudDatabaseTarget;
    }
  | {
      readonly driver: 'vercel_blob';
      readonly target: 'production' | 'preview';
      readonly authMode: 'token';
      readonly storeId: string;
      readonly token: string;
      readonly database: VerifiedCloudDatabaseTarget;
    };

export interface VerifiedLocalFsConfig {
  readonly driver: 'local_fs';
  readonly target: 'isolated-local';
  readonly rootDir: string;
  readonly database: VerifiedLocalRuntimeDatabaseTarget;
}

export type VerifiedStatementStorageConfig =
  | VerifiedVercelBlobConfig
  | VerifiedLocalFsConfig;

const BLOB_TOKEN_PATTERN = /^vercel_blob_rw_([A-Za-z0-9]{4,64})_[^\s]+$/;
const BLOB_STORE_ID_PATTERN = /^(?:store_)?([A-Za-z0-9]{4,64})$/;

/**
 * Normalizes a Vercel Blob store identifier (`store_<id>` or `<id>`) to its canonical
 * lowercase store suffix for strict equality comparisons. Returns null if malformed.
 */
export function normalizeBlobStoreId(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  const match = BLOB_STORE_ID_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }
  return match[1].toLowerCase();
}

/**
 * Extracts the store identifier from a structured Vercel Blob read-write token.
 * Fails closed (returns null) if the token does not match the documented prefix structure.
 */
export function extractStoreIdFromBlobToken(token: string | undefined): string | null {
  if (!token) {
    return null;
  }
  const match = BLOB_TOKEN_PATTERN.exec(token.trim());
  if (!match) {
    return null;
  }
  return match[1].toLowerCase();
}

function isPathInsideDirectory(candidatePath: string, parentDir: string): boolean {
  const rel = relative(resolve(parentDir), resolve(candidatePath));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Fail-closed validation of statement storage configuration, effective Blob Store identity
 * (OIDC BLOB_STORE_ID vs static BLOB_READ_WRITE_TOKEN), and Neon pooled/direct DB targets.
 * Never logs or includes secrets, tokens, or URLs in error messages.
 */
export function resolveStatementStorageConfig(
  env: Readonly<Record<string, string | undefined>>,
  options?: { readonly repoRoot?: string },
): VerifiedStatementStorageConfig {
  const driver = env.HB_STATEMENT_STORAGE_DRIVER?.trim();
  const target = env.HB_STATEMENT_STORAGE_TARGET?.trim();
  const vercelEnv = env.VERCEL_ENV?.trim();
  const nodeEnv = env.NODE_ENV?.trim();

  if (!driver || !target) {
    throw new StatementStorageConfigError('STORAGE_UNAVAILABLE');
  }

  if (driver !== 'vercel_blob' && driver !== 'local_fs') {
    throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
  }

  if (target !== 'production' && target !== 'preview' && target !== 'isolated-local') {
    throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
  }

  // Enforce strict environment-to-driver/target mapping.
  if (vercelEnv === 'production') {
    if (driver !== 'vercel_blob' || target !== 'production') {
      throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
    }
  } else if (vercelEnv === 'preview') {
    if (driver !== 'vercel_blob' || target !== 'preview') {
      throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
    }
  } else {
    // Non-Vercel local dev / tests / CI must strictly use isolated-local.
    if (driver !== 'local_fs' || target !== 'isolated-local') {
      throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
    }
  }

  if (nodeEnv === 'test' && driver === 'vercel_blob') {
    throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
  }

  if (driver === 'local_fs') {
    if (target !== 'isolated-local') {
      throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
    }
    const localDir = env.HB_LOCAL_STATEMENT_DIR?.trim();
    if (!localDir || !isAbsolute(localDir)) {
      throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
    }
    const resolvedDir = resolve(/* turbopackIgnore: true */ localDir);
    const repoRoot = resolve(/* turbopackIgnore: true */ options?.repoRoot ?? process.cwd());
    const publicDir = resolve(/* turbopackIgnore: true */ repoRoot, 'public');

    if (
      isPathInsideDirectory(resolvedDir, publicDir) ||
      isPathInsideDirectory(resolvedDir, repoRoot)
    ) {
      throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
    }

    let verifiedLocalDb: VerifiedLocalRuntimeDatabaseTarget;
    try {
      verifiedLocalDb = validateLocalRuntimeDatabaseTarget(env);
    } catch {
      throw new StatementStorageConfigError('DATABASE_ENV_MISMATCH');
    }

    return {
      driver: 'local_fs',
      target: 'isolated-local',
      rootDir: resolvedDir,
      database: verifiedLocalDb,
    };
  }

  // Cloud mode (production or preview): verify both Neon DB target and effective Blob Store identity.
  const cloudTarget: 'production' | 'preview' =
    target === 'production' ? 'production' : 'preview';

  let verifiedDb: VerifiedCloudDatabaseTarget;
  try {
    verifiedDb = validateCloudDatabaseTargets(env, cloudTarget);
  } catch {
    throw new StatementStorageConfigError('DATABASE_ENV_MISMATCH');
  }

  const expectedStoreId = normalizeBlobStoreId(env.HB_STATEMENT_BLOB_STORE_ID);
  if (!expectedStoreId) {
    throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
  }

  const rawOidcStoreId = env.BLOB_STORE_ID?.trim() ?? '';
  const rawStaticToken = env.BLOB_READ_WRITE_TOKEN?.trim() ?? '';

  // Reject conflicting auth mechanisms (both OIDC store ID and static token supplied simultaneously).
  if (rawOidcStoreId.length > 0 && rawStaticToken.length > 0) {
    throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
  }

  // Reject incomplete configuration (neither OIDC store ID nor static token supplied).
  if (rawOidcStoreId.length === 0 && rawStaticToken.length === 0) {
    throw new StatementStorageConfigError('STORAGE_UNAVAILABLE');
  }

  const authMode: 'oidc' | 'token' = rawOidcStoreId.length > 0 ? 'oidc' : 'token';
  const actualNormalizedStoreId =
    authMode === 'oidc'
      ? normalizeBlobStoreId(rawOidcStoreId)
      : extractStoreIdFromBlobToken(rawStaticToken);

  if (!actualNormalizedStoreId || actualNormalizedStoreId !== expectedStoreId) {
    throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
  }

  if (cloudTarget === 'preview') {
    const forbiddenProdStoreId = normalizeBlobStoreId(
      env.HB_FORBIDDEN_PROD_BLOB_STORE_ID,
    );
    if (!forbiddenProdStoreId || actualNormalizedStoreId === forbiddenProdStoreId) {
      throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
    }
  }

  if (authMode === 'oidc') {
    return {
      driver: 'vercel_blob',
      target: cloudTarget,
      authMode: 'oidc',
      storeId: rawOidcStoreId,
      database: verifiedDb,
    };
  }

  return {
    driver: 'vercel_blob',
    target: cloudTarget,
    authMode: 'token',
    storeId: `store_${actualNormalizedStoreId}`,
    token: rawStaticToken,
    database: verifiedDb,
  };
}

export function assertPrivateBlobUrl(rawUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== 'https:' ||
    !host.endsWith('.private.blob.vercel-storage.com')
  ) {
    throw new StatementStorageConfigError('STORAGE_ENV_MISMATCH');
  }
}
