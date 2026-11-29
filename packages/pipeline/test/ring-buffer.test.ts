import { describe, expect, it } from 'vitest';
import { SeqRing } from '../src/ring-buffer';

const item = (seq: number, text = `s${seq}`) => ({ seq, text });

describe('SeqRing (backfill)', () => {
  it('guarda los últimos N y devuelve los posteriores a sinceSeq en orden', () => {
    const r = new SeqRing<ReturnType<typeof item>>(50);
    for (let i = 0; i < 60; i++) r.push(item(i));
    expect(r.size).toBe(50);
    expect(r.lastSeq).toBe(59);
    expect(r.since(-1).map((x) => x.seq)).toEqual(Array.from({ length: 50 }, (_, i) => i + 10));
    expect(r.since(54).map((x) => x.seq)).toEqual([55, 56, 57, 58, 59]);
    expect(r.since(59)).toEqual([]);
    expect(r.since(-1, 3).map((x) => x.seq)).toEqual([57, 58, 59]);
  });

  it('ordena por seq aunque lleguen desordenados y no duplica un seq repetido', () => {
    const r = new SeqRing<ReturnType<typeof item>>(3);
    r.push(item(2));
    r.push(item(0));
    r.push(item(1));
    r.push(item(1, 'otra'));
    expect(r.since(-1)).toEqual([item(0), item(1, 'otra'), item(2)]);
    r.push(item(5));
    expect(r.since(-1).map((x) => x.seq)).toEqual([1, 2, 5]);
  });

  it('vacío y capacidad no válida', () => {
    const r = new SeqRing<ReturnType<typeof item>>(5);
    expect(r.lastSeq).toBe(-1);
    expect(r.since(-1)).toEqual([]);
    expect(() => new SeqRing(0)).toThrow();
  });
});
