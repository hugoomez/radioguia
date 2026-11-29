// Recuento de oyentes por idioma (atributos role=listener y lang). Base del TTS perezoso (B06).
import { type Participant, type Room, RoomEvent } from '@livekit/rtc-node';
import { type Lang, LangSchema, PARTICIPANT_ATTR } from '@radioguia/contracts';
import { isListener } from './room';

export type ListenerCounts = Partial<Record<Lang, number>>;

export function countListeners(participants: Iterable<Participant>): ListenerCounts {
  const counts: ListenerCounts = {};
  for (const p of participants) {
    if (!isListener(p)) continue;
    const parsed = LangSchema.safeParse(p.attributes[PARTICIPANT_ATTR.lang]);
    const lang: Lang = parsed.success ? parsed.data : 'es';
    counts[lang] = (counts[lang] ?? 0) + 1;
  }
  return counts;
}

export class ListenerCounter {
  private counts: ListenerCounts = {};
  private readonly peak: ListenerCounts = {};

  constructor(
    private readonly room: Room,
    private readonly onChange?: (counts: ListenerCounts) => void,
  ) {}

  start(): void {
    this.room.on(RoomEvent.ParticipantConnected, this.recount);
    this.room.on(RoomEvent.ParticipantDisconnected, this.recount);
    this.room.on(RoomEvent.ParticipantAttributesChanged, this.recount);
    this.recount();
  }

  close(): void {
    this.room.off(RoomEvent.ParticipantConnected, this.recount);
    this.room.off(RoomEvent.ParticipantDisconnected, this.recount);
    this.room.off(RoomEvent.ParticipantAttributesChanged, this.recount);
  }

  get(lang: Lang): number {
    return this.counts[lang] ?? 0;
  }

  peakOf(lang: Lang): number {
    return this.peak[lang] ?? 0;
  }

  private readonly recount = (): void => {
    const next = countListeners(this.room.remoteParticipants.values());
    const changed = LangSchema.options.some((l) => (next[l] ?? 0) !== (this.counts[l] ?? 0));
    this.counts = next;
    for (const l of LangSchema.options) this.peak[l] = Math.max(this.peak[l] ?? 0, next[l] ?? 0);
    if (changed) this.onChange?.(next);
  };
}
