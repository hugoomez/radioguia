// Motor Soniox STT + traducción (BRIEFING §8.1–§8.3, §8.7) con WebSocket propio (`ws`) en vez de @soniox/node:
// necesitamos la clave en la cabecera, keepalive mientras el guía está en pausa y el cierre con trama vacía, y
// poder probarlo todo sin clave contra un servidor falso. Un flujo por idioma: `es` (solo transcripción) y destinos.
import { appendFileSync, mkdirSync } from 'node:fs';
import { endianness } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import type { EngineError, SttStreamConfig, SttTokens, SttTranslateEngine, SttTranslateStream } from '../types';
import { buildStartConfig, MAX_ENDPOINT_DELAY_MS, SonioxParser, type SonioxStartConfig } from './protocol';

export const SONIOX_KEEPALIVE_MS = 5000;
const CONNECT_TIMEOUT_MS = 8000;
const CLOSE_TIMEOUT_MS = 3000;

export interface SonioxSttOptions {
  apiKey: string;
  wsUrl: string;
  model: string;
  sessionId: string;
  maxEndpointDelayMs?: number;
  endpointLatencyLevel?: number;
  endpointSensitivity?: number;
  /** Cada cuánto, sin audio enviado, se manda `{"type":"keepalive"}` (idle timeout de Soniox: 20 s). */
  keepaliveMs?: number;
  /** Directorio donde grabar las respuestas en .jsonl (`SONIOX_RECORD=1`); nunca audio. */
  recordDir?: string | undefined;
  /** Retraso de cada token original final: recepción − (inicio del flujo + end_ms). Para `rg_stt_token_latency_ms`. */
  onTokenLatency?: (stream: string, ms: number) => void;
  now?: () => number;
  /** Para tests: otra implementación compatible con `ws`. */
  WebSocketImpl?: typeof WebSocket;
}

type Listener<T> = (v: T) => void;

class SonioxSttStream implements SttTranslateStream {
  private readonly tokenCbs: Listener<SttTokens>[] = [];
  private readonly errorCbs: Listener<EngineError>[] = [];
  private readonly parser = new SonioxParser();
  private paused = false;
  private closing = false;
  private finished = false;
  private lastSentAt: number;
  private firstAudioAt: number | null = null;
  private sentMs = 0;
  private readonly timer: NodeJS.Timeout;
  private finishedWaiters: (() => void)[] = [];
  private readonly name: string;
  /** Eventos que llegan antes de que haya oyentes (p. ej. en el mismo tick que la conexión). */
  private pendingTokens: SttTokens[] = [];
  private pendingErrors: EngineError[] = [];

  constructor(
    private readonly ws: WebSocket,
    private readonly opts: SonioxSttOptions,
    private readonly start: SonioxStartConfig,
    early: readonly string[] = [],
  ) {
    this.name = start.translation?.target_language ?? 'es';
    const now = opts.now ?? Date.now;
    this.lastSentAt = now();
    this.timer = setInterval(
      () => this.keepalive(),
      Math.max(250, Math.floor((opts.keepaliveMs ?? SONIOX_KEEPALIVE_MS) / 2)),
    );
    this.timer.unref();
    ws.on('message', (data, isBinary) => {
      if (!isBinary) this.onMessage(data.toString());
    });
    ws.on('close', (code, reason) => this.onClose(code, reason.toString()));
    ws.on('error', (err) =>
      this.emitError({ engine: 'soniox', code: 'ws_error', message: err.message, retryable: true }),
    );
    for (const raw of early) this.onMessage(raw);
  }

  on(ev: 'tokens', cb: (t: SttTokens) => void): void;
  on(ev: 'error', cb: (e: EngineError) => void): void;
  on(ev: 'tokens' | 'error', cb: Listener<SttTokens> | Listener<EngineError>): void {
    if (ev === 'tokens') {
      this.tokenCbs.push(cb as Listener<SttTokens>);
      for (const t of this.pendingTokens.splice(0)) (cb as Listener<SttTokens>)(t);
    } else {
      this.errorCbs.push(cb as Listener<EngineError>);
      for (const e of this.pendingErrors.splice(0)) (cb as Listener<EngineError>)(e);
    }
  }

  write(pcm16k: Int16Array): void {
    if (this.paused || this.closing || this.ws.readyState !== WebSocket.OPEN) return;
    const now = (this.opts.now ?? Date.now)();
    // Tras un hueco sin audio (micro silenciado) el origen del reloj del flujo se desplaza con él.
    if (this.firstAudioAt === null || Math.abs(now - (this.firstAudioAt + this.sentMs)) > 400)
      this.firstAudioAt = now - this.sentMs;
    this.sentMs += pcm16k.length / 16;
    this.lastSentAt = now;
    this.ws.send(toPcmS16le(pcm16k), { binary: true });
  }

