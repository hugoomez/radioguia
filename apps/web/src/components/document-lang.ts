'use client';

import { useEffect } from 'react';

/** Cambia <html lang> al idioma del oyente (BRIEFING §9.7) y lo restaura al salir. */
export function useDocumentLang(lang: string | null | undefined): void {
  useEffect(() => {
    if (!lang) return;
    const el = document.documentElement;
    const prev = el.lang;
    el.lang = lang;
    return () => {
      el.lang = prev;
    };
  }, [lang]);
}
