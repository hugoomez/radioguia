import { CONTRACTS_VERSION } from '@radioguia/contracts';
import { isMockApi } from '@/lib/api-client';

/** GET /api/v1/health → { ok, version, mock }. Lo usan el e2e, el despliegue y `pnpm demo:health`. */
export function GET() {
  return Response.json({
    ok: true,
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? `dev-contracts-v${CONTRACTS_VERSION}`,
    mock: isMockApi(),
  });
}
