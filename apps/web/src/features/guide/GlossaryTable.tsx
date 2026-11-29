'use client';

import { type GlossaryTermInput, LIMITS, type TargetLang } from '@radioguia/contracts';
import { ClipboardPaste, Landmark, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { endonym, langColor } from '@/components/brand';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { OVIEDO_GLOSSARY } from '@/lib/mock-data';
import { G, normalizeTerm } from './copy';

type Kind = GlossaryTermInput['kind'];
export interface Row {
  key: string;
  term: string;
  kind: NonNullable<Kind>;
  translations: Partial<Record<TargetLang, string>>;
}

let seq = 0;
export const newRow = (term = '', kind: NonNullable<Kind> = 'other', translations: Row['translations'] = {}): Row => ({
  key: `r${++seq}`,
  term,
  kind,
  translations,
});

/** Claves de las filas cuyo término (normalizado) ya apareció antes. */
export function duplicateKeys(rows: Row[]): Set<string> {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const r of rows) {
    const n = normalizeTerm(r.term);
    if (!n) continue;
    if (seen.has(n)) dup.add(r.key);
    seen.add(n);
  }
  return dup;
}

/** Lo que se guarda: términos no vacíos y sin duplicados, solo con traducciones de los idiomas del tour. */
export function toInput(rows: Row[], langs: TargetLang[]): GlossaryTermInput[] {
  const dup = duplicateKeys(rows);
  return rows
    .filter((r) => r.term.trim() && !dup.has(r.key))
    .map((r) => ({
      term: r.term.trim(),
      kind: r.kind,
      translations: Object.fromEntries(
        langs.map((l) => [l, r.translations[l]?.trim()]).filter(([, v]) => v),
      ) as Row['translations'],
    }));
}

/** Añade términos al final saltándose los que ya están (insensible a mayúsculas y tildes). */
export function mergeTerms(rows: Row[], incoming: Row[]): Row[] {
  const have = new Set(rows.map((r) => normalizeTerm(r.term)).filter(Boolean));
  const out = rows.filter((r) => r.term.trim());
  for (const r of incoming) {
    const n = normalizeTerm(r.term);
    if (!n || have.has(n)) continue;
    have.add(n);
    out.push(r);
  }
  return out.slice(0, LIMITS.maxGlossaryTerms);
}

/**
 * Glosario editable en línea: término, tipo y traducción por idioma (vacía = "igual"). Añadir, pegar lista,
 * cargar los términos de Oviedo, borrar con deshacer. En móvil cada fila es una tarjeta.
 */
