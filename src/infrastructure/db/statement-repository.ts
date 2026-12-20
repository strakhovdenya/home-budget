import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, isNotNull, isNull, lt, inArray, sql } from 'drizzle-orm';
import type {
  StatementDocumentStatus,
  StatementRecord,
  StatementStorageProvider,
} from '@/domain/statements/contracts';
import { toPublicStatementDocument } from '@/domain/statements/contracts';
import type {
  ActivateUploadResult,
  MarkDeletedResult,
  ReserveUploadResult,
  StatementRepository,
} from '@/domain/statements/ports';
import type { createDatabase } from './client';
import { statementDocumentEvents, statementDocuments } from './schema';

type DrizzleDb = ReturnType<typeof createDatabase>['db'];
type StatementRow = typeof statementDocuments.$inferSelect;

class DuplicateActiveRollback extends Error {
  readonly existingDocumentId: string;
  readonly existingStatementPeriod: string;

  constructor(existingDocumentId: string, existingStatementPeriod: string) {
    super('DUPLICATE_ACTIVE_ROLLBACK');
    this.existingDocumentId = existingDocumentId;
    this.existingStatementPeriod = existingStatementPeriod;
  }
}

function mapRowToRecord(row: StatementRow): StatementRecord {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    accountId: row.accountId,
    statementPeriod: row.statementPeriod,
    status: row.status as StatementDocumentStatus,
    originalFilename: row.originalFilename,
    mimeType: 'application/pdf',
    byteSize: row.byteSize,
    sha256Hex: row.sha256Hex.trim(),
    storageProvider: row.storageProvider as StatementStorageProvider,
    storageKey: row.storageKey,
    requestId: row.requestId,
    deleteRequestId: row.deleteRequestId,
    createdAt: row.createdAt,
    uploadedAt: row.uploadedAt,
    uploadedBy: row.uploadedBy,
    deletedAt: row.deletedAt,
    deletedBy: row.deletedBy,
    blobDeletedAt: row.blobDeletedAt,
  };
}

function extractPgErrorCode(error: unknown): { code?: string; constraint?: string } {
  if (typeof error !== 'object' || error === null) {
    return {};
  }
  const direct = error as { code?: unknown; constraint?: unknown; cause?: unknown };
  if (typeof direct.code === 'string') {
    return {
      code: direct.code,
      constraint: typeof direct.constraint === 'string' ? direct.constraint : undefined,
    };
  }
  if (typeof direct.cause === 'object' && direct.cause !== null) {
    const cause = direct.cause as { code?: unknown; constraint?: unknown };
    return {
      code: typeof cause.code === 'string' ? cause.code : undefined,
      constraint: typeof cause.constraint === 'string' ? cause.constraint : undefined,
    };
  }
  return {};
}

