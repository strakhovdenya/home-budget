import {
  authorizeStatementScope,
  getRuntimeStatementUseCases,
} from '@/app/statements-boundary';
import {
  createStatementFileHandler,
  mapStatementErrorToHttpStatus,
} from '@/app/statements-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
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

  const handler = createStatementFileHandler({
    authorize: authorizeStatementScope,
    computeSha256Hex: runtimeDeps.computeSha256Hex,
    uploadStatement: runtimeDeps.useCases.uploadStatement,
    openStatementFile: runtimeDeps.useCases.openStatementFile,
  });

  return handler(request, id);
}
