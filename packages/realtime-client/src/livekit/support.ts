/** ¿Puede este navegador usar WebRTC? Si no, el oyente ve `unsupported`. */
export function isWebRtcSupported(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection === 'function'
  );
}

export const isBrowser = (): boolean => typeof window !== 'undefined' && typeof document !== 'undefined';

/** Safari (incluido iOS): hace falta `play()` explícito en los <audio>. */
export function isSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Android/.test(ua);
}

const ANON_KEY = 'radioguia.anonId';
const ANON_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Identificador anónimo de 16 caracteres, estable en este navegador (`localStorage`). */
export function getAnonId(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeLocalStorage()): string {
  const saved = storage?.getItem(ANON_KEY);
  if (saved && /^[a-z0-9]{16}$/.test(saved)) return saved;
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const id = Array.from(bytes, (b) => ANON_ALPHABET[b % ANON_ALPHABET.length]).join('');
  try {
    storage?.setItem(ANON_KEY, id);
  } catch {
    // modo privado: se queda en memoria
  }
  return id;
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
