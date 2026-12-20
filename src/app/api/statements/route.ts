import {
  authorizeStatementScope,
  getRuntimeStatementUseCases,
} from '@/app/statements-boundary';
import {
  createStatementUploadHandler,
  mapStatementErrorToHttpStatus,
} from '@/app/statements-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  const runtimeDeps = getRuntimeStatementUseCases();
  if (!runtimeDeps.ok) {
    return new Response(JSON.stringify({ ok: false, code: runtimeDeps.code }), {
      status: mapStatementErrorToHttpStatus(runtimeDeps.code),
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const handler = createStatementUploadHandler({
    authorize: authorizeStatementScope,
    computeSha256Hex: runtimeDeps.computeSha256Hex,
    uploadStatement: runtimeDeps.useCases.uploadStatement,
    openStatementFile: runtimeDeps.useCases.openStatementFile,
    allowedOrigins: () =>
      [process.env.AUTH_URL, process.env.NEXTAUTH_URL].filter(
        (value): value is string => typeof value === 'string' && value.length > 0,
      ),
  });

  return handler(request);
}
