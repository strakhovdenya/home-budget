export type CloudDatabaseTarget = 'production' | 'preview';

export interface VerifiedLocalRuntimeDatabaseTarget {
  readonly target: 'isolated-local';
  readonly host: string;
  readonly port: string;
  readonly databaseName: string;
}

export interface VerifiedCloudDatabaseTarget {
  readonly target: CloudDatabaseTarget;
  readonly pooledHost: string;
  readonly unpooledHost: string;
  readonly normalizedEndpoint: string;
  readonly databaseName: string;
}

const REDIRECT_QUERY_PARAMS = new Set([
  'host',
  'hostaddr',
  'port',
  'dbname',
  'database',
  'service',
  'servicefile',
]);

/**
 * Normalizes a Neon PostgreSQL hostname to its canonical endpoint identity by
 * stripping the `-pooler` suffix from the endpoint label (first DNS label).
 * Non-Neon hostnames are lowercased unchanged.
 */
export function normalizeNeonEndpointHost(hostname: string): string {
  const normalized = hostname.trim().toLowerCase();
  const dotIndex = normalized.indexOf('.');
  if (dotIndex <= 0) {
    return normalized;
  }
  const firstLabel = normalized.slice(0, dotIndex);
  const rest = normalized.slice(dotIndex);
  if (firstLabel.endsWith('-pooler') && firstLabel.length > '-pooler'.length) {
    return `${firstLabel.slice(0, -'-pooler'.length)}${rest}`;
  }
  return normalized;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function parseLocalLoopbackPostgresUrl(
  raw: string | undefined,
): { readonly host: string; readonly port: string; readonly databaseName: string } | null {
  if (!raw || raw.trim().length === 0) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    return null;
  }
  const host = url.hostname.trim().toLowerCase();
  if (!LOOPBACK_HOSTS.has(host) || !url.port) {
    return null;
  }
  for (const key of url.searchParams.keys()) {
    if (REDIRECT_QUERY_PARAMS.has(key.toLowerCase())) {
      return null;
    }
  }
  const pathname = url.pathname.replace(/^\/+/, '');
  if (!pathname || pathname.includes('/')) {
    return null;
  }
  return {
    host,
    port: url.port,
    databaseName: decodeURIComponent(pathname),
  };
}

/**
 * Fail-closed verification that isolated-local runtime (LocalFsStatementStore)
 * NEVER connects to a remote/Neon production or preview database.
 * Existing migration/test guard `requireLocalDatabaseTargets` remains untouched and stricter.
 */
export function validateLocalRuntimeDatabaseTarget(
  env: Readonly<Record<string, string | undefined>>,
): VerifiedLocalRuntimeDatabaseTarget {
  const runtimeDb = parseLocalLoopbackPostgresUrl(env.DATABASE_URL);
  if (!runtimeDb) {
    throw new Error('DATABASE_ENV_MISMATCH');
  }

  // If DATABASE_URL_UNPOOLED is also set in the environment, it must not point remotely either.
  if (env.DATABASE_URL_UNPOOLED && env.DATABASE_URL_UNPOOLED.trim().length > 0) {
    const unpooledDb = parseLocalLoopbackPostgresUrl(env.DATABASE_URL_UNPOOLED);
    if (!unpooledDb) {
      throw new Error('DATABASE_ENV_MISMATCH');
    }
  }

  return {
    target: 'isolated-local',
    host: runtimeDb.host,
    port: runtimeDb.port,
    databaseName: runtimeDb.databaseName,
  };
}

function parseRemotePostgresUrl(
  raw: string | undefined,
): { readonly host: string; readonly databaseName: string } | null {
  if (!raw || raw.trim().length === 0) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    return null;
  }
  const host = url.hostname.trim().toLowerCase();
  if (!host || host === '127.0.0.1' || host === 'localhost' || host === '[::1]') {
    return null;
  }
  const sslMode = url.searchParams.get('sslmode') ?? '';
  if (sslMode !== 'require' && sslMode !== 'verify-full') {
    return null;
  }
  for (const key of url.searchParams.keys()) {
    if (REDIRECT_QUERY_PARAMS.has(key.toLowerCase())) {
      return null;
    }
  }
  const pathname = url.pathname.replace(/^\/+/, '');
  if (!pathname || pathname.includes('/')) {
    return null;
  }
  return {
    host,
    databaseName: decodeURIComponent(pathname),
  };
}

