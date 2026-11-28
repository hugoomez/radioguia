// Genera fixtures/captions/demo-catedral.json (versión escrita a mano, 00-COMMON K07).
// Uso: pnpm --filter @radioguia/demo-replay make:timeline
// B la sustituirá por una grabación real (source: "recorded") con tools/demo-replay.
//
// Tiempos relativos al inicio (epoch 0): quien reproduce suma la hora actual y reescribe sessionId.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  type CaptionEvent,
  LANG_META,
  type Lang,
  PRICING,
  type StatusEvent,
  type TargetLang,
  type Timeline,
  TimelineSchema,
} from '@radioguia/contracts';

const SESSION_ID = 'democatedral';
const TARGETS: TargetLang[] = ['en', 'fr', 'de'];
const WORDS_PER_SEC = 2.5; // ≈ 150 palabras/min
const PAUSE_MS = 450;
const MS_PER_CHAR: Record<TargetLang, number> = { en: 62, fr: 64, de: 66, it: 64, pt: 64 };

/** BRIEFING §10.5 en 9 segmentos, con la traducción respetando el glosario de §8.3. */
const SEGMENTS: Record<Lang, string>[] = [
  {
    es: 'Bienvenidos a la Catedral de San Salvador de Oviedo.',
    en: 'Welcome to the Cathedral of San Salvador in Oviedo.',
    fr: "Bienvenue à la cathédrale San Salvador d'Oviedo.",
    de: 'Willkommen in der Kathedrale San Salvador in Oviedo.',
    it: '',
    pt: '',
  },
  {
    es: 'Estamos en el corazón del casco antiguo, al final del Camino Primitivo, el primer Camino de Santiago,',
    en: "We're in the heart of the old town, at the end of the Camino Primitivo, the first Way of St James,",
    fr: 'Nous sommes au cœur de la vieille ville, au bout du Camino Primitivo, le premier chemin de Saint-Jacques,',
    de: 'Wir sind im Herzen der Altstadt, am Ende des Camino Primitivo, des ersten Jakobswegs,',
    it: '',
    pt: '',
  },
  {
    es: 'el que recorrió el rey Alfonso II el Casto en el siglo IX.',
    en: 'the route that King Alfonso II the Chaste walked in the 9th century.',
    fr: "celui qu'a parcouru le roi Alphonse II le Chaste au IXe siècle.",
    de: 'den König Alfons II. der Keusche im 9. Jahrhundert gegangen ist.',
    it: '',
    pt: '',
  },
  {
    es: 'Dentro de la catedral se guarda la Cámara Santa, Patrimonio de la Humanidad,',
    en: 'Inside the cathedral is the Holy Chamber, a World Heritage Site,',
    fr: 'Dans la cathédrale se trouve la Chambre sainte, inscrite au patrimoine mondial,',
    de: 'In der Kathedrale befindet sich die Heilige Kammer, ein Weltkulturerbe,',
    it: '',
    pt: '',
  },
  {
    es: 'con la Cruz de los Ángeles y la Cruz de la Victoria, el símbolo de Asturias.',
    en: 'with the Cross of the Angels and the Victory Cross, the symbol of Asturias.',
    fr: 'avec la Croix des Anges et la Croix de la Victoire, le symbole des Asturies.',
    de: 'mit dem Engelskreuz und dem Siegeskreuz, dem Symbol Asturiens.',
    it: '',
    pt: '',
  },
  {
    es: 'Y si os gusta el arte, a pocos minutos de aquí tenéis el prerrománico asturiano:',
    en: 'And if you like art, just a few minutes from here you have Asturian pre-Romanesque:',
    fr: "Et si vous aimez l'art, à quelques minutes d'ici vous avez le préroman asturien :",
    de: 'Und wenn Sie Kunst mögen: Nur wenige Minuten von hier finden Sie die asturische Vorromanik:',
    it: '',
    pt: '',
  },
  {
    es: 'Santa María del Naranco, San Miguel de Lillo y Santullano.',
    en: 'Santa María del Naranco, San Miguel de Lillo and Santullano.',
    fr: 'Santa María del Naranco, San Miguel de Lillo et Santullano.',
    de: 'Santa María del Naranco, San Miguel de Lillo und Santullano.',
    it: '',
    pt: '',
  },
  {
    es: 'Son iglesias de hace más de mil cien años,',
    en: 'They are churches more than eleven hundred years old,',
    fr: 'Ce sont des églises de plus de mille cent ans,',
    de: 'Es sind Kirchen, die über elfhundert Jahre alt sind,',
    it: '',
    pt: '',
  },
  {
    es: 'un conjunto único en Europa.',
    en: 'a unique ensemble in Europe.',
    fr: 'un ensemble unique en Europe.',
    de: 'ein einzigartiges Ensemble in Europa.',
    it: '',
    pt: '',
  },
];

