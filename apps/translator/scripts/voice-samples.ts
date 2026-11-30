// Muestras de voz para elegir la del TTS (plan B §B14). Sintetiza el texto de la demo (BRIEFING §10.5) traducido a
// en, fr y de con varias voces compartidas de `tts-rt-v2` y escribe fixtures/audio/voices/<voz>-<lang>.wav + index.md.
// Uso: SONIOX_API_KEY=… pnpm --filter @radioguia/translator voice-samples -- [--voices Adrian,Daniel,…] [--langs en,fr,de]
//      [--out ../../fixtures/audio/voices]
// Las voces se eligen por nombre (campo `voice`); cada voz habla todos los idiomas. La lista completa está en la consola
// de Soniox (Text-to-speech > Voices) y en `GET /v1/tts/models` de su API.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { TargetLang } from '@radioguia/contracts';
import { loadConfig } from '../src/config';
import { SONIOX_TTS_SAMPLE_RATE, SonioxTtsEngine } from '../src/engines/soniox/tts';

/** Voces candidatas por defecto: las que nombran la documentación de Soniox y sus integraciones. */
export const DEFAULT_VOICES = ['Adrian', 'Daniel', 'Emma', 'Grace', 'Nina', 'Bryce'];

/** Texto de la demo (BRIEFING §10.5) traducido. */
export const DEMO_TEXT: Record<'en' | 'fr' | 'de', string> = {
  en: 'Welcome to the Cathedral of San Salvador in Oviedo. We are in the heart of the old town, at the end of the Camino Primitivo, the first Way of Saint James, the route King Alfonso II the Chaste walked in the ninth century. Inside the cathedral is the Holy Chamber, a World Heritage Site, with the Cross of the Angels and the Victory Cross, the symbol of Asturias.',
  fr: "Bienvenue à la cathédrale San Salvador d'Oviedo. Nous sommes au cœur de la vieille ville, au bout du Camino Primitivo, le premier chemin de Saint-Jacques, celui qu'a parcouru le roi Alphonse II le Chaste au IXe siècle. Dans la cathédrale se trouve la Chambre sainte, inscrite au patrimoine mondial, avec la Croix des Anges et la Croix de la Victoire, le symbole des Asturies.",
  de: 'Willkommen in der Kathedrale San Salvador in Oviedo. Wir sind im Herzen der Altstadt, am Ende des Camino Primitivo, des ersten Jakobswegs, den König Alfons II. der Keusche im 9. Jahrhundert gegangen ist. In der Kathedrale befindet sich die Heilige Kammer, ein Weltkulturerbe, mit dem Engelskreuz und dem Siegeskreuz, dem Symbol Asturiens.',
};

/** WAV PCM s16le mono. */
export function wav(samples: Int16Array, sampleRate: number): Buffer {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

async function main() {
  const { values } = parseArgs({
    options: {
      voices: { type: 'string', default: DEFAULT_VOICES.join(',') },
      langs: { type: 'string', default: 'en,fr,de' },
      out: { type: 'string', default: resolve(import.meta.dirname, '../../../fixtures/audio/voices') },
    },
  });
  const cfg = loadConfig();
  if (!cfg.soniox.apiKey) {
    console.error('Falta SONIOX_API_KEY (no va en el repo). Ver docs/plans/BLOCKERS.md, B14.');
    process.exit(2);
  }
  const voices = values.voices
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const langs = values.langs.split(',').map((l) => l.trim()) as (keyof typeof DEMO_TEXT & TargetLang)[];
  mkdirSync(values.out, { recursive: true });
  const tts = new SonioxTtsEngine({
    apiKey: cfg.soniox.apiKey,
    wsUrl: cfg.soniox.ttsWsUrl,
    model: cfg.soniox.ttsModel,
    sessionId: 'voicesamples',
  });
  const rows: string[] = [];
  for (const voice of voices) {
    const cells: string[] = [];
    for (const lang of langs) {
      const file = `${voice}-${lang}.wav`;
      try {
        const chunks: Int16Array[] = [];
        for await (const c of tts.synthesize(DEMO_TEXT[lang], { lang, voice, speed: 1 })) chunks.push(c);
        const all = new Int16Array(chunks.reduce((n, c) => n + c.length, 0));
        let o = 0;
        for (const c of chunks) {
          all.set(c, o);
          o += c.length;
        }
        writeFileSync(join(values.out, file), wav(all, SONIOX_TTS_SAMPLE_RATE));
        cells.push(`[${lang}](./${file}) ${(all.length / SONIOX_TTS_SAMPLE_RATE).toFixed(1)} s`);
        console.log(`✓ ${file}`);
      } catch (e) {
        cells.push(`${lang}: error`);
        console.error(`✗ ${file}: ${(e as Error).message}`);
      }
    }
    rows.push(`| ${voice} | ${cells.join(' · ')} |`);
  }
  tts.close();
  writeFileSync(
    join(values.out, 'index.md'),
    [
      '# Muestras de voz (B14)',
      '',
      `Modelo \`${cfg.soniox.ttsModel}\`, velocidad 1, texto de la demo (BRIEFING §10.5). Generado con`,
      '`pnpm --filter @radioguia/translator voice-samples`.',
      '',
      '| Voz | Muestras |',
      '| --- | --- |',
      ...rows,
      '',
      'Elegida: _pendiente (la eligen los humanos; se fija en `DEFAULT_TTS_VOICE` y en docs/DECISIONS.md)_.',
      '',
    ].join('\n'),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) await main();