function normalizeHostSetting(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Fail-closed verification of both pooled DATABASE_URL and direct DATABASE_URL_UNPOOLED
 * before opening a cloud connection or running a cloud migration.
 * Never includes URLs, hostnames, or credentials in thrown error codes.
 */
export function validateCloudDatabaseTargets(
  env: Readonly<Record<string, string | undefined>>,
  target: CloudDatabaseTarget,
): VerifiedCloudDatabaseTarget {
  const pooled = parseRemotePostgresUrl(env.DATABASE_URL);
  const unpooled = parseRemotePostgresUrl(env.DATABASE_URL_UNPOOLED);
  const expectedDbName = env.HB_EXPECTED_DB_NAME?.trim() ?? '';
  const expectedPooledHost = normalizeHostSetting(env.HB_EXPECTED_DB_HOST);
  const expectedUnpooledHost = normalizeHostSetting(env.HB_EXPECTED_DB_UNPOOLED_HOST);

  if (!pooled || !unpooled || !expectedDbName || !expectedPooledHost) {
    throw new Error('DATABASE_ENV_MISMATCH');
  }

  // Both URLs must target the exact expected database name.
  if (pooled.databaseName !== expectedDbName || unpooled.databaseName !== expectedDbName) {
    throw new Error('DATABASE_ENV_MISMATCH');
  }

  // Both URLs must belong to the same approved Neon endpoint identity.
  const pooledEndpoint = normalizeNeonEndpointHost(pooled.host);
  const unpooledEndpoint = normalizeNeonEndpointHost(unpooled.host);
  const expectedEndpoint = normalizeNeonEndpointHost(expectedPooledHost);

  if (pooledEndpoint !== unpooledEndpoint || pooledEndpoint !== expectedEndpoint) {
    throw new Error('DATABASE_ENV_MISMATCH');
  }

  // Verify exact pooled host and optional exact unpooled host when supplied.
  if (pooled.host !== expectedPooledHost) {
    throw new Error('DATABASE_ENV_MISMATCH');
  }
  if (expectedUnpooledHost) {
    if (
      unpooled.host !== expectedUnpooledHost ||
      normalizeNeonEndpointHost(expectedUnpooledHost) !== expectedEndpoint
    ) {
      throw new Error('DATABASE_ENV_MISMATCH');
    }
  }

  // Preview must explicitly exclude both pooled and direct production targets.
  if (target === 'preview') {
    const forbiddenProdHost = normalizeHostSetting(env.HB_FORBIDDEN_PROD_DB_HOST);
    const forbiddenProdUnpooledHost = normalizeHostSetting(
      env.HB_FORBIDDEN_PROD_DB_UNPOOLED_HOST,
    );
    if (!forbiddenProdHost) {
      throw new Error('DATABASE_ENV_MISMATCH');
    }

    const forbiddenEndpoints = new Set<string>([
      normalizeNeonEndpointHost(forbiddenProdHost),
    ]);
    const forbiddenExactHosts = new Set<string>([forbiddenProdHost]);

    if (forbiddenProdUnpooledHost) {
      forbiddenEndpoints.add(normalizeNeonEndpointHost(forbiddenProdUnpooledHost));
      forbiddenExactHosts.add(forbiddenProdUnpooledHost);
    }

    if (
      forbiddenExactHosts.has(pooled.host) ||
      forbiddenExactHosts.has(unpooled.host) ||
      forbiddenEndpoints.has(pooledEndpoint) ||
      forbiddenEndpoints.has(unpooledEndpoint)
    ) {
      throw new Error('DATABASE_ENV_MISMATCH');
    }
  }

  return {
    target,
    pooledHost: pooled.host,
    unpooledHost: unpooled.host,
    normalizedEndpoint: pooledEndpoint,
    databaseName: expectedDbName,
  };
}
