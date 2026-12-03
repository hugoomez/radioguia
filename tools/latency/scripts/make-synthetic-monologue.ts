// Monólogo sintético de ~3 min en español para el banco de retraso (plan B §B08.1), si no hay grabación humana.
// Soniox TTS (`tts-rt-v2`, voz `--voice`) → 24 kHz → 16 kHz mono → fixtures/audio/monologo-es-3min-sintetico.wav.
// El informe lo marca como **sintético** (más limpio que una voz real: resultado optimista).
// Uso: SONIOX_API_KEY=… pnpm --filter @radioguia/latency make:monologue [-- --voice Adrian --out <ruta>]
// Con `--script catedral`: el guion de la demo (BRIEFING §10.5, ≈ 45 s) → fixtures/audio/catedral-es-60s-sintetico.wav,
// para grabar el replay del plan B2 (B13) mientras no haya grabación humana.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AudioFrame, AudioResampler, AudioResamplerQuality, dispose } from '@livekit/rtc-node';
import { SONIOX_TTS_SAMPLE_RATE, SonioxTtsEngine } from '@radioguia/translator';
import { ROOT } from '../src/run';
import { concatPcm, encodeWav } from '../src/wav';

/** ~2 600 caracteres (≈ 3 min a 14 car/s): frases de longitud variada, con nombres del glosario, sin pausas largas. */
/** Guion de la demo (BRIEFING §10.5), en frases. */
export const CATEDRAL = [
  'Bienvenidos a la Catedral de San Salvador de Oviedo.',
  'Estamos en el corazón del casco antiguo, al final del Camino Primitivo, el primer Camino de Santiago, el que recorrió el rey Alfonso II el Casto en el siglo IX.',
  'Dentro de la catedral se guarda la Cámara Santa, Patrimonio de la Humanidad, con la Cruz de los Ángeles y la Cruz de la Victoria, el símbolo de Asturias.',
  'Y si os gusta el arte, a pocos minutos de aquí tenéis el prerrománico asturiano: Santa María del Naranco, San Miguel de Lillo y Santullano.',
  'Son iglesias de hace más de mil cien años, un conjunto único en Europa.',
];

export const MONOLOGUE = [
  'Bienvenidos a la Catedral de San Salvador de Oviedo, el corazón del casco antiguo y el final del Camino Primitivo, el primer Camino de Santiago, el que recorrió el rey Alfonso II el Casto en el siglo IX.',
  'Dentro de la catedral se guarda la Cámara Santa, declarada Patrimonio de la Humanidad, con la Cruz de los Ángeles y la Cruz de la Victoria, que hoy es el símbolo de Asturias, y también el Arca Santa y el Santo Sudario.',
  'Fijaos en la torre gótica: tiene más de ochenta metros y durante siglos fue la referencia de los peregrinos que bajaban del monte Naranco hacia la ciudad.',
  'A pocos minutos de aquí, en la ladera del Naranco, tenéis el prerrománico asturiano: Santa María del Naranco, que fue un palacio real de Ramiro I, y San Miguel de Lillo, con sus celosías de piedra y sus relieves de músicos.',
  'En la ciudad está también San Julián de los Prados, Santullano, la iglesia prerrománica más grande que se conserva, con pinturas murales de hace más de mil cien años.',
  'Son edificios únicos en Europa, construidos cuando el reino de Asturias era un pequeño territorio entre las montañas y el mar, y Oviedo, su capital.',
  'Si seguimos por la calle Uría llegamos al Teatro Campoamor, donde cada año se entregan los Premios Princesa de Asturias, y desde allí, bajando, al barrio de Cimadevilla y a la plaza de El Fontán, con su mercado.',
  'Leopoldo Alas, Clarín, convirtió esta ciudad en Vetusta, la capital de La Regenta, y todavía hoy se reconocen sus calles, sus soportales y sus campanas.',
  'Antes de entrar, una curiosidad: en el claustro hay una piedra con una cruz grabada que, según la tradición, marcaba el lugar donde los peregrinos dejaban sus bastones.',
  'Y otra más: la Cruz de la Victoria se asocia a Pelayo y a la batalla de Covadonga, aunque la cruz que veréis es una obra de orfebrería del siglo X, cubierta de oro y piedras preciosas.',
  'La catedral se empezó a construir en estilo gótico a finales del siglo XIII sobre la basílica que mandó levantar Alfonso II, y las obras duraron casi tres siglos, por eso conviven capillas de épocas muy distintas.',
  'Mirad el retablo mayor cuando entremos: es de principios del siglo XVI, está tallado en madera policromada y cuenta la vida de Cristo en escenas que se leen de abajo arriba, como un libro abierto.',
  'Muchos peregrinos decían que quien va a Santiago y no al Salvador visita al criado y deja al señor, y por eso el Camino Primitivo empieza aquí, en esta plaza, frente a la fachada.',
  'Ahora vamos a entrar por la puerta principal; mantened el volumen de la radioguía a vuestro gusto y, si os perdéis algo, los subtítulos siguen en vuestra pantalla.',
];

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    voice: { type: 'string', default: process.env.DEFAULT_TTS_VOICE || 'Adrian' },
    script: { type: 'string', default: 'monologo' },
    out: { type: 'string' },
    speed: { type: 'string', default: '1' },
  },
});

async function main(): Promise<void> {
  const apiKey = process.env.SONIOX_API_KEY;
  if (!apiKey) throw new Error('Falta SONIOX_API_KEY (BLOCKERS B04, issue #21). Sin clave no se puede generar.');
  const tts = new SonioxTtsEngine({
    apiKey,
    wsUrl: process.env.SONIOX_TTS_WS_URL ?? 'wss://tts-rt.soniox.com/tts-websocket',
    model: process.env.SONIOX_TTS_MODEL ?? 'tts-rt-v2',
    sessionId: 'synthmonolog',
  });
  const rs = new AudioResampler(SONIOX_TTS_SAMPLE_RATE, 16000, 1, AudioResamplerQuality.HIGH);
  const parts: Int16Array[] = [];
  const gap = new Int16Array(16000 * 0.25); // 250 ms entre frases (ninguna pausa > 1 s)
  const lines = values.script === 'catedral' ? CATEDRAL : MONOLOGUE;
  for (const [i, text] of lines.entries()) {
    for await (const chunk of tts.synthesize(text, { lang: 'es', voice: values.voice, speed: Number(values.speed) })) {
      for (const f of rs.push(new AudioFrame(chunk, SONIOX_TTS_SAMPLE_RATE, 1, chunk.length))) parts.push(f.data);
    }
    for (const f of rs.flush()) parts.push(f.data);
    parts.push(gap);
    console.log(`[monólogo] ${i + 1}/${lines.length}`);
  }
  tts.close();
  rs.close();
  const pcm = concatPcm(parts);
  const out = resolve(
    ROOT,
    values.out ??
      (values.script === 'catedral'
        ? 'fixtures/audio/catedral-es-60s-sintetico.wav'
        : 'fixtures/audio/monologo-es-3min-sintetico.wav'),
  );
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodeWav(pcm, 16000));
  console.log(`[monólogo] ${out}: ${(pcm.length / 16000).toFixed(1)} s, voz ${values.voice} (SINTÉTICO)`);
}

try {
  await main();
} catch (err) {
  console.error(`[monólogo] ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await dispose();
}