  /** Deja de enviar audio y pide a Soniox que cierre lo pendiente; el keepalive mantiene vivo el flujo. */
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.sendJson({ type: 'finalize' });
  }

  resume(): void {
    this.paused = false;
  }

  /** Fin de audio: trama de texto vacía y espera a `finished` (o al cierre) para no perder las últimas respuestas. */
  async close(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    clearInterval(this.timer);
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send('');
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, CLOSE_TIMEOUT_MS);
        this.finishedWaiters.push(() => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) this.ws.close();
  }

  private keepalive(): void {
    if (this.closing || this.ws.readyState !== WebSocket.OPEN) return;
    const now = (this.opts.now ?? Date.now)();
    if (now - this.lastSentAt >= (this.opts.keepaliveMs ?? SONIOX_KEEPALIVE_MS)) {
      this.sendJson({ type: 'keepalive' });
      this.lastSentAt = now;
    }
  }

  private sendJson(msg: object): void {
    if (this.ws.readyState !== WebSocket.OPEN || this.closing) return;
    this.ws.send(JSON.stringify(msg));
    this.lastSentAt = (this.opts.now ?? Date.now)();
  }

  private onMessage(raw: string): void {
    if (this.opts.recordDir) record(this.opts.recordDir, this.start.client_reference_id, raw);
    const ev = this.parser.parse(raw);
    if (ev.kind === 'error') {
      this.emitError(ev.error);
      return;
    }
    if (ev.kind !== 'tokens') return;
    const t = ev.tokens;
    if (this.opts.onTokenLatency && this.firstAudioAt !== null) {
      const now = (this.opts.now ?? Date.now)();
      for (const tok of t.original) {
        if (tok.isFinal) this.opts.onTokenLatency(this.name, Math.max(0, now - (this.firstAudioAt + tok.endMs)));
      }
    }
    if (t.original.length > 0 || t.translation.length > 0 || t.endpoint) {
      if (this.tokenCbs.length === 0) this.pendingTokens.push(t);
      for (const cb of this.tokenCbs) cb(t);
    }
    if (ev.finished) this.markFinished();
  }

  private onClose(code: number, reason: string): void {
    clearInterval(this.timer);
    const expected = this.closing || this.finished;
    this.markFinished();
    if (!expected) {
      this.emitError({
        engine: 'soniox',
        code: 'closed',
        message: `WebSocket cerrado (${code}${reason ? `: ${reason}` : ''})`,
        retryable: true,
      });
    }
  }

  private markFinished(): void {
    this.finished = true;
    for (const w of this.finishedWaiters.splice(0)) w();
  }

  private emitError(e: EngineError): void {
    if (this.errorCbs.length === 0) this.pendingErrors.push(e);
    for (const cb of this.errorCbs) cb(e);
  }
}

/** Int16Array → bytes pcm_s16le (Node en x64/arm ya es little-endian; si no, se intercambian). */
export function toPcmS16le(pcm: Int16Array): Buffer {
  const buf = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  if (endianness() === 'LE') return buf;
  const copy = Buffer.from(buf);
  copy.swap16();
  return copy;
}

function record(dir: string, ref: string, raw: string): void {
  try {
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, `${ref}.jsonl`), `${raw.replace(/\n/g, ' ')}\n`);
  } catch {
    // grabar es opcional
  }
}

export class SonioxSttEngine implements SttTranslateEngine {
  readonly name = 'soniox';

  constructor(private readonly opts: SonioxSttOptions) {}

  startConfig(cfg: SttStreamConfig): SonioxStartConfig {
    return buildStartConfig({
      model: this.opts.model,
      sessionId: this.opts.sessionId,
      targetLang: cfg.targetLang,
      tourContext: cfg.context,
      glossary: cfg.glossary,
      maxEndpointDelayMs: this.opts.maxEndpointDelayMs ?? MAX_ENDPOINT_DELAY_MS,
      ...(this.opts.endpointLatencyLevel === undefined ? {} : { endpointLatencyLevel: this.opts.endpointLatencyLevel }),
      ...(this.opts.endpointSensitivity === undefined ? {} : { endpointSensitivity: this.opts.endpointSensitivity }),
    });
  }

  async open(cfg: SttStreamConfig): Promise<SttTranslateStream> {
    const Impl = this.opts.WebSocketImpl ?? WebSocket;
    const ws = new Impl(this.opts.wsUrl, { headers: { Authorization: `Bearer ${this.opts.apiKey}` } });
    // Lo que llegue antes de crear el flujo se guarda y se le entrega después.
    const early: string[] = [];
    const onEarly = (data: WebSocket.RawData, isBinary: boolean) => {
      if (!isBinary) early.push(data.toString());
    };
    ws.on('message', onEarly);
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => {
        ws.terminate();
        reject(new Error('Soniox: tiempo agotado al conectar'));
      }, CONNECT_TIMEOUT_MS);
      ws.once('open', () => {
        clearTimeout(t);
        resolve();
      });
      ws.once('error', (err) => {
        clearTimeout(t);
        reject(err);
      });
    });
    const start = this.startConfig(cfg);
    ws.off('message', onEarly);
    const stream = new SonioxSttStream(ws, this.opts, start, early);
    ws.send(JSON.stringify(start));
    return stream;
  }
}
