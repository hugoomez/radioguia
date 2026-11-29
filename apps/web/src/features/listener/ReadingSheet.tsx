'use client';

import { useId } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { useListener } from './ListenerSession';
import type { PlayerPrefs } from './usePlayerPrefs';

/** Ajustes de lectura: modo sol, alto contraste y lectura de subtítulos en voz alta (lectores de pantalla). */
export function ReadingSheet({
  open,
  onOpenChange,
  prefs,
  onChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  prefs: PlayerPrefs;
  onChange: (p: Partial<PlayerPrefs>) => void;
}) {
  const { t } = useListener();
  const id = useId();
  const rows: [keyof PlayerPrefs, string][] = [
    ['sun', t('player.sunMode')],
    ['highContrast', t('player.highContrast')],
    ['readAloud', t('player.readAloud')],
  ];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto max-w-[480px] rounded-t-lg px-5 pt-2 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-line" />
        <SheetHeader className="px-0">
          <SheetTitle className="text-title">{t('player.reading')}</SheetTitle>
        </SheetHeader>
        <ul className="flex flex-col">
          {rows.map(([key, label]) => (
            <li key={key} className="flex min-h-14 items-center justify-between gap-4 border-t border-line">
              <label htmlFor={`${id}-${key}`} className="text-body">
                {label}
              </label>
              <Switch
                id={`${id}-${key}`}
                checked={prefs[key] === true}
                onCheckedChange={(on) => onChange({ [key]: on })}
              />
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
