import {
  mkdir,
  readdir,
  readFile,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import type {
  StatementBlobGetResult,
  StatementBlobHeadResult,
  StatementBlobListItem,
  StatementBlobListPage,
  StatementBlobStore,
} from '@/domain/statements/ports';

function assertSafeKey(key: string): string {
  const normalized = key.replaceAll('\\', '/');
  if (
    normalized.length === 0 ||
    normalized.startsWith('/') ||
    normalized.includes('..') ||
    normalized.includes('\0')
  ) {
    throw new Error('INVALID_STORAGE_KEY');
  }
  return normalized;
}

function resolveContainedPath(rootDir: string, key: string): string {
  const safeKey = assertSafeKey(key);
  const resolvedRoot = resolve(rootDir);
  const fullPath = resolve(resolvedRoot, safeKey);
  const rel = relative(resolvedRoot, fullPath);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error('STORAGE_PATH_ESCAPE');
  }
  return fullPath;
}

async function walkFiles(
  currentDir: string,
  rootDir: string,
  items: StatementBlobListItem[],
): Promise<void> {
  let entries;
  try {
    entries = await readdir(currentDir, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      return;
    }
    throw error;
  }

  for (const entry of entries) {
    const entryPath = resolve(currentDir, entry.name);
    if (entry.isDirectory()) {
      await walkFiles(entryPath, rootDir, items);
    } else if (entry.isFile()) {
      const info = await stat(entryPath);
      const pathname = relative(rootDir, entryPath).split(sep).join('/');
      items.push({
        pathname,
        size: info.size,
        uploadedAt: info.mtime,
      });
    }
  }
}

function bytesToReadableStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(bytes));
      controller.close();
    },
  });
}

/**
 * Isolated local filesystem adapter for development, integration tests, and CI.
 * Enforces allowOverwrite: false via atomic `wx` file creation.
 */
export function createLocalFsStatementStore(rootDir: string): StatementBlobStore {
  const resolvedRoot = resolve(rootDir);

  return {
    provider: 'local_fs',

    async putPrivate(key, bytes) {
      const fullPath = resolveContainedPath(resolvedRoot, key);
      await mkdir(dirname(fullPath), { recursive: true });
      await writeFile(fullPath, bytes, { flag: 'wx' });
      return {
        url: `local-fs://${assertSafeKey(key)}`,
        pathname: assertSafeKey(key),
      };
    },

    async getPrivate(key): Promise<StatementBlobGetResult> {
      const fullPath = resolveContainedPath(resolvedRoot, key);
      try {
        const buffer = await readFile(fullPath);
        return {
          found: true,
          stream: bytesToReadableStream(buffer),
          size: buffer.byteLength,
        };
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
          return { found: false };
        }
        throw error;
      }
    },

    async headPrivate(key): Promise<StatementBlobHeadResult> {
      const fullPath = resolveContainedPath(resolvedRoot, key);
      try {
        const info = await stat(fullPath);
        if (!info.isFile()) {
          return { found: false };
        }
        return {
          found: true,
          size: info.size,
          contentType: 'application/pdf',
        };
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
          return { found: false };
        }
        throw error;
      }
    },

    async deletePrivate(key): Promise<{ readonly deleted: boolean }> {
      const fullPath = resolveContainedPath(resolvedRoot, key);
      try {
        await unlink(fullPath);
        return { deleted: true };
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
          return { deleted: true };
        }
        throw error;
      }
    },

    async listPrivate(options): Promise<StatementBlobListPage> {
      const all: StatementBlobListItem[] = [];
      await walkFiles(resolvedRoot, resolvedRoot, all);
      const filtered = all
        .filter((item) => item.pathname.startsWith(options.prefix))
        .sort((a, b) => a.pathname.localeCompare(b.pathname));

      const startIndex = options.cursor
        ? filtered.findIndex((item) => item.pathname > options.cursor!)
        : 0;
      if (startIndex < 0) {
        return { keys: [], cursor: null, hasMore: false };
      }

      const slice = filtered.slice(startIndex, startIndex + options.limit);
      const hasMore = startIndex + options.limit < filtered.length;
      const nextCursor =
        hasMore && slice.length > 0 ? slice[slice.length - 1].pathname : null;

      return {
        keys: slice,
        cursor: nextCursor,
        hasMore,
      };
    },
  };
}

