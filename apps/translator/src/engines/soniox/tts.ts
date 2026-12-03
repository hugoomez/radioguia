// Motor Soniox TTS (BRIEFING §8.6; docs.soniox.com/api-reference/tts/websocket-api, leído el 29/11/2026).
// - Una conexión WebSocket por idioma, con la clave en `Authorization: Bearer`; se abre en `warm()` o al primer uso.
// - Un *stream* por segmento: mensaje de configuración con `stream_id` + un mensaje de texto con `text_end: true`.
// - El audio llega en JSON (`audio` en base64) hasta `audio_end`, y luego `terminated`. Salida pcm_s16le 24 kHz mono.
// - Cancelar: `{ stream_id, cancel: true }`. Entre streams, `{ keep_alive: true }` cada 20 s (la conexión se cierra
//   a los ~40 s sin mensajes). Máximo 5 streams por conexión.
import type { Lang } from '@radioguia/contracts';
import WebSocket from 'ws';
import { S16leDecoder } from '../../audio/resample';
import type { TtsEngine, TtsOptions } from '../types';
import { engineErrorFrom } from './protocol';

export const SONIOX_TTS_SAMPLE_RATE = 24000;
export const SONIOX_TTS_SPEED = { min: 0.7, max: 1.3 } as const;
const KEEPALIVE_MS = 20_000;
const CONNECT_TIMEOUT_MS = 8000;
/** Si no llega nada de un stream en este tiempo, se da por fallido (el TTS real tarda ~0,1–0,3 s en empezar). */
const STREAM_STALL_MS = 8000;

export interface SonioxTtsOptions {
  apiKey: string;
  wsUrl: string;
  model: string;
  sessionId: string;
  WebSocketImpl?: typeof WebSocket;
  keepaliveMs?: number;
  stallMs?: number;
}

export class SonioxTtsError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'SonioxTtsError';
  }
}

type StreamEvent = { bytes: Buffer } | { end: true } | { error: SonioxTtsError };

interface ActiveStream {
  push(ev: StreamEvent): void;
}

/** Una conexión por idioma; enruta los mensajes por `stream_id`. */
class TtsConnection {
  private readonly streams = new Map<string, ActiveStream>();
  private keepalive: NodeJS.Timeout | null = null;
  private lastSentAt = Date.now();

  constructor(
    readonly ws: WebSocket,
    private readonly keepaliveMs: number,
    private readonly onDead: () => void,
  ) {
    ws.on('message', (data, isBinary) => {
      if (!isBinary) this.onMessage(data.toString());
    });
    ws.on('close', () => this.die(new SonioxTtsError('closed', 'Conexión TTS cerrada', true)));
    ws.on('error', (err) => this.die(new SonioxTtsError('ws_error', err.message, true)));
    this.keepalive = setInterval(
      () => {
        if (this.streams.size === 0 && Date.now() - this.lastSentAt >= this.keepaliveMs)
          this.send({ keep_alive: true });
      },
      Math.max(250, Math.floor(keepaliveMs / 2)),
    );
    this.keepalive.unref();
  }

  get open(): boolean {
    return this.ws.readyState === WebSocket.OPEN;
  }

  get active(): number {
    return this.streams.size;
  }

  send(msg: object): void {
    if (!this.open) return;
    this.ws.send(JSON.stringify(msg));
    this.lastSentAt = Date.now();
  }

  register(id: string, s: ActiveStream): void {
    this.streams.set(id, s);
  }

  unregister(id: string): void {
    this.streams.delete(id);
  }

  close(): void {
    if (this.keepalive) clearInterval(this.keepalive);
    this.keepalive = null;
    if (this.open) this.ws.close();
  }

  private die(err: SonioxTtsError): void {
    if (this.keepalive) clearInterval(this.keepalive);
    this.keepalive = null;
    for (const s of this.streams.values()) s.push({ error: err });
    this.streams.clear();
    this.onDead();
  }

  private onMessage(raw: string): void {
    let msg: {
      stream_id?: string;
      audio?: string;
      audio_end?: boolean;
      terminated?: boolean;
      error_code?: number;
      error_type?: string;
      error_message?: string;
    };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const s = msg.stream_id ? this.streams.get(msg.stream_id) : undefined;
    if (!s) return;
    if (msg.error_code !== undefined || msg.error_type !== undefined) {
      const e = engineErrorFrom(msg.error_code, msg.error_type, msg.error_message ?? '');
      s.push({ error: new SonioxTtsError(e.code, e.message, e.retryable) });
      return;
    }
    if (msg.audio) s.push({ bytes: Buffer.from(msg.audio, 'base64') });
    if (msg.terminated) s.push({ end: true });
  }
}

/**
 * Síntesis simultáneas de TODO el proceso (todas las sesiones e idiomas). Soniox limita las de la organización y por
 * encima responde `limit_exceeded`: el idioma se quedaba sin voz (3/12, francés con 4 idiomas y 2 en vuelo cada uno).
 * Con el tope, la siguiente espera su turno en vez de fallar. Ajustable con `SONIOX_TTS_MAX_CONCURRENT`.
 */
