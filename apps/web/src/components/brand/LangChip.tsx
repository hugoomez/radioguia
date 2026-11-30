'use client';

import type { Lang } from '@radioguia/contracts';
import { cn } from 'cn';
import type { ComponentProps } from 'react';
import { endonym, langColor } from './format';

type ChipProps = {
  lang: Lang;
  selected?: boolean;
  disabled?: boolean;
  /** Número de oyentes (mono tabular) a la derecha. */
  count?: number;
  size?: 'sm' | 'md' | 'lg';
  /** Texto pequeño bajo el endónimo (p. ej. "voz original"). */
  hint?: string;
  className?: string;
} & Omit<ComponentProps<'button'>, 'children'>;

const SIZES = { sm: 'h-10 px-3 text-small gap-2', md: 'h-12 px-4 text-body gap-2.5', lg: 'h-16 px-5 text-title gap-3' };

/**
 * Idioma: endónimo + punto de 10 px de su color (nunca banderas, nunca color de fondo). Con `onClick` es un
 * botón (aria-pressed = seleccionado); sin él, una etiqueta.
 */
export function LangChip({
  lang,
  selected,
  disabled,
  count,
  size = 'md',
  hint,
  className,
  onClick,
  ...rest
}: ChipProps) {
  const body = (
    <>
      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: langColor(lang) }} />
      <span className="flex min-w-0 flex-col items-start leading-tight">
        <span lang={lang} className="truncate">
          {endonym(lang)}
        </span>
        {hint ? <span className="text-small text-text-muted">{hint}</span> : null}
      </span>
      {count !== undefined ? <span className="ml-auto pl-2 font-mono text-text-muted tabular">{count}</span> : null}
    </>
  );
  const cls = cn(
    'raised inline-flex shrink-0 items-center rounded-md border bg-surface text-text transition-[border-color,background-color,opacity] duration-(--dur-fast) ease-signal',
    SIZES[size],
    selected ? 'border-2 border-signal' : 'border-line',
    disabled && 'opacity-50',
    className,
  );
  if (!onClick)
    return (
      <span data-lang={lang} data-selected={selected || undefined} className={cls}>
        {body}
      </span>
    );
  return (
    <button
      type="button"
      data-lang={lang}
      aria-pressed={!!selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(cls, !selected && 'hover:border-text-muted', 'disabled:cursor-not-allowed')}
      {...rest}
    >
      {body}
    </button>
  );
}