export interface MemoryStatementStoreEntry {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly uploadedAt: Date;
}

export interface MemoryStatementStore extends StatementBlobStore {
  readonly entries: Map<string, MemoryStatementStoreEntry>;
  readonly putCountByKey: Map<string, number>;
  readonly deleteCountByKey: Map<string, number>;
  readonly listCallCount: () => number;
  readonly seedObject: (key: string, bytes: Uint8Array, uploadedAt?: Date) => void;
}

export function createMemoryStatementStore(): MemoryStatementStore {
  const entries = new Map<string, MemoryStatementStoreEntry>();
  const putCountByKey = new Map<string, number>();
  const deleteCountByKey = new Map<string, number>();
  let listCalls = 0;

  return {
    provider: 'local_fs',
    entries,
    putCountByKey,
    deleteCountByKey,
    listCallCount: () => listCalls,
    seedObject(key, bytes, uploadedAt = new Date()) {
      entries.set(assertSafeKey(key), {
        bytes: new Uint8Array(bytes),
        contentType: 'application/pdf',
        uploadedAt,
      });
    },

    async putPrivate(key, bytes, options) {
      const safeKey = assertSafeKey(key);
      putCountByKey.set(safeKey, (putCountByKey.get(safeKey) ?? 0) + 1);
      if (entries.has(safeKey)) {
        throw new Error('BLOB_ALREADY_EXISTS');
      }
      entries.set(safeKey, {
        bytes: new Uint8Array(bytes),
        contentType: options.contentType,
        uploadedAt: new Date(),
      });
      return {
        url: `memory://${safeKey}`,
        pathname: safeKey,
      };
    },

    async getPrivate(key): Promise<StatementBlobGetResult> {
      const entry = entries.get(assertSafeKey(key));
      if (!entry) {
        return { found: false };
      }
      return {
        found: true,
        stream: bytesToReadableStream(entry.bytes),
        size: entry.bytes.byteLength,
      };
    },

    async headPrivate(key): Promise<StatementBlobHeadResult> {
      const entry = entries.get(assertSafeKey(key));
      if (!entry) {
        return { found: false };
      }
      return {
        found: true,
        size: entry.bytes.byteLength,
        contentType: entry.contentType,
      };
    },

    async deletePrivate(key): Promise<{ readonly deleted: boolean }> {
      const safeKey = assertSafeKey(key);
      deleteCountByKey.set(safeKey, (deleteCountByKey.get(safeKey) ?? 0) + 1);
      entries.delete(safeKey);
      return { deleted: true };
    },

    async listPrivate(options): Promise<StatementBlobListPage> {
      listCalls += 1;
      const filtered: StatementBlobListItem[] = [];
      for (const [pathname, entry] of entries.entries()) {
        if (pathname.startsWith(options.prefix)) {
          filtered.push({
            pathname,
            size: entry.bytes.byteLength,
            uploadedAt: entry.uploadedAt,
          });
        }
      }
      filtered.sort((a, b) => a.pathname.localeCompare(b.pathname));

      const startIndex = options.cursor
        ? filtered.findIndex((item) => item.pathname > options.cursor!)
        : 0;
      if (startIndex < 0) {
        return { keys: [], cursor: null, hasMore: false };
      }

      const slice = filtered.slice(startIndex, startIndex + options.limit);
      const hasMore = startIndex + options.limit < filtered.length;
      const nextCursor =
        hasMore && slice.length > 0 ? slice[slice.length - 1].pathname : null;

      return {
        keys: slice,
        cursor: nextCursor,
        hasMore,
      };
    },
  };
}
