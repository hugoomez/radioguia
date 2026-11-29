import { describe, expect, it } from 'vitest';
import { CaptionsStore, HISTORY_MAX } from '../src/livekit/captions-store';
import { caption } from './fakes';

describe('CaptionsStore', () => {
  it('los parciales reemplazan por seq y el final se fija', () => {
    const s = new CaptionsStore();
    s.apply(caption('en', 0, 'partial', 'Wel'));
    s.apply(caption('en', 0, 'partial', 'Welcome to'));
    expect(s.current('en')?.text).toBe('Welcome to');
    expect(s.history('en')).toEqual([]);
    s.apply(caption('en', 0, 'final', 'Welcome to the cathedral.'));
    expect(s.current('en')).toMatchObject({ kind: 'final', text: 'Welcome to the cathedral.' });
    expect(s.history('en').map((l) => l.seq)).toEqual([0]);
    // Un parcial atrasado del mismo seq no pisa el final; un final repetido no duplica.
    expect(s.apply(caption('en', 0, 'partial', 'Welcome'))).toBe(false);
    expect(s.apply(caption('en', 0, 'final', 'otra cosa'))).toBe(false);
    expect(s.current('en')?.text).toBe('Welcome to the cathedral.');
    s.apply(caption('en', 1, 'partial', 'This'));
    expect(s.current('en')).toMatchObject({ seq: 1, kind: 'partial' });
  });

  it('separa idiomas, guarda como mucho 50 finales y ordena por seq', () => {
    const s = new CaptionsStore();
    for (let i = 59; i >= 0; i--) s.apply(caption('fr', i, 'final', `f${i}`));
    s.apply(caption('de', 3, 'final', 'd3'));
    const h = s.history('fr');
    expect(h).toHaveLength(HISTORY_MAX);
    expect(h[0]?.seq).toBe(10);
    expect(h.at(-1)?.seq).toBe(59);
    expect(s.history('de')).toHaveLength(1);
    expect(s.lastFinalSeq('fr')).toBe(59);
    expect(s.lastFinalSeq('it')).toBe(-1);
  });

  it('applyMany (backfill) deduplica por seq y atMs usa el offset del reloj', () => {
    const s = new CaptionsStore(1000);
    s.apply(caption('en', 2, 'final', 'b'));
    s.applyMany([caption('en', 1, 'final', 'a'), caption('en', 2, 'final', 'b'), caption('en', 3, 'final', 'c')]);
    expect(s.history('en').map((l) => l.text)).toEqual(['a', 'b', 'c']);
    expect(s.history('en')[0]?.atMs).toBe(10_001 - 1000);
  });
});
