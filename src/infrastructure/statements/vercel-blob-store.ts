import 'server-only';
import {
  BlobNotFoundError,
  del,
  get,
  head,
  list,
  put,
} from '@vercel/blob';
import type {
  StatementBlobGetResult,
  StatementBlobHeadResult,
  StatementBlobListPage,
  StatementBlobStore,
} from '@/domain/statements/ports';
import {
  assertPrivateBlobUrl,
  type VerifiedVercelBlobConfig,
} from './config';

export interface VercelBlobSdk {
  put: typeof put;
  get: typeof get;
  head: typeof head;
  del: typeof del;
  list: typeof list;
}

const defaultSdk: VercelBlobSdk = {
  put,
  get,
  head,
  del,
  list,
};

function isNotFoundError(error: unknown): boolean {
  if (error instanceof BlobNotFoundError) {
    return true;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'BlobNotFoundError'
  ) {
    return true;
  }
  return false;
}

/**
 * Vercel Blob Private adapter explicitly binding the verified target (`storeId` for OIDC
 * or `token` for static credential) to every single SDK call.
 */
export function createVercelBlobStatementStore(
  config: VerifiedVercelBlobConfig,
  sdk: VercelBlobSdk = defaultSdk,
): StatementBlobStore {
  const boundAuthOptions =
    config.authMode === 'oidc'
      ? { storeId: config.storeId }
      : { token: config.token };

  return {
    provider: 'vercel_blob',

    async putPrivate(key, bytes, options) {
      const result = await sdk.put(key, Buffer.from(bytes), {
        ...boundAuthOptions,
        access: 'private',
        contentType: options.contentType,
        addRandomSuffix: false,
        allowOverwrite: false,
        abortSignal: options.signal,
      });

      assertPrivateBlobUrl(result.url);

      return {
        url: result.url,
        pathname: result.pathname,
      };
    },

    async getPrivate(key, options): Promise<StatementBlobGetResult> {
      const result = await sdk.get(key, {
        ...boundAuthOptions,
        access: 'private',
        useCache: false,
        abortSignal: options?.signal,
      });

      if (!result || result.statusCode !== 200 || !result.stream) {
        return { found: false };
      }

      assertPrivateBlobUrl(result.blob.url);

      return {
        found: true,
        stream: result.stream,
        size: typeof result.blob.size === 'number' ? result.blob.size : null,
      };
    },

    async headPrivate(key, options): Promise<StatementBlobHeadResult> {
      try {
        const result = await sdk.head(key, {
          ...boundAuthOptions,
          abortSignal: options?.signal,
        });
        assertPrivateBlobUrl(result.url);
        return {
          found: true,
          size: result.size,
          contentType: result.contentType ?? null,
        };
      } catch (error) {
        if (isNotFoundError(error)) {
          return { found: false };
        }
        throw error;
      }
    },

    async deletePrivate(key, options): Promise<{ readonly deleted: boolean }> {
      try {
        await sdk.del(key, {
          ...boundAuthOptions,
          abortSignal: options?.signal,
        });
        return { deleted: true };
      } catch (error) {
        if (isNotFoundError(error)) {
          return { deleted: true };
        }
        throw error;
      }
    },

    async listPrivate(options): Promise<StatementBlobListPage> {
      const result = await sdk.list({
        ...boundAuthOptions,
        prefix: options.prefix,
        limit: options.limit,
        cursor: options.cursor ?? undefined,
        abortSignal: options.signal,
      });

      return {
        keys: result.blobs.map((item) => ({
          pathname: item.pathname,
          size: item.size,
          uploadedAt: item.uploadedAt,
        })),
        cursor: result.cursor ?? null,
        hasMore: result.hasMore,
      };
    },
  };
}
