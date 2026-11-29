import { route } from '@/server/http';
import { handleLivekitWebhook } from '@/server/internal';

/**
 * POST /api/internal/livekit/webhook — eventos de LiveKit firmados (WebhookReceiver). 200 o 401.
 * `participant_left` del traductor con la sesión en directo → se relanza `start`; `room_finished` → `ended`.
 */
export const POST = route(async (request: Request) => {
  const body = await request.text();
  const outcome = await handleLivekitWebhook(body, request.headers.get('authorization'));
  return Response.json({ ok: true, outcome });
});