export const DEFAULT_TTS_MAX_CONCURRENT = 4;
class Slots {
  private free: number;
  private readonly waiting: (() => void)[] = [];
  constructor(private max: number) {
    this.free = max;
  }
  setMax(n: number): void {
    this.free += n - this.max;
    this.max = n;
    this.wakeNext();
  }
  get inUse(): number {
    return this.max - this.free;
  }
  async acquire(signal?: AbortSignal): Promise<(() => void) | null> {
    if (this.free <= 0) {
      const got = await new Promise<boolean>((resolve) => {
        const go = () => {
          signal?.removeEventListener('abort', stop);
          resolve(true);
        };
        const stop = () => {
          const i = this.waiting.indexOf(go);
          if (i >= 0) this.waiting.splice(i, 1);
          resolve(false);
        };
        this.waiting.push(go);
        signal?.addEventListener('abort', stop, { once: true });
      });
      if (!got) return null;
    } else this.free -= 1;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.free += 1;
      this.wakeNext();
    };
  }
  private wakeNext(): void {
    while (this.free > 0 && this.waiting.length > 0) {
      this.free -= 1;
      this.waiting.shift()?.();
    }
  }
}
export const ttsSlots = new Slots(DEFAULT_TTS_MAX_CONCURRENT);

export function clampSpeed(speed: number): number {
  return Math.min(SONIOX_TTS_SPEED.max, Math.max(SONIOX_TTS_SPEED.min, speed));
}

export class SonioxTtsEngine implements TtsEngine {
  readonly name = 'soniox';
  readonly sampleRate = SONIOX_TTS_SAMPLE_RATE;
  private readonly conns = new Map<Lang, Promise<TtsConnection>>();
  private counter = 0;

  constructor(private readonly opts: SonioxTtsOptions) {}

  /** Abre (o reutiliza) la conexión del idioma. Usado por `prewarm` en modo demo y por la sonda de recuperación. */
  async warm(lang: Lang): Promise<void> {
    await this.connection(lang);
  }

  close(): void {
    for (const p of this.conns.values()) void p.then((c) => c.close()).catch(() => undefined);
    this.conns.clear();
  }

  private connection(lang: Lang): Promise<TtsConnection> {
    const existing = this.conns.get(lang);
    if (existing) return existing;
    const p = this.connect(lang);
    this.conns.set(lang, p);
    p.catch(() => this.conns.delete(lang));
    return p;
  }

  private async connect(lang: Lang): Promise<TtsConnection> {
    const Impl = this.opts.WebSocketImpl ?? WebSocket;
    const ws = new Impl(this.opts.wsUrl, { headers: { Authorization: `Bearer ${this.opts.apiKey}` } });
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => {
        ws.terminate();
        reject(new SonioxTtsError('connect_timeout', 'Soniox TTS: tiempo agotado al conectar', true));
      }, CONNECT_TIMEOUT_MS);
      ws.once('open', () => {
        clearTimeout(t);
        resolve();
      });
      ws.once('error', (err) => {
        clearTimeout(t);
        reject(new SonioxTtsError('connect_failed', err.message, true));
      });
    });
    const conn: TtsConnection = new TtsConnection(ws, this.opts.keepaliveMs ?? KEEPALIVE_MS, () => {
      if (this.conns.get(lang)) this.conns.delete(lang);
    });
    return conn;
  }

  async *synthesize(text: string, opts: TtsOptions): AsyncIterable<Int16Array> {
    if (!text.trim() || opts.signal?.aborted) return;
    const release = await ttsSlots.acquire(opts.signal);
    if (!release) return;
    try {
      yield* this.run(text, opts);
    } finally {
      release();
    }
  }

  private async *run(text: string, opts: TtsOptions): AsyncIterable<Int16Array> {
    const conn = await this.connection(opts.lang);
    // Si se abortó mientras se abría la conexión, el evento `abort` ya pasó y no llegaría nunca: no se abre stream.
    if (opts.signal?.aborted) return;
    if (!conn.open) {
      this.conns.delete(opts.lang);
      throw new SonioxTtsError('closed', 'Conexión TTS cerrada', true);
    }
    this.counter += 1;
    const streamId = `rg_${this.opts.sessionId}_${opts.lang}_${this.counter}`;
    const events: StreamEvent[] = [];
    let wake: (() => void) | null = null;
    conn.register(streamId, {
      push(ev) {
        events.push(ev);
        wake?.();
      },
    });
    const onAbort = () => {
      conn.send({ stream_id: streamId, cancel: true });
      events.push({ end: true });
      wake?.();
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    const decoder = new S16leDecoder();
    try {
      conn.send({
        model: this.opts.model,
        language: opts.lang,
        voice: opts.voice,
        audio_format: 'pcm_s16le',
        sample_rate: SONIOX_TTS_SAMPLE_RATE,
        speed: clampSpeed(opts.speed),
        stream_id: streamId,
        client_reference_id: `rg_${this.opts.sessionId}_${opts.lang}`,
      });
      conn.send({ text, text_end: true, stream_id: streamId });
      for (;;) {
        if (events.length === 0) {
          const stalled = await new Promise<boolean>((resolve) => {
            const t = setTimeout(() => resolve(true), this.opts.stallMs ?? STREAM_STALL_MS);
            wake = () => {
              clearTimeout(t);
              resolve(false);
            };
          });
          wake = null;
          if (stalled && events.length === 0) {
            conn.send({ stream_id: streamId, cancel: true });
            throw new SonioxTtsError('stalled', 'Soniox TTS no respondió a tiempo', true);
          }
          continue;
        }
        const ev = events.shift() as StreamEvent;
        if ('error' in ev) throw ev.error;
        if ('end' in ev) return;
        const pcm = decoder.decode(ev.bytes);
        if (pcm.length > 0) yield pcm;
      }
    } finally {
      opts.signal?.removeEventListener('abort', onAbort);
      conn.unregister(streamId);
    }
  }
}
