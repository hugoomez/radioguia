// Visibilidad de la pestaña y estado de la red del navegador (plan A12 §3 y §6).
export interface EnvironmentPort {
  isVisible(): boolean;
  isOnline(): boolean;
  /** Devuelve una función para dejar de escuchar. */
  onVisibility(fn: (visible: boolean) => void): () => void;
  onNetwork(fn: (online: boolean) => void): () => void;
}

export function createBrowserEnvironment(): EnvironmentPort {
  const hasDoc = typeof document !== 'undefined';
  const hasWin = typeof window !== 'undefined';
  return {
    isVisible: () => !hasDoc || document.visibilityState !== 'hidden',
    isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    onVisibility(fn) {
      if (!hasDoc) return () => {};
      const h = () => fn(document.visibilityState !== 'hidden');
      document.addEventListener('visibilitychange', h);
      return () => document.removeEventListener('visibilitychange', h);
    },
    onNetwork(fn) {
      if (!hasWin) return () => {};
      const on = () => fn(true);
      const off = () => fn(false);
      window.addEventListener('online', on);
      window.addEventListener('offline', off);
      return () => {
        window.removeEventListener('online', on);
        window.removeEventListener('offline', off);
      };
    },
  };
}
