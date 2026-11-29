// Mensajes de datos (BRIEFING §6.4): publica caption y status validados (reliable + topic) y recibe control y flag.
import { type RemoteParticipant, type Room, RoomEvent } from '@livekit/rtc-node';
import {
  type CaptionEvent,
  CaptionEventSchema,
  type ControlCommand,
  decodeMessage,
  encodeMessage,
  type FlagEvent,
  type StatusEvent,
  StatusEventSchema,
  TOPIC,
} from '@radioguia/contracts';
import type { Logger } from '../log';
import { isGuide, isListener } from './room';

export interface DataHandlers {
  onControl(cmd: ControlCommand, from: RemoteParticipant): void;
  onFlag(flag: FlagEvent, from: RemoteParticipant): void;
}

export class RoomData {
  private handlers: DataHandlers | null = null;
  published = { caption: 0, status: 0, dropped: 0 };

  constructor(
    private readonly room: Room,
    private readonly log: Logger,
  ) {}

  listen(handlers: DataHandlers): void {
    this.handlers = handlers;
    this.room.on(RoomEvent.DataReceived, this.onData);
  }

  close(): void {
    this.room.off(RoomEvent.DataReceived, this.onData);
    this.handlers = null;
  }

  async publishCaption(caption: CaptionEvent): Promise<boolean> {
    const parsed = CaptionEventSchema.safeParse(caption);
    if (!parsed.success) return this.drop('caption', parsed.error.message);
    this.published.caption += 1;
    return this.send(encodeMessage(parsed.data), TOPIC.caption);
  }

  async publishStatus(status: StatusEvent): Promise<boolean> {
    const parsed = StatusEventSchema.safeParse(status);
    if (!parsed.success) return this.drop('status', parsed.error.message);
    this.published.status += 1;
    return this.send(encodeMessage(parsed.data), TOPIC.status);
  }

  private drop(kind: string, why: string): false {
    this.published.dropped += 1;
    this.log.error({ kind, why }, 'mensaje no válido: no se publica');
    return false;
  }

  private async send(bytes: Uint8Array, topic: string): Promise<boolean> {
    const lp = this.room.localParticipant;
    if (!lp) return false;
    try {
      await lp.publishData(bytes, { reliable: true, topic });
      return true;
    } catch (err) {
      this.log.warn({ err: (err as Error).message, topic }, 'publishData falló');
      return false;
    }
  }

  private readonly onData = (payload: Uint8Array, participant?: RemoteParticipant, _kind?: unknown, topic?: string) => {
    if (!participant || !this.handlers) return;
    if (topic !== TOPIC.control && topic !== TOPIC.flag) return;
    const msg = decodeMessage(payload);
    if (!msg) return; // se descarta en silencio lo que no valida
    if (topic === TOPIC.control && msg.type === 'control' && isGuide(participant)) {
      this.handlers.onControl(msg, participant);
    } else if (topic === TOPIC.flag && msg.type === 'flag' && isListener(participant)) {
      this.handlers.onFlag(msg, participant);
    }
  };
}
