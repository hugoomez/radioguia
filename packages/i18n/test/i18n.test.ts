import { describe, expect, it } from 'vitest';
import { LOCALES, MESSAGES, matchLocale, placeholders, t, translator } from '../src/index';

const esKeys = Object.keys(MESSAGES.es).sort();

describe('@radioguia/i18n', () => {
  it.each(LOCALES)('%s tiene exactamente las claves de es', (lang) => {
    expect(Object.keys(MESSAGES[lang]).sort()).toEqual(esKeys);
  });

  it.each(LOCALES)('%s no tiene cadenas vacías', (lang) => {
    const empty = Object.entries(MESSAGES[lang]).filter(([, v]) => !v.trim());
    expect(empty).toEqual([]);
  });

  it.each(LOCALES)('%s usa las mismas variables que es en cada texto', (lang) => {
    const wrong = esKeys.filter(
      (k) =>
        placeholders(MESSAGES[lang][k as keyof (typeof MESSAGES)['es']]).join() !==
        placeholders(MESSAGES.es[k as keyof (typeof MESSAGES)['es']]).join(),
    );
    expect(wrong).toEqual([]);
  });

  it('cubre los 17 estados del oyente (título y ayuda)', () => {
    const states = [
      'loading',
      'not_found',
      'scheduled',
      'ready',
      'connecting',
      'waiting_guide',
      'live',
      'audio_blocked',
      'reconnecting',
      'degraded',
      'captions_only',
      'paused',
      'ended',
      'full',
      'unsupported',
      'backgrounded',
      'offline',
    ];
    for (const s of states) {
      expect(esKeys).toContain(`state.${s}.title`);
      expect(esKeys).toContain(`state.${s}.body`);
    }
  });

  it('t traduce e interpola', () => {
    expect(t('fr', 'join.start')).toBe('Commencer l’écoute');
    expect(t('de', 'end.star', { n: 4 })).toBe('4 von 5 Sternen');
    expect(t('en', 'join.guide', { name: 'Lucía' })).toBe('with Lucía');
    expect(t('es', 'join.guide')).toBe('con {name}');
    expect(translator('it')('join.headphones')).toBe('Metti le cuffie');
  });

  it('matchLocale reconoce etiquetas BCP 47', () => {
    expect(matchLocale('fr-CA')).toBe('fr');
    expect(matchLocale('pt_BR')).toBe('pt');
    expect(matchLocale('ja-JP')).toBeNull();
    expect(matchLocale(undefined)).toBeNull();
  });
});
