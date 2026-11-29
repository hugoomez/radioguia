// Subtítulos por idioma (plan A09 §5): los parciales reemplazan al anterior con el mismo `seq`; los finales se
// fijan y no vuelven a cambiar; historial de los 50 últimos finales. `atMs` en reloj LOCAL (offset del worker).
import type { CaptionEvent, Lang } from '@radioguia/contracts';
import type { CaptionLine } from '../api';

export const HISTORY_MAX = 50;

interface LangBook {
  finals: Map<number, CaptionLine>;
  partial: CaptionLine | null;
  lastFinalSeq: number;
}

export class CaptionsStore {
  private books = new Map<Lang, LangBook>();

  /** `offsetMs` = reloj del worker − reloj local (A12; 0 hasta que haya sincronía). */
  constructor(private offsetMs = 0) {}

  setOffset(offsetMs: number): void {
    this.offsetMs = offsetMs;
  }

  private book(lang: Lang): LangBook {
    let b = this.books.get(lang);
    if (!b) {
      b = { finals: new Map(), partial: null, lastFinalSeq: -1 };
      this.books.set(lang, b);
    }
    return b;
  }

  toLine(msg: CaptionEvent): CaptionLine {
    return {
      lang: msg.lang,
      seq: msg.seq,
      text: msg.text,
      kind: msg.kind,
      skipped: msg.audio?.skipped ?? false,
      atMs: msg.emittedAtMs - this.offsetMs,
    };
  }

  /** Aplica un subtítulo. Devuelve `true` si cambia algo visible. */
  apply(msg: CaptionEvent): boolean {
    const b = this.book(msg.lang);
    if (msg.kind === 'final') {
      if (b.finals.has(msg.seq)) return false;
      b.finals.set(msg.seq, this.toLine(msg));
      if (msg.seq > b.lastFinalSeq) b.lastFinalSeq = msg.seq;
      if (b.partial && b.partial.seq <= msg.seq) b.partial = null;
      if (b.finals.size > HISTORY_MAX) {
        const keep = [...b.finals.keys()].sort((x, y) => x - y).slice(-HISTORY_MAX);
        b.finals = new Map(keep.map((k) => [k, b.finals.get(k) as CaptionLine]));
      }
      return true;
    }
    if (msg.seq <= b.lastFinalSeq) return false;
    if (b.partial && b.partial.seq > msg.seq) return false;
    b.partial = this.toLine(msg);
    return true;
  }

  /** Finales recibidos por *backfill* (A12): se añaden sin duplicar. */
  applyMany(msgs: CaptionEvent[]): boolean {
    let changed = false;
    for (const m of msgs) changed = this.apply(m) || changed;
    return changed;
  }

  history(lang: Lang): CaptionLine[] {
    const b = this.books.get(lang);
    if (!b) return [];
    return [...b.finals.values()].sort((x, y) => x.seq - y.seq);
  }

  /** Línea en curso: el parcial abierto o, si no hay, el último final. */
  current(lang: Lang): CaptionLine | null {
    const b = this.books.get(lang);
    if (!b) return null;
    if (b.partial) return b.partial;
    return b.finals.get(b.lastFinalSeq) ?? null;
  }

  lastFinalSeq(lang: Lang): number {
    return this.books.get(lang)?.lastFinalSeq ?? -1;
  }

  clear(): void {
    this.books.clear();
  }
}
