'use client';

import type { Lang } from '@radioguia/contracts';
import { LangChip } from '@/components/brand';

/** Destinos primero (en el orden del tour) y el español, la voz original del guía, al final. */
export function orderLangs(langs: readonly Lang[]): Lang[] {
  return [...langs.filter((l) => l !== 'es'), ...(langs.includes('es') ? (['es'] as Lang[]) : [])];
}

/**
 * Selector de idioma: botones de 64 px con el endónimo y el punto de color, en dos columnas. El elegido lleva el
 * borde coral. Grupo con nombre accesible; cada botón con aria-pressed.
 */
export function LanguagePicker({
  langs,
  value,
  onChange,
  label,
  originalHint,
  disabled,
}: {
  langs: readonly Lang[];
  value: Lang;
  onChange: (l: Lang) => void;
  label: string;
  originalHint: string;
  disabled?: boolean;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: grupo de botones de alternancia, no un fieldset de formulario
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-3">
      {orderLangs(langs).map((l) => (
        <LangChip
          key={l}
          lang={l}
          size="lg"
          selected={l === value}
          disabled={disabled}
          hint={l === 'es' ? originalHint : undefined}
          onClick={() => onChange(l)}
          data-testid={`lang-option-${l}`}
          className="w-full"
        />
      ))}
    </div>
  );
}
