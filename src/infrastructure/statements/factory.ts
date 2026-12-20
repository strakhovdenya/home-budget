import 'server-only';
import { createHash } from 'node:crypto';
import type { StatementBlobStore } from '@/domain/statements/ports';
import { resolveStatementStorageConfig } from './config';
import { createLocalFsStatementStore } from './local-statement-store';
import { createVercelBlobStatementStore } from './vercel-blob-store';

export function computeSha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function createStatementBlobStoreFromEnvironment(
  env: Readonly<Record<string, string | undefined>> = process.env,
): StatementBlobStore {
  const config = resolveStatementStorageConfig(env);
  if (config.driver === 'local_fs') {
    return createLocalFsStatementStore(config.rootDir);
  }
  return createVercelBlobStatementStore(config);
}