export function GlossaryTable({
  rows,
  onChange,
  langs,
}: {
  rows: Row[];
  onChange: (rows: Row[]) => void;
  langs: TargetLang[];
}) {
  const id = useId();
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const focusKey = useRef<string | null>(null);
  const dup = duplicateKeys(rows);
  const full = rows.length >= LIMITS.maxGlossaryTerms;

  useEffect(() => {
    if (!focusKey.current) return;
    document.getElementById(`${id}-${focusKey.current}-term`)?.focus();
    focusKey.current = null;
  });

  const update = (key: string, patch: Partial<Row>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => {
    const r = newRow();
    focusKey.current = r.key;
    onChange([...rows, r]);
  };
  const remove = (key: string) => {
    const index = rows.findIndex((r) => r.key === key);
    const row = rows[index];
    if (!row) return;
    const before = rows;
    onChange(rows.filter((r) => r.key !== key));
    if (row.term.trim())
      toast(G.removed(row.term), { action: { label: G.undo, onClick: () => onChange(before) }, duration: 6000 });
  };
  const pasted = pasteText
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const addPasted = () => {
    onChange(
      mergeTerms(
        rows,
        pasted.map((t) => newRow(t)),
      ),
    );
    setPasteText('');
    setPasteOpen(false);
  };
  const loadOviedo = () =>
    onChange(
      mergeTerms(
        rows,
        OVIEDO_GLOSSARY.map((g) => newRow(g.term, g.kind ?? 'other', { ...g.translations })),
      ),
    );

  const cols = `minmax(180px,1.4fr) 132px ${langs.map(() => 'minmax(120px,1fr)').join(' ')} 48px`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={add} disabled={full} data-testid="glossary-add">
          <Plus /> {G.add}
        </Button>
        <Button variant="outline" onClick={() => setPasteOpen(true)} disabled={full}>
          <ClipboardPaste /> {G.paste}
        </Button>
        <Button variant="outline" onClick={loadOviedo} disabled={full}>
          <Landmark /> {G.loadOviedo}
        </Button>
        <span className="ml-auto font-mono text-[13px] text-text-muted tabular">
          {G.count(rows.filter((r) => r.term.trim()).length, LIMITS.maxGlossaryTerms)}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-line p-6 text-center text-body text-text-muted">
          {G.emptyGlossary}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <ul aria-label={G.glossaryTitle} className="flex w-full flex-col md:min-w-[860px]">
            <li
              aria-hidden
              className="hidden gap-3 border-b border-line pb-2 text-small text-text-muted md:grid"
              style={{ gridTemplateColumns: cols }}
            >
              <span>{G.term}</span>
              <span>{G.kind}</span>
              {langs.map((l) => (
                <span key={l} className="flex items-center gap-2">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: langColor(l) }} />
                  {endonym(l)}
                </span>
              ))}
              <span />
            </li>
            {rows.map((r) => {
              const isDup = dup.has(r.key);
              return (
                <li
                  key={r.key}
                  data-testid="glossary-row"
                  className="grid grid-cols-[1fr_auto] gap-3 border-b border-line py-3 md:border-b-0 md:py-1.5 md:items-start md:[grid-template-columns:var(--cols)]"
                  style={{ '--cols': cols } as React.CSSProperties}
                >
                  <div className="flex flex-col gap-1">
                    <Input
                      id={`${id}-${r.key}-term`}
                      aria-label={G.term}
                      value={r.term}
                      maxLength={80}
                      onChange={(e) => update(r.key, { term: e.target.value })}
                      aria-invalid={isDup || undefined}
                    />
                    {isDup ? <span className="text-small text-bad">{G.duplicate}</span> : null}
                  </div>
                  <div className="row-start-2 md:row-start-auto">
                    <select
                      aria-label={G.kind}
                      value={r.kind}
                      onChange={(e) => update(r.key, { kind: e.target.value as Row['kind'] })}
                      className="h-12 w-full rounded-md border border-input bg-surface px-3 text-body"
                    >
                      {(Object.keys(G.kinds) as Row['kind'][]).map((k) => (
                        <option key={k} value={k}>
                          {G.kinds[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  {langs.map((l) => (
                    <div key={l} className="col-span-2 flex flex-col gap-1 md:col-span-1">
                      <span aria-hidden className="flex items-center gap-2 text-small text-text-muted md:hidden">
                        <span className="size-2 rounded-full" style={{ background: langColor(l) }} />
                        {endonym(l)}
                      </span>
                      <Input
                        aria-label={`${endonym(l)}: ${r.term || G.term}`}
                        lang={l}
                        value={r.translations[l] ?? ''}
                        maxLength={120}
                        placeholder={`${G.keep}`}
                        onChange={(e) => update(r.key, { translations: { ...r.translations, [l]: e.target.value } })}
                        className="placeholder:italic"
                      />
                    </div>
                  ))}
                  <div className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`${G.remove} ${r.term}`}
                      onClick={() => remove(r.key)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {full ? <p className="text-small text-warn">{G.limit(LIMITS.maxGlossaryTerms)}</p> : null}

      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{G.pasteTitle}</DialogTitle>
            <DialogDescription>{G.pasteHint}</DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label={G.pasteTitle}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={8}
            className="font-mono text-body"
            placeholder={'Cámara Santa\nCruz de los Ángeles\nSantullano'}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPasteOpen(false)}>
              {G.cancel}
            </Button>
            <Button onClick={addPasted} disabled={!pasted.length}>
              {G.pasteAdd(pasted.length)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
