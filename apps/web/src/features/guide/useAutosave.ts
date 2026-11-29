'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { G } from './copy';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Guarda `value` con `save` cuando deja de cambiar durante `delay` ms (solo si difiere de lo último guardado). Muestra un único
 * toast "Guardado" que se reemplaza a sí mismo (no se acumulan).
 */
export function useAutosave<T>(value: T, save: (v: T) => Promise<unknown>, { delay = 700, enabled = true } = {}) {
  const [state, setState] = useState<SaveState>('idle');
  const serialized = JSON.stringify(value);
  // Último contenido guardado (o el inicial): solo se guarda lo que de verdad cambia. Así el doble efecto de
  // React en desarrollo tampoco dispara un guardado al abrir la pantalla.
  const lastSaved = useRef(serialized);
  const saveRef = useRef(save);
  saveRef.current = save;
  // biome-ignore lint/correctness/useExhaustiveDependencies: se guarda cuando cambia el contenido serializado
  useEffect(() => {
    if (serialized === lastSaved.current || !enabled) return;
    setState('saving');
    const id = setTimeout(async () => {
      try {
        await saveRef.current(value);
        lastSaved.current = serialized;
        setState('saved');
        toast(G.saved, { id: 'autosave', duration: 1500 });
      } catch {
        setState('error');
        toast.error(G.saveError, { id: 'autosave' });
      }
    }, delay);
    return () => clearTimeout(id);
  }, [serialized, enabled, delay]);
  return state;
}
