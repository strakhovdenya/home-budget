'use server';

import type {
  ReconcileCleanupReport,
  StatementDeleteOutcome,
  StatementListPage,
  StatementResult,
} from '@/domain/statements/contracts';
import {
  authorizeStatementScope,
  getRuntimeStatementUseCases,
  mapConfigFailure,
} from '../statements-boundary';
import { parseReconcileInput } from '../statements-http';

export async function listStatementsAction(
  raw?: unknown,
): Promise<StatementResult<StatementListPage>> {
  const runtimeDeps = getRuntimeStatementUseCases();
  if (!runtimeDeps.ok) {
    return mapConfigFailure(runtimeDeps.code);
  }

  const auth = await authorizeStatementScope();
  if (!auth.ok) {
    return { ok: false, code: auth.code };
  }

  if (raw !== undefined && raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) {
    return { ok: false, code: 'INVALID_INPUT' };
  }

  const query = (raw ?? {}) as { limit?: unknown; cursor?: unknown };
  return runtimeDeps.useCases.listStatements(auth.scope, {
    limit: query.limit,
    cursor: query.cursor,
  });
}

export async function deleteStatementAction(
  raw: unknown,
): Promise<StatementResult<StatementDeleteOutcome>> {
  const runtimeDeps = getRuntimeStatementUseCases();
  if (!runtimeDeps.ok) {
    return mapConfigFailure(runtimeDeps.code);
  }

  const auth = await authorizeStatementScope();
  if (!auth.ok) {
    return { ok: false, code: auth.code };
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, code: 'INVALID_INPUT' };
  }

  const payload = raw as { documentId?: unknown; deleteRequestId?: unknown };
  return runtimeDeps.useCases.deleteStatement(auth.scope, {
    documentId: payload.documentId,
    deleteRequestId: payload.deleteRequestId,
  });
}

/**
 * Protected, bounded maintenance Server Action for explicit statement blob cleanup
 * and authoritative prefix reconciliation. Re-invocable with { batchLimit, listCursor }.
 */
export async function reconcileStatementsAction(
  raw?: unknown,
): Promise<StatementResult<ReconcileCleanupReport>> {
  const runtimeDeps = getRuntimeStatementUseCases();
  if (!runtimeDeps.ok) {
    return mapConfigFailure(runtimeDeps.code);
  }

  const auth = await authorizeStatementScope();
  if (!auth.ok) {
    return { ok: false, code: auth.code };
  }

  const parsed = parseReconcileInput(raw);
  if (!parsed.ok) {
    return { ok: false, code: 'INVALID_INPUT' };
  }

  try {
    const report = await runtimeDeps.useCases.reconcileAndCleanupStatementBlobs(
      auth.scope,
      {
        batchLimit: parsed.value.batchLimit,
        listCursor: parsed.value.listCursor,
      },
    );
    return { ok: true, value: report };
  } catch {
    return { ok: false, code: 'STORAGE_ERROR' };
  }
}
