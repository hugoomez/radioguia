'use client';

import { Copy, Expand, MonitorPlay, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { QrPanel } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { PF } from './copy';

/**
 * QR y código del tour con "Pantalla completa" (para enseñar el móvil al grupo), "Copiar enlace" y "Compartir"
 * (Web Share API, solo si el navegador la tiene).
 */
export function ShareQr({
  joinCode,
  joinUrl,
  tourTitle,
  projectorUrl,
  compact,
}: {
  joinCode: string;
  joinUrl: string;
  tourTitle: string;
  projectorUrl?: string;
  compact?: boolean;
}) {
  const [full, setFull] = useState(false);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator !== 'undefined' && 'share' in navigator), []);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
    } catch {}
  };
  const share = async () => {
    try {
      await navigator.share({ title: tourTitle, text: PF.share.shareText(tourTitle), url: joinUrl });
    } catch {}
  };

  return (
    <section className="raised flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      {!compact ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-title">{PF.share.title}</h2>
          <p className="text-small text-text-muted">{PF.share.body}</p>
        </div>
      ) : null}
      <QrPanel variant="sheet" joinCode={joinCode} joinUrl={joinUrl} qrSize={compact ? '200px' : 'min(64vw, 240px)'} />
      <div className="flex flex-col gap-2">
        <Button variant="secondary" onClick={() => setFull(true)}>
          <Expand /> {PF.share.fullscreen}
        </Button>
        <Button variant="secondary" onClick={copy} aria-live="polite">
          <Copy /> {copied ? PF.share.copied : PF.share.copy}
        </Button>
        {canShare ? (
          <Button variant="outline" onClick={share}>
            <Share2 /> {PF.share.share}
          </Button>
        ) : null}
        {projectorUrl ? (
          <Button asChild variant="outline">
            <a href={projectorUrl} target="_blank" rel="noopener noreferrer">
              <MonitorPlay /> {PF.share.projector}
            </a>
          </Button>
        ) : null}
      </div>
      <Dialog open={full} onOpenChange={setFull}>
        <DialogContent className="flex h-dvh max-w-none flex-col items-center justify-center rounded-none border-0 bg-bg sm:max-w-none">
          <DialogTitle className="sr-only">{PF.share.fullscreen}</DialogTitle>
          <DialogDescription className="sr-only">{joinUrl}</DialogDescription>
          <QrPanel variant="hero" joinCode={joinCode} joinUrl={joinUrl} qrSize="min(78vw, 60vh)" />
        </DialogContent>
      </Dialog>
    </section>
  );
}