/** Pseudoaleatorio determinista (el fichero sale igual en cada ejecución). */
let seed = 20261204;
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const between = (a: number, b: number) => Math.round(a + rand() * (b - a));
const prefix = (text: string, fraction: number) => {
  const words = text.split(' ');
  return words.slice(0, Math.max(1, Math.round(words.length * fraction))).join(' ');
};

type Entry = Timeline['entries'][number];
const entries: Entry[] = [];
const caption = (atMs: number, c: Omit<CaptionEvent, 'v' | 'type' | 'sessionId' | 'emittedAtMs'>) =>
  entries.push({ atMs, message: { v: 1, type: 'caption', sessionId: SESSION_ID, emittedAtMs: atMs, ...c } });

interface Played {
  lang: TargetLang;
  srcEnd: number;
  start: number;
  end: number;
  durationMs: number;
}
const played: Played[] = [];
const queueEnd: Record<string, number> = {}; // el audio de cada idioma se encola: no se solapa
const speech: [number, number][] = [];

let t = 1500; // el guía empieza a hablar a los 1,5 s
SEGMENTS.forEach((seg, seq) => {
  const words = seg.es.split(' ').length;
  const srcStart = t;
  const srcEnd = t + Math.round((words / WORDS_PER_SEC) * 1000);
  speech.push([srcStart, srcEnd]);

  // Español: 2 parciales crecientes y el final al detectar el corte.
  for (const f of [0.35, 0.7]) {
    caption(srcStart + Math.round((srcEnd - srcStart) * f), {
      lang: 'es',
      seq,
      kind: 'partial',
      text: prefix(seg.es, f),
      srcStartMs: srcStart,
    });
  }
  caption(srcEnd + 300, { lang: 'es', seq, kind: 'final', text: seg.es, srcStartMs: srcStart, srcEndMs: srcEnd });

  // Destinos: la traducción llega por trozos antes del final de la frase (Soniox one_way).
  for (const lang of TARGETS) {
    const text = seg[lang];
    const nPartials = between(2, 4);
    for (let p = 1; p <= nPartials; p++) {
      const f = p / (nPartials + 1);
      caption(srcStart + Math.round((srcEnd - srcStart) * (0.45 + f * 0.6)), {
        lang,
        seq,
        kind: 'partial',
        text: prefix(text, f),
        srcStartMs: srcStart,
      });
    }
    const speed = lang === 'de' && seq % 2 === 1 ? 1.1 : seq % 3 === 2 ? 1.05 : 1;
    const durationMs = Math.round((text.length * MS_PER_CHAR[lang]) / speed);
    const plannedStartMs = Math.max(srcEnd + between(1700, 2300), (queueEnd[lang] ?? 0) + 40);
    queueEnd[lang] = plannedStartMs + durationMs;
    caption(srcEnd + between(700, 1100), {
      lang,
      seq,
      kind: 'final',
      text,
      srcStartMs: srcStart,
      srcEndMs: srcEnd,
      audio: { plannedStartMs, durationMs, speed, skipped: false },
    });
    played.push({ lang, srcEnd, start: plannedStartMs, end: plannedStartMs + durationMs, durationMs });
  }
  t = srcEnd + PAUSE_MS + between(0, 250);
});