export function createStatementRepository(db: DrizzleDb): StatementRepository {
  return {
    async reserveUpload(input): Promise<ReserveUploadResult> {
      try {
        return await db.transaction(async (tx) => {
          const inserted = await tx
            .insert(statementDocuments)
            .values({
              id: input.documentId,
              ownerUserId: input.ownerUserId,
              accountId: input.accountId,
              statementPeriod: input.statementPeriod,
              status: 'PENDING_UPLOAD',
              originalFilename: input.originalFilename,
              mimeType: 'application/pdf',
              byteSize: input.byteSize,
              sha256Hex: input.sha256Hex,
              storageProvider: input.storageProvider,
              storageKey: input.storageKey,
              requestId: input.requestId,
              deleteRequestId: null,
              createdAt: input.now.toISOString(),
              uploadedAt: null,
              uploadedBy: input.uploadedBy,
              deletedAt: null,
              deletedBy: null,
              blobDeletedAt: null,
            })
            .onConflictDoNothing({
              target: [
                statementDocuments.ownerUserId,
                statementDocuments.accountId,
                statementDocuments.requestId,
              ],
            })
            .returning();

          if (inserted.length === 1) {
            const existingActive = await tx
              .select({
                id: statementDocuments.id,
                statementPeriod: statementDocuments.statementPeriod,
              })
              .from(statementDocuments)
              .where(
                and(
                  eq(statementDocuments.ownerUserId, input.ownerUserId),
                  eq(statementDocuments.accountId, input.accountId),
                  eq(statementDocuments.sha256Hex, input.sha256Hex),
                  eq(statementDocuments.status, 'ACTIVE'),
                ),
              )
              .limit(1);

            if (existingActive.length > 0) {
              throw new DuplicateActiveRollback(
                existingActive[0].id,
                existingActive[0].statementPeriod,
              );
            }

            return {
              outcome: 'RESERVED_NEW',
              record: mapRowToRecord(inserted[0]),
            };
          }

          const existingRows = await tx
            .select()
            .from(statementDocuments)
            .where(
              and(
                eq(statementDocuments.ownerUserId, input.ownerUserId),
                eq(statementDocuments.accountId, input.accountId),
                eq(statementDocuments.requestId, input.requestId),
              ),
            )
            .for('update');

          if (existingRows.length === 0) {
            throw new Error('RESERVE_LOOKUP_FAILED');
          }

          const existing = mapRowToRecord(existingRows[0]);
          if (
            existing.statementPeriod !== input.statementPeriod ||
            existing.sha256Hex !== input.sha256Hex
          ) {
            return { outcome: 'IDEMPOTENCY_CONFLICT' };
          }

          if (existing.status === 'ACTIVE') {
            return { outcome: 'EXISTING_ACTIVE', record: existing };
          }
          if (existing.status === 'PENDING_UPLOAD') {
            return { outcome: 'EXISTING_PENDING', record: existing };
          }
          if (existing.status === 'DELETED') {
            return { outcome: 'EXISTING_DELETED' };
          }
          return { outcome: 'EXISTING_FAILED' };
        });
      } catch (error) {
        if (error instanceof DuplicateActiveRollback) {
          return {
            outcome: 'DUPLICATE_ACTIVE_SHA',
            existingDocumentId: error.existingDocumentId,
            existingStatementPeriod: error.existingStatementPeriod,
          };
        }
        throw error;
      }
    },

    async activateUpload(input): Promise<ActivateUploadResult> {
      try {
        return await db.transaction(async (tx) => {
          const rows = await tx
            .select()
            .from(statementDocuments)
            .where(
              and(
                eq(statementDocuments.ownerUserId, input.ownerUserId),
                eq(statementDocuments.accountId, input.accountId),
                eq(statementDocuments.id, input.documentId),
              ),
            )
            .for('update');

          if (rows.length === 0) {
            return { outcome: 'NOT_FOUND' };
          }

          const current = mapRowToRecord(rows[0]);
          if (current.status === 'ACTIVE') {
            return { outcome: 'ALREADY_ACTIVE', record: current };
          }
          if (current.status === 'FAILED_UPLOAD' || current.status === 'DELETED') {
            return { outcome: 'ALREADY_TERMINAL', status: current.status };
          }

          const nowIso = input.now.toISOString();
          const updatedRows = await tx
            .update(statementDocuments)
            .set({
              status: 'ACTIVE',
              uploadedAt: nowIso,
            })
            .where(
              and(
                eq(statementDocuments.ownerUserId, input.ownerUserId),
                eq(statementDocuments.accountId, input.accountId),
                eq(statementDocuments.id, input.documentId),
              ),
            )
            .returning();

          const activated = mapRowToRecord(updatedRows[0]);

          await tx.insert(statementDocumentEvents).values({
            id: randomUUID(),
            ownerUserId: input.ownerUserId,
            accountId: input.accountId,
            documentId: input.documentId,
            eventKind: 'UPLOADED',
            actorUserId: input.actorUserId,
            requestId: input.requestId,
            occurredAt: nowIso,
            metadataJson: {
              statementPeriod: activated.statementPeriod,
              byteSize: activated.byteSize,
              sha256Hex: activated.sha256Hex,
            },
          });

          return { outcome: 'ACTIVATED', record: activated };
        });
      } catch (error) {
        const pgError = extractPgErrorCode(error);
        if (
          pgError.code === '23505' &&
          pgError.constraint === 'statement_documents_active_sha256_uq'
        ) {
          const currentDoc = await db
            .select({ sha256Hex: statementDocuments.sha256Hex })
            .from(statementDocuments)
            .where(
              and(
                eq(statementDocuments.ownerUserId, input.ownerUserId),
                eq(statementDocuments.accountId, input.accountId),
                eq(statementDocuments.id, input.documentId),
              ),
            )
            .limit(1);

          let existingDocumentId: string | null = null;
          let existingStatementPeriod: string | null = null;

          if (currentDoc.length > 0) {
            const winner = await db
              .select({
                id: statementDocuments.id,
                statementPeriod: statementDocuments.statementPeriod,
              })
              .from(statementDocuments)
              .where(
                and(
                  eq(statementDocuments.ownerUserId, input.ownerUserId),
                  eq(statementDocuments.accountId, input.accountId),
                  eq(statementDocuments.sha256Hex, currentDoc[0].sha256Hex),
                  eq(statementDocuments.status, 'ACTIVE'),
                ),
              )
              .limit(1);

            if (winner.length > 0) {
              existingDocumentId = winner[0].id;
              existingStatementPeriod = winner[0].statementPeriod;
            }
          }

          return {
            outcome: 'DUPLICATE_ACTIVE_SHA',
            existingDocumentId,
            existingStatementPeriod,
          };
        }
        throw error;
      }
    },

    async markUploadFailed(input) {
      return db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(statementDocuments)
          .where(
            and(
              eq(statementDocuments.ownerUserId, input.ownerUserId),
              eq(statementDocuments.accountId, input.accountId),
              eq(statementDocuments.id, input.documentId),
            ),
          )
          .for('update');

        if (rows.length === 0) {
          return { updated: false, record: null };
        }

        const current = mapRowToRecord(rows[0]);
        if (current.status !== 'PENDING_UPLOAD') {
          return { updated: false, record: current };
        }

        const updatedRows = await tx
          .update(statementDocuments)
          .set({ status: 'FAILED_UPLOAD' })
          .where(
            and(
              eq(statementDocuments.ownerUserId, input.ownerUserId),
              eq(statementDocuments.accountId, input.accountId),
              eq(statementDocuments.id, input.documentId),
            ),
          )
          .returning();

        return { updated: true, record: mapRowToRecord(updatedRows[0]) };
      });
    },

    async listActive(input) {
      const conditions = [
        eq(statementDocuments.ownerUserId, input.ownerUserId),
        eq(statementDocuments.accountId, input.accountId),
        eq(statementDocuments.status, 'ACTIVE'),
      ];

      if (input.cursor) {
        conditions.push(
          sql`(${statementDocuments.statementPeriod}, ${statementDocuments.uploadedAt}, ${statementDocuments.id}) < (${input.cursor.statementPeriod}, ${input.cursor.uploadedAt}::timestamptz, ${input.cursor.id}::uuid)`,
        );
      }

      const rows = await db
        .select()
        .from(statementDocuments)
        .where(and(...conditions))
        .orderBy(
          desc(statementDocuments.statementPeriod),
          desc(statementDocuments.uploadedAt),
          desc(statementDocuments.id),
        )
        .limit(input.limit + 1);

      const hasMore = rows.length > input.limit;
      const pageRows = hasMore ? rows.slice(0, input.limit) : rows;
      const items = pageRows.map((row) => toPublicStatementDocument(mapRowToRecord(row)));
      const last = pageRows[pageRows.length - 1];
      const nextCursor =
        hasMore && last && last.uploadedAt
          ? {
              statementPeriod: last.statementPeriod,
              uploadedAt: last.uploadedAt,
              id: last.id,
            }
          : null;

      return { items, nextCursor };
    },

    async findById(input) {
      const rows = await db
        .select()
        .from(statementDocuments)
        .where(
          and(
            eq(statementDocuments.ownerUserId, input.ownerUserId),
            eq(statementDocuments.accountId, input.accountId),
            eq(statementDocuments.id, input.documentId),
          ),
        )
        .limit(1);

      if (rows.length === 0) {
        return null;
      }
      return mapRowToRecord(rows[0]);
    },

    async markDeleted(input): Promise<MarkDeletedResult> {
      return db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(statementDocuments)
          .where(
            and(
              eq(statementDocuments.ownerUserId, input.ownerUserId),
              eq(statementDocuments.accountId, input.accountId),
              eq(statementDocuments.id, input.documentId),
            ),
          )
          .for('update');

        if (rows.length === 0) {
          return { outcome: 'NOT_FOUND' };
        }

        const current = mapRowToRecord(rows[0]);
        if (current.status === 'DELETED') {
          if (current.deleteRequestId === input.deleteRequestId) {
            return { outcome: 'ALREADY_DELETED_SAME_REQUEST', record: current };
          }
          return { outcome: 'NOT_FOUND' };
        }

        if (current.status !== 'ACTIVE') {
          return { outcome: 'NOT_FOUND' };
        }

        const nowIso = input.now.toISOString();
        const updatedRows = await tx
          .update(statementDocuments)
          .set({
            status: 'DELETED',
            deletedAt: nowIso,
            deletedBy: input.actorUserId,
            deleteRequestId: input.deleteRequestId,
          })
          .where(
            and(
              eq(statementDocuments.ownerUserId, input.ownerUserId),
              eq(statementDocuments.accountId, input.accountId),
              eq(statementDocuments.id, input.documentId),
            ),
          )
          .returning();

        const deleted = mapRowToRecord(updatedRows[0]);

        await tx.insert(statementDocumentEvents).values({
          id: randomUUID(),
          ownerUserId: input.ownerUserId,
          accountId: input.accountId,
          documentId: input.documentId,
          eventKind: 'DELETED',
          actorUserId: input.actorUserId,
          requestId: input.deleteRequestId,
          occurredAt: nowIso,
          metadataJson: {
            statementPeriod: deleted.statementPeriod,
            byteSize: deleted.byteSize,
            sha256Hex: deleted.sha256Hex,
          },
        });

        return {
          outcome: 'DELETED',
          record: deleted,
          previousStorageKey: current.storageKey,
        };
      });
    },

    async markBlobDeleted(input) {
      return db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(statementDocuments)
          .where(
            and(
              eq(statementDocuments.ownerUserId, input.ownerUserId),
              eq(statementDocuments.accountId, input.accountId),
              eq(statementDocuments.id, input.documentId),
            ),
          )
          .for('update');

        if (rows.length === 0) {
          return { updated: false };
        }

        const current = mapRowToRecord(rows[0]);
        if (
          (current.status !== 'DELETED' && current.status !== 'FAILED_UPLOAD') ||
          current.blobDeletedAt !== null
        ) {
          return { updated: false };
        }

        await tx
          .update(statementDocuments)
          .set({
            blobDeletedAt: input.now.toISOString(),
            storageKey: null,
          })
          .where(
            and(
              eq(statementDocuments.ownerUserId, input.ownerUserId),
              eq(statementDocuments.accountId, input.accountId),
              eq(statementDocuments.id, input.documentId),
            ),
          );

        return { updated: true };
      });
    },

    async expireStalePendingUploads(input) {
      return db.transaction(async (tx) => {
        const staleRows = await tx
          .select({ id: statementDocuments.id })
          .from(statementDocuments)
          .where(
            and(
              eq(statementDocuments.ownerUserId, input.ownerUserId),
              eq(statementDocuments.accountId, input.accountId),
              eq(statementDocuments.status, 'PENDING_UPLOAD'),
              lt(statementDocuments.createdAt, input.olderThan.toISOString()),
            ),
          )
          .orderBy(statementDocuments.createdAt)
          .limit(input.limit)
          .for('update');

        if (staleRows.length === 0) {
          return 0;
        }

        const ids = staleRows.map((row) => row.id);
        await tx
          .update(statementDocuments)
          .set({ status: 'FAILED_UPLOAD' })
          .where(
            and(
              eq(statementDocuments.ownerUserId, input.ownerUserId),
              eq(statementDocuments.accountId, input.accountId),
              inArray(statementDocuments.id, ids),
              eq(statementDocuments.status, 'PENDING_UPLOAD'),
            ),
          );

        return ids.length;
      });
    },

    async listPendingBlobCleanups(input) {
      const rows = await db
        .select()
        .from(statementDocuments)
        .where(
          and(
            eq(statementDocuments.ownerUserId, input.ownerUserId),
            eq(statementDocuments.accountId, input.accountId),
            inArray(statementDocuments.status, ['DELETED', 'FAILED_UPLOAD']),
            isNull(statementDocuments.blobDeletedAt),
            isNotNull(statementDocuments.storageKey),
          ),
        )
        .orderBy(statementDocuments.createdAt)
        .limit(input.limit);

      return rows.map(mapRowToRecord);
    },
  };
}
