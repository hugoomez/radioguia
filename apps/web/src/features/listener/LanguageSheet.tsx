'use client';

import type { Lang } from '@radioguia/contracts';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { LanguagePicker } from './LanguagePicker';
import { useListener } from './ListenerSession';

/** Hoja inferior para cambiar de idioma sin salir del reproductor (cambia de pista sin reconectar). */
export function LanguageSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { state, t, chooseLang } = useListener();
  const langs: Lang[] = state.joinInfo?.langs ?? [state.lang];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto max-w-[480px] rounded-t-lg px-5 pt-2 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-line" />
        <SheetHeader className="px-0">
          <SheetTitle className="text-title">{t('join.chooseLanguage')}</SheetTitle>
          <SheetDescription className="text-small text-text-muted">{t('help.lag')}</SheetDescription>
        </SheetHeader>
        <LanguagePicker
          langs={langs}
          value={state.lang}
          label={t('join.chooseLanguage')}
          originalHint={t('join.originalHint')}
          onChange={(l) => {
            chooseLang(l);
            onOpenChange(false);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
