'use client';

import { Check, Ellipsis, Flag, Moon, Pause, Play, Type, Volume1, Volume2, VolumeX } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useListener } from './ListenerSession';

/** Un control de la barra: icono y rótulo corto debajo, sin caja (zona táctil de 56 px). */
function Tool({
  icon,
  label,
  onClick,
  disabled,
  pressed,
  testId,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      data-testid={testId}
      className="flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md px-1 text-text transition-[background-color,opacity,transform] duration-(--dur-fast) ease-signal hover:bg-surface-2 active:scale-[0.97] active:bg-surface-2 disabled:opacity-40 [&_svg]:size-6"
    >
      {icon}
      <span className="line-clamp-2 text-center text-[12px] leading-[14px] text-text-muted">{label}</span>
    </button>
  );
}

/**
 * Barra del reproductor, para una mano: cuatro controles con icono y rótulo (pausa, lectura, "no he
 * entendido", más). Volumen, voz original y modo bolsillo viven en "Más"; el tamaño de letra en "Lectura".
 */
export function PlayerControls({ onReading, onMore }: { onReading: () => void; onMore: () => void }) {
  const { state, actions, t } = useListener();
  const [flagged, setFlagged] = useState(false);
  useEffect(() => {
    if (!flagged) return;
    const id = setTimeout(() => setFlagged(false), 4000);
    return () => clearTimeout(id);
  }, [flagged]);

  const { playing } = state.audio;
  const isSource = state.lang === 'es';
  const disabled = state.status === 'ended' || state.status === 'offline';
  const flag = () => {
    actions.flag('not_understood');
    setFlagged(true);
    toast(t('player.flagged'));
  };

  return (
    <nav aria-label={t('player.reading')} className="flex items-stretch gap-1 border-t border-line pt-2">
      <Tool
        icon={playing ? <Pause /> : <Play />}
        label={playing ? t('player.pause') : t('player.play')}
        onClick={() => (playing ? actions.pauseLocal() : void actions.resumeLocal())}
        disabled={disabled}
      />
      <Tool icon={<Type />} label={t('player.reading')} onClick={onReading} />
      {!isSource ? (
        <Tool
          icon={flagged ? <Check /> : <Flag />}
          label={t('player.notUnderstood')}
          onClick={flag}
          disabled={flagged || disabled || !state.current}
          testId="flag-button"
        />
      ) : null}
      <Tool icon={<Ellipsis />} label={t('player.more')} onClick={onMore} />
    </nav>
  );
}

/** Hoja "Más": volumen, voz original de fondo y modo bolsillo. */
export function MoreSheet({
  open,
  onOpenChange,
  onPocket,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPocket: () => void;
}) {
  const { state, actions, t } = useListener();
  const switchId = useId();
  const { volume, originalBackground } = state.audio;
  const VolIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto max-w-[480px] rounded-t-lg px-5 pt-2 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-line" />
        <SheetHeader className="px-0">
          <SheetTitle className="font-display text-[28px] font-normal">{t('player.more')}</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-14 items-center gap-4">
          <VolIcon aria-hidden className="size-5 shrink-0 text-text-muted" />
          <Slider
            aria-label={t('player.volume')}
            value={[Math.round(volume * 100)]}
            onValueChange={([v]) => actions.setVolume((v ?? 0) / 100)}
            max={100}
            step={5}
            className="h-12"
          />
        </div>
        {state.lang !== 'es' ? (
          <div className="flex min-h-14 items-center justify-between gap-4 border-t border-line">
            <label htmlFor={switchId} className="flex flex-col text-body">
              {t('player.originalBackground')}
              <span className="text-small text-text-muted">{t('help.originalBackground')}</span>
            </label>
            <Switch
              id={switchId}
              data-testid="original-toggle"
              checked={originalBackground}
              onCheckedChange={(on) => actions.setOriginalBackground(on)}
            />
          </div>
        ) : null}
        <Button
          variant="secondary"
          className="mt-2 w-full"
          onClick={() => {
            onOpenChange(false);
            onPocket();
          }}
        >
          <Moon /> {t('player.pocket')}
        </Button>
      </SheetContent>
    </Sheet>
  );
}