const lastAudioEnd = Math.max(...played.map((p) => p.end));
const durationMs = Math.ceil((lastAudioEnd + 2500) / 1000) * 1000;
const speakingStart = speech[0]?.[0] ?? 0;

// status a 1 Hz
const listenersAt = (target: number, atMs: number) => Math.min(target, Math.floor(atMs / 3000));
const pct = (xs: number[], p: number) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? 0;
};
for (let at = 0; at <= durationMs; at += 1000) {
  const state: StatusEvent['state'] = at >= durationMs ? 'ended' : at >= durationMs - 1000 ? 'ending' : 'live';
  const speaking = speech.some(([a, b]) => at >= a && at <= b);
  const langs: StatusEvent['langs'] = {};
  let ttsMs = 0;
  for (const lang of TARGETS) {
    const mine = played.filter((p) => p.lang === lang);
    const started = mine.filter((p) => p.start <= at);
    const lags = started.map((p) => p.start - p.srcEnd);
    const queueMs = mine
      .filter((p) => p.end > at && p.start - 2000 <= at)
      .reduce((s, p) => s + (p.end - Math.max(at, p.start)), 0);
    ttsMs += mine.filter((p) => p.start - 1500 <= at).reduce((s, p) => s + p.durationMs, 0);
    const speed = started.length ? 1 + (lang === 'de' ? 0.05 : 0) : 1;
    langs[lang] = {
      listeners: listenersAt({ en: 4, fr: 3, de: 2, it: 0, pt: 0 }[lang], at),
      ttsActive: true,
      mode: 'normal',
      lagMs: lags.at(-1) ?? 0,
      lagP50Ms: pct(lags, 50),
      lagP95Ms: pct(lags, 95),
      queueMs,
      speed,
      speaking: queueMs > 0,
    };
  }
  const liveMs = Math.max(0, at - speakingStart);
  const costUsd =
    (4 * PRICING.sonioxSttUsdPerStreamHour * liveMs) / 3_600_000 +
    (PRICING.sonioxTtsUsdPerAudioHour * ttsMs) / 3_600_000;
  const message: StatusEvent = {
    v: 1,
    type: 'status',
    sessionId: SESSION_ID,
    atMs: at,
    state,
    ...(state === 'ended' && { endedReason: 'guide_ended' }),
    guide: { connected: state !== 'ended', micPublished: state === 'live' && at >= 1000, speaking },
    sourceListeners: listenersAt(2, at),
    langs,
    alert: 'none',
    elapsedSec: Math.floor(at / 1000),
    speakingSec: Math.floor(speech.reduce((s, [a, b]) => s + Math.max(0, Math.min(b, at) - a), 0) / 1000),
    costUsd: Math.round(costUsd * 1e6) / 1e6,
    flagsTotal: 0,
  };
  entries.push({ atMs: at, message });
}

entries.sort((a, b) => a.atMs - b.atMs || (a.message.type === 'status' ? -1 : 1));

const timeline = TimelineSchema.parse({
  v: 1,
  name: 'demo-catedral',
  durationMs,
  langs: ['es', ...TARGETS],
  recordedAt: '2026-11-28T20:00:00.000Z',
  source: 'handwritten',
  audio: {},
  entries,
});

const out = fileURLToPath(new URL('../../../fixtures/captions/demo-catedral.json', import.meta.url));
writeFileSync(out, `${JSON.stringify(timeline, null, 2)}\n`);
const finals = entries.filter((e) => e.message.type === 'caption' && e.message.kind === 'final').length;
console.log(
  `demo-catedral: ${entries.length} eventos, ${finals} finales, ${durationMs / 1000} s, idiomas ${timeline.langs.map((l) => LANG_META[l].endonym).join(', ')}`,
);
