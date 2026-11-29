'use client';

import { Check, Moon, Pause, Play, Type, Volume1, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useListener } from './ListenerSession';
import { SIZE_MAX, SIZE_MIN } from './usePlayerPrefs';

/**
 * Controles del reproductor, pensados para una mano: play/pausa local, volumen y A−/A+; voz original de fondo;
 * "No he entendido", modo bolsillo y ajustes de lectura. Todo ≥ 48 px.
 */
export function PlayerControls({
  size,
  onSmaller,
  onBigger,
  onPocket,
  onReading,
}: {
  size: number;
  onSmaller: () => void;
  onBigger: () => void;
  onPocket: () => void;
  onReading: () => void;
}) {
  const { state, actions, t } = useListener();
  const switchId = useId();
  const [flagged, setFlagged] = useState(false);
  useEffect(() => {
    if (!flagged) return;
    const id = setTimeout(() => setFlagged(false), 4000);
    return () => clearTimeout(id);
  }, [flagged]);

  const { playing, volume, originalBackground } = state.audio;
  const VolIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const isSource = state.lang === 'es';
  const disabled = state.status === 'ended' || state.status === 'offline';

  const flag = () => {
    actions.flag('not_understood');
    setFlagged(true);
    toast(t('player.flagged'));
  };

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <div className="flex items-center gap-2">
        <Button
          size="icon"
          variant="secondary"
          aria-label={playing ? t('player.pause') : t('player.play')}
          onClick={() => (playing ? actions.pauseLocal() : void actions.resumeLocal())}
          disabled={disabled}
          className="rounded-full"
        >
          {playing ? <Pause /> : <Play />}
        </Button>
        <div className="flex min-w-0 flex-1 items-center gap-3 px-2">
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
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('player.textSmaller')}
          onClick={onSmaller}
          disabled={size <= SIZE_MIN}
          className="text-small font-semibold"
        >
          A−
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('player.textLarger')}
          onClick={onBigger}
          disabled={size >= SIZE_MAX}
          className="text-title font-semibold"
        >
          A+
        </Button>
      </div>

      {!isSource ? (
        <div className="flex min-h-12 items-center justify-between gap-4">
          <label htmlFor={switchId} className="flex flex-col text-body">
            {t('player.originalBackground')}
          </label>
          <Switch
            id={switchId}
            data-testid="original-toggle"
            checked={originalBackground}
            onCheckedChange={(on) => actions.setOriginalBackground(on)}
            disabled={disabled}
          />
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        {!isSource ? (
          <Button
            variant="secondary"
            data-testid="flag-button"
            onClick={flag}
            disabled={flagged || disabled || !state.current}
            className="flex-1"
          >
            {flagged ? <Check /> : null}
            {t('player.notUnderstood')}
          </Button>
        ) : (
          <span className="flex-1" />
        )}
        <Button size="icon" variant="secondary" aria-label={t('player.reading')} onClick={onReading}>
          <Type />
        </Button>
        <Button size="icon" variant="secondary" aria-label={t('player.pocket')} onClick={onPocket}>
          <Moon />
        </Button>
      </div>
    </div>
  );
}
