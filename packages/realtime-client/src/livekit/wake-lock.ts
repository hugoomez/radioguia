// Mantener la pantalla encendida durante la visita (Screen Wake Lock API). No bloquea nada si falla.
export type WakeLockState = 'active' | 'unsupported' | 'denied' | 'released';

export interface WakeLockPort {
  request(): Promise<WakeLockState>;
  release(): Promise<void>;
  onChange(fn: (s: WakeLockState) => void): void;
}

interface Sentinel {
  release(): Promise<void>;
  addEventListener(type: 'release', fn: () => void): void;
}

export function createWakeLock(): WakeLockPort {
  let sentinel: Sentinel | null = null;
  let listener: (s: WakeLockState) => void = () => {};
  const nav =
    typeof navigator === 'undefined'
      ? undefined
      : (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } });
  return {
    async request() {
      if (!nav?.wakeLock) return 'unsupported';
      try {
        sentinel = await nav.wakeLock.request('screen');
        sentinel.addEventListener('release', () => {
          sentinel = null;
          listener('released');
        });
        return 'active';
      } catch {
        return 'denied';
      }
    },
    async release() {
      const s = sentinel;
      sentinel = null;
      await s?.release().catch(() => undefined);
    },
    onChange(fn) {
      listener = fn;
    },
  };
}
