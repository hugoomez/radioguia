import { JoinInfoSchema } from '@radioguia/contracts';
import { json, route } from '@/server/http';
import { joinInfo } from '@/server/join';

type Ctx = { params: Promise<{ code: string }> };

/** GET /api/v1/join/:code → JoinInfo (público). Acepta minúsculas. */
export const GET = route(async (_request: Request, { params }: Ctx) => {
  const { code } = await params;
  return json(await joinInfo(code), JoinInfoSchema, { headers: { 'cache-control': 'no-store' } });
});
