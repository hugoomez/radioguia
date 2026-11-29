import type { ReactNode } from 'react';

/** Sección del banco /design: título, nota y las variantes ("estados") del componente. */
export function BenchSection({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="flex scroll-mt-8 flex-col gap-5">
      <header className="flex flex-col gap-1 border-b border-line pb-3">
        <h2 id={`${id}-h`} className="font-display text-display-m">
          {title}
        </h2>
        {note ? <p className="max-w-[68ch] text-small text-text-muted">{note}</p> : null}
      </header>
      {children}
    </section>
  );
}

/** Una variante con su nombre de estado debajo. */
export function Specimen({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <figure className={`flex flex-col gap-3 ${className ?? ''}`}>
      <div className="flex min-h-24 items-center justify-center rounded-md border border-line bg-surface p-5">
        {children}
      </div>
      <figcaption className="font-mono text-small text-text-muted">{label}</figcaption>
    </figure>
  );
}
