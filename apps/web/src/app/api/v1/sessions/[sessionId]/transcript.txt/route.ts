import { transcriptSegment } from '@radioguia/db';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { getOwnedSession } from '@/server/sessions';

type Ctx = { params: Promise<{ sessionId: string }> };

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * GET /api/v1/sessions/:sessionId/transcript.txt[?lang=en] (EXTRA, A19) — transcripción guardada (solo si el tour
 * tenía `saveTranscript`). Texto plano agrupado por idioma; cada línea con su minuto desde el primer segmento.
 */
export const GET = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { sessionId } = await params;
  await getOwnedSession(guide, sessionId);
  const only = new URL(request.url).searchParams.get('lang');
  const rows = await getDb()
    .select()
    .from(transcriptSegment)
    .where(eq(transcriptSegment.sessionId, sessionId))
    .orderBy(asc(transcriptSegment.lang), asc(transcriptSegment.seq));
  const t0 = rows.reduce((m, r) => Math.min(m, r.atMs), Number.POSITIVE_INFINITY);
  const byLang = new Map<string, string[]>();
  for (const r of rows) {
    if (only && r.lang !== only) continue;
    const list = byLang.get(r.lang) ?? [];
    list.push(`[${clock(r.atMs - t0)}] ${r.text}`);
    byLang.set(r.lang, list);
  }
  const body = byLang.size
    ? [...byLang].map(([lang, lines]) => `== ${lang} ==\n${lines.join('\n')}`).join('\n\n')
    : 'No hay transcripción guardada para esta sesión.';
  return new Response(`${body}\n`, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'content-disposition': `attachment; filename="transcripcion-${sessionId}.txt"`,
    },
  });
});
