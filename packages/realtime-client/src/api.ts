// packages/realtime-client/src/api.ts  — CONGELADO (cambiar = PR contract/*)
import type { Lang, TargetLang, LangStatusSchema, StatusEventSchema,
  SessionSummarySchema, JoinInfoSchema } from '@radioguia/contracts';
import type { z } from 'zod';
type LangStatus = z.infer<typeof LangStatusSchema>;
type StatusEvent = z.infer<typeof StatusEventSchema>;
type SessionSummary = z.infer<typeof SessionSummarySchema>;
type JoinInfo = z.infer<typeof JoinInfoSchema>;

export interface CaptionLine {
  lang: Lang; seq: number; text: string; kind: 'partial' | 'final';
  skipped: boolean; atMs: number; // atMs en reloj LOCAL ya corregido con el offset
}
export interface UiError { code: string; message: string }

/* ---------- Oyente ---------- */
export type ListenerStatus =
  | 'loading' | 'not_found' | 'scheduled' | 'ready' | 'connecting' | 'waiting_guide' | 'live'
  | 'audio_blocked' | 'reconnecting' | 'degraded' | 'captions_only' | 'paused' | 'ended'
  | 'full' | 'unsupported' | 'backgrounded' | 'offline';
export interface ListenerState {
  status: ListenerStatus;
  lang: Lang;
  joinInfo: JoinInfo | null;
  current: CaptionLine | null;      // línea en curso (parcial o último final)
  history: CaptionLine[];           // finales del idioma actual, el más reciente al final, máx. 50
  langStatus: LangStatus | null;    // del idioma actual (null si 'es')
  session: StatusEvent | null;
  lagMs: number | null;
  audio: { playing: boolean; volume: number; originalBackground: boolean; usingOriginal: boolean };
  wakeLock: 'active' | 'unsupported' | 'denied' | 'released';
  reconnectAttempt: number;         // 0 si conectado
  error: UiError | null;
}
export interface ListenerActions {
  start(): Promise<void>;           // llamar DENTRO del gesto del usuario (desbloquea audio + wake lock)
  setLang(lang: Lang): Promise<void>;
  setVolume(v: number): void;       // 0..1
  setOriginalBackground(on: boolean): void;
  pauseLocal(): void;
  resumeLocal(): Promise<void>;     // también sirve para 'audio_blocked' y 'backgrounded'
  flag(reason: 'not_understood' | 'wrong_name'): void;
  leave(): Promise<void>;
}
export interface UseListenerSessionOptions { joinCode: string; initialLang?: Lang }

/* ---------- Guía ---------- */
export type GuideStatus =
  | 'idle' | 'preflight' | 'ready' | 'connecting' | 'live' | 'mic_muted' | 'paused'
  | 'reconnecting' | 'worker_down' | 'ending' | 'ended' | 'error';
export type PreflightCheckId = 'mic_permission' | 'mic_level' | 'livekit' | 'worker' | 'wake_lock';
export interface PreflightCheck { id: PreflightCheckId; state: 'pending' | 'ok' | 'warn' | 'fail'; detail?: string }
export interface GuideState {
  status: GuideStatus;
  checks: PreflightCheck[];
  micLevel: number;                 // 0..1, ~30 Hz
  micMuted: boolean;
  speaking: boolean;
  session: StatusEvent | null;
  sourceCaption: CaptionLine | null; // lo que el sistema entiende en español
  monitoringLang: TargetLang | null;
  elapsedSec: number;
  wakeLock: 'active' | 'unsupported' | 'denied' | 'released';
  error: UiError | null;
}
export interface GuideActions {
  runPreflight(): Promise<void>;    // abre sala (startSession), conecta, comprueba micro y worker
  goLive(): Promise<void>;          // publica guide-mic
  setMuted(muted: boolean): void;
  pause(): void; resume(): void;    // envían ControlCommand
  monitor(lang: TargetLang | null): void;
  end(): Promise<void>;
}
export interface UseGuideBroadcastOptions { sessionId: string }

/* ---------- Proyector ---------- */
export type ProjectorStatus = 'connecting' | 'waiting' | 'live' | 'summary' | 'replay' | 'error';
export interface LaneState { lang: Lang; current: CaptionLine | null; history: CaptionLine[]; status: LangStatus | null; listeners: number }
export interface ProjectorState {
  status: ProjectorStatus;
  tourTitle: string; joinCode: string; joinUrl: string;
  lanes: LaneState[];               // 'es' primero, luego en el orden de targetLangs
  session: StatusEvent | null;
  summary: SessionSummary | null;
  listenersTotal: number;
  error: UiError | null;
}
export interface ProjectorActions { startReplay(): void; stopReplay(): void; showSummary(): void }
export interface UseProjectorFeedOptions { sessionId: string; projectorKey: string }

/* ---------- Mock ---------- */
/** Escenarios que acepta el driver simulado vía ?mock=<escenario>. 'demo' reproduce la línea de tiempo completa. */
export type MockScenario = 'demo' | ListenerStatus | GuideStatus | ProjectorStatus;

/* ---------- Punto de entrada ---------- */
export type DriverKind = 'livekit' | 'mock';
export interface RealtimeProviderProps { driver: DriverKind; mockScenario?: MockScenario; children: unknown }
export declare function useListenerSession(o: UseListenerSessionOptions): { state: ListenerState; actions: ListenerActions };
export declare function useGuideBroadcast(o: UseGuideBroadcastOptions): { state: GuideState; actions: GuideActions };
export declare function useProjectorFeed(o: UseProjectorFeedOptions): { state: ProjectorState; actions: ProjectorActions };
