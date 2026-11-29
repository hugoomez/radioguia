'use client';

import { useCallback, useEffect, useState } from 'react';

export interface PlayerPrefs {
  /** Tamaño de la línea actual en px (22–40, BRIEFING §9.7). */
  size: number;
  /** Texto blanco sobre negro puro (o negro sobre blanco en modo sol). */
  highContrast: boolean;
  /** Lectores de pantalla: anuncia los finales (aria-live="polite"). */
  readAloud: boolean;
  /** Modo sol: tema claro forzado para exteriores. */
  sun: boolean;
}

export const SIZE_MIN = 22;
export const SIZE_MAX = 40;
export const SIZE_STEP = 2;
export const DEFAULT_PREFS: PlayerPrefs = { size: 28, highContrast: false, readAloud: false, sun: false };
const KEY = 'rg.player';

export function parsePrefs(raw: string | null): PlayerPrefs {
  try {
    const p = JSON.parse(raw ?? '{}') as Partial<PlayerPrefs>;
    const size = Number(p.size);
    return {
      size: Number.isFinite(size) ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(size))) : DEFAULT_PREFS.size,
      highContrast: p.highContrast === true,
      readAloud: p.readAloud === true,
      sun: p.sun === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Preferencias de lectura del reproductor, guardadas en localStorage. */
export function usePlayerPrefs() {
  const [prefs, setPrefs] = useState<PlayerPrefs>(DEFAULT_PREFS);
  useEffect(() => {
    try {
      setPrefs(parsePrefs(localStorage.getItem(KEY)));
    } catch {}
  }, []);
  const update = useCallback((patch: Partial<PlayerPrefs>) => {
    setPrefs((p) => {
      const next = parsePrefs(JSON.stringify({ ...p, ...patch }));
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  const bigger = useCallback(() => update({ size: prefs.size + SIZE_STEP }), [prefs.size, update]);
  const smaller = useCallback(() => update({ size: prefs.size - SIZE_STEP }), [prefs.size, update]);
  return { prefs, update, bigger, smaller };
}
