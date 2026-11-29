import { cn } from 'cn';
import type { ReactNode } from 'react';

/**
 * Ilustración propia: la torre gótica de la Catedral de San Salvador de Oviedo (con su aguja) y la fachada de
 * tres arcos, en línea fina de --stone, con tres arcos de señal saliendo de la aguja. Decorativa.
 */
export function CathedralMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      fill="none"
      stroke="var(--stone)"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      {/* señal */}
      <path d="M52.1 14.4 A6 6 0 0 1 55.6 17.9" opacity={1} />
      <path d="M53.8 9.7 A11 11 0 0 1 60.3 16.2" opacity={0.7} />
      <path d="M55.5 5.0 A16 16 0 0 1 65.0 14.5" opacity={0.45} />
      {/* aguja y torre */}
      <path d="M50 20 L50 30 M50 20 L46 34 M50 20 L54 34" />
      <path d="M44 34 h12 v8 h-12 z" />
      <path d="M42 42 h16 v66 h-16 z" />
      <path d="M46 52 v8 a4 4 0 0 1 8 0 v-8" />
      <path d="M46 70 v10 a4 4 0 0 1 8 0 v-10" />
      <path d="M46 92 v16 M54 92 v16 M46 92 a4 4 0 0 1 8 0" />
      {/* fachada con pórtico de tres arcos */}
      <path d="M58 60 L96 60 L96 108 L58 108" />
      <path d="M58 60 L77 46 L96 60" />
      <circle cx="77" cy="70" r="5" />
      <path d="M63 108 v-14 a5 5 0 0 1 10 0 v14" />
      <path d="M81 108 v-14 a5 5 0 0 1 10 0 v14" />
      {/* nave */}
      <path d="M96 72 h40 v36 h-40" />
      <path d="M104 84 v8 a3 3 0 0 1 6 0 v-8 M118 84 v8 a3 3 0 0 1 6 0 v-8" />
      {/* suelo */}
      <path d="M24 108 h120" opacity={0.6} />
    </svg>
  );
}

/** Estado vacío: ilustración + título que invita a actuar + texto breve + una acción. */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-5 rounded-lg border border-dashed border-line px-6 py-10 text-center',
        className,
      )}
    >
      <CathedralMark className="h-32 w-auto" />
      <div className="flex max-w-[44ch] flex-col gap-2">
        <h2 className="font-display text-display-m">{title}</h2>
        {description ? <p className="text-body text-text-muted">{description}</p> : null}
      </div>
      {action ? <div className="flex flex-wrap justify-center gap-3">{action}</div> : null}
    </div>
  );
}
