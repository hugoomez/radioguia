// Ring buffer de subtítulos finales por idioma (BRIEFING §8.1, §6.5): guarda los últimos N (50) para el RPC
// `rg.captions.backfill`. Se mantiene ordenado por `seq` aunque algún final llegue fuera de orden, y un `seq`
// repetido sustituye al anterior (un final no debería repetirse, pero así no se duplica).

export class SeqRing<T extends { seq: number }> {
  private items: T[] = [];

  constructor(readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error('capacidad no válida');
  }

  push(item: T): void {
    const at = this.items.findIndex((x) => x.seq >= item.seq);
    if (at === -1) this.items.push(item);
    else if (this.items[at]?.seq === item.seq) this.items[at] = item;
    else this.items.splice(at, 0, item);
    if (this.items.length > this.capacity) this.items.splice(0, this.items.length - this.capacity);
  }

  /** Los guardados con `seq > sinceSeq`, en orden (como mucho `limit`, los más recientes). */
  since(sinceSeq: number, limit = this.capacity): T[] {
    const out = this.items.filter((x) => x.seq > sinceSeq);
    return out.slice(Math.max(0, out.length - limit));
  }

  get size(): number {
    return this.items.length;
  }

  /** `seq` del último guardado (−1 si está vacío). */
  get lastSeq(): number {
    return this.items.at(-1)?.seq ?? -1;
  }
}
