import 'server-only';
import { berlinDateFromEpochMilliseconds } from '@/shared/pure/berlin-date';
import {
  createStatementUseCases,
  type StatementScope,
} from '@/features/statements/use-cases';
import type { StatementResult } from '@/domain/statements/contracts';
import { requireOwnedAccount } from '@/infrastructure/auth/auth';
import { databaseFromEnvironment } from '@/infrastructure/db/client';
import { createStatementRepository } from '@/infrastructure/db/statement-repository';
import {
  resolveStatementStorageConfig,
  StatementStorageConfigError,
  type StatementStorageConfigErrorCode,
} from '@/infrastructure/statements/config';
import {
  computeSha256Hex,
  createStatementBlobStoreFromEnvironment,
} from '@/infrastructure/statements/factory';
import {
  resolveDashboardAccount,
  type DashboardAccount,
} from './dashboard-account-boundary';

export type AuthorizedStatementScope =
  | { readonly ok: true; readonly scope: StatementScope }
  | {
      readonly ok: false;
      readonly code:
        | 'UNAUTHORIZED'
        | 'FORBIDDEN'
        | 'STORAGE_ERROR'
        | StatementStorageConfigErrorCode;
    };

export function verifyStatementRuntimeEnvironment(
  env: Readonly<Record<string, string | undefined>> = process.env,
):
  | { readonly ok: true }
  | { readonly ok: false; readonly code: StatementStorageConfigErrorCode } {
  try {
    resolveStatementStorageConfig(env);
    return { ok: true };
  } catch (error) {
    if (error instanceof StatementStorageConfigError) {
      return { ok: false, code: error.code };
    }
    return { ok: false, code: 'STORAGE_UNAVAILABLE' };
  }
}

export function createStatementScopeAuthorizer(deps: {
  readonly env: () => Readonly<Record<string, string | undefined>>;
  readonly resolveAccount: () => Promise<DashboardAccount>;
  readonly requireOwned: (accountId: string) => Promise<{ ownerUserId: string; accountId: string }>;
}) {
  return async function authorize(): Promise<AuthorizedStatementScope> {
    // Fail-closed local/cloud DB target & Blob config check BEFORE any DB connection for auth.
    const envCheck = verifyStatementRuntimeEnvironment(deps.env());
    if (!envCheck.ok) {
      return { ok: false, code: envCheck.code };
    }

    const resolved = await deps.resolveAccount();
    if (resolved.kind === 'UNAUTHORIZED') {
      return { ok: false, code: 'UNAUTHORIZED' };
    }
    if (resolved.kind === 'STORAGE_ERROR') {
      return { ok: false, code: 'STORAGE_ERROR' };
    }
    if (resolved.kind !== 'ACCOUNT') {
      return { ok: false, code: 'FORBIDDEN' };
    }

    try {
      const owned = await deps.requireOwned(resolved.accountId);
      return {
        ok: true,
        scope: {
          ownerUserId: owned.ownerUserId,
          accountId: owned.accountId,
        },
      };
    } catch {
      return { ok: false, code: 'FORBIDDEN' };
    }
  };
}

export const authorizeStatementScope = createStatementScopeAuthorizer({
  env: () => process.env,
  resolveAccount: resolveDashboardAccount,
  requireOwned: requireOwnedAccount,
});

export function currentBerlinMonthFromClock(nowMs: number = Date.now()): string {
  const result = berlinDateFromEpochMilliseconds(nowMs);
  if (!result.ok) {
    throw new Error('INVALID_BERLIN_CLOCK');
  }
  return result.value.slice(0, 7);
}

export function getRuntimeStatementUseCases(
  env: Readonly<Record<string, string | undefined>> = process.env,
):
  | {
      readonly ok: true;
      readonly useCases: ReturnType<typeof createStatementUseCases>;
      readonly computeSha256Hex: (bytes: Uint8Array) => string;
    }
  | {
      readonly ok: false;
      readonly code: StatementStorageConfigErrorCode;
    } {
  try {
    // Validates BOTH Blob target and local/cloud DB target fail-closed before opening DB pool.
    const blobStore = createStatementBlobStoreFromEnvironment(env);
    const repository = createStatementRepository(databaseFromEnvironment().db);
    const useCases = createStatementUseCases({
      repository,
      blobStore,
      computeSha256Hex,
      now: () => new Date(),
      currentBerlinMonth: () => currentBerlinMonthFromClock(),
      newDocumentId: () => crypto.randomUUID(),
      newCorrelationId: () => crypto.randomUUID(),
      onFailure: (event) => {
        console.error(JSON.stringify(event));
      },
    });
    return { ok: true, useCases, computeSha256Hex };
  } catch (error) {
    if (error instanceof StatementStorageConfigError) {
      return { ok: false, code: error.code };
    }
    return { ok: false, code: 'STORAGE_UNAVAILABLE' };
  }
}

export function mapConfigFailure<T>(
  code: StatementStorageConfigErrorCode,
): StatementResult<T> {
  return { ok: false, code };
}
