'use client';

import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { useListener } from './ListenerSession';
import { type PlayerPrefs, SIZE_MAX, SIZE_MIN } from './usePlayerPrefs';

/** Lectura: tamaño de letra (A−/A+, con la muestra a su tamaño), modo sol, alto contraste y leer en voz alta. */
export function ReadingSheet({
  open,
  onOpenChange,
  prefs,
  onChange,
  onSmaller,
  onBigger,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  prefs: PlayerPrefs;
  onChange: (p: Partial<PlayerPrefs>) => void;
  onSmaller: () => void;
  onBigger: () => void;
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
          <SheetTitle className="font-display text-[28px] font-normal">{t('player.reading')}</SheetTitle>
        </SheetHeader>
        <div className="flex items-center justify-between gap-3 pb-3">
          <span className="text-body">{t('player.textSize')}</span>
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              aria-label={t('player.textSmaller')}
              onClick={onSmaller}
              disabled={prefs.size <= SIZE_MIN}
              className="text-small font-semibold"
            >
              A−
            </Button>
            <span className="w-14 text-center font-mono text-small text-text-muted tabular">{prefs.size} px</span>
            <Button
              size="icon"
              variant="ghost"
              aria-label={t('player.textLarger')}
              onClick={onBigger}
              disabled={prefs.size >= SIZE_MAX}
              className="text-title font-semibold"
            >
              A+
            </Button>
          </div>
        </div>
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
