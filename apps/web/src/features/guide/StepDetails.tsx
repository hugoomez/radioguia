'use client';

import { useId } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { G } from './copy';

export interface Details {
  title: string;
  description: string;
  city: string;
}

export const titleValid = (t: string) => t.trim().length >= 3 && t.trim().length <= 80;

/** Paso 1: título (3–80), descripción (≤ 500, contexto para la IA) y ciudad. */
export function StepDetails({
  value,
  onChange,
  showErrors,
}: {
  value: Details;
  onChange: (v: Details) => void;
  showErrors: boolean;
}) {
  const id = useId();
  const titleErr = showErrors && !titleValid(value.title);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-t`} className="text-small font-semibold">
          {G.title}
        </label>
        <Input
          id={`${id}-t`}
          value={value.title}
          maxLength={80}
          onChange={(e) => onChange({ ...value, title: e.target.value })}
          aria-invalid={titleErr || undefined}
          aria-describedby={`${id}-t-msg`}
          className="font-display text-[24px]"
          placeholder="Visita a la Catedral de Oviedo"
        />
        <p id={`${id}-t-msg`} className={titleErr ? 'text-small text-bad' : 'text-small text-text-muted'}>
          {titleErr ? G.titleErr : G.titleHint}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <label htmlFor={`${id}-d`} className="text-small font-semibold">
            {G.description}
          </label>
          <span className="font-mono text-[13px] text-text-muted tabular">{value.description.length}/500</span>
        </div>
        <Textarea
          id={`${id}-d`}
          value={value.description}
          maxLength={500}
          rows={4}
          onChange={(e) => onChange({ ...value, description: e.target.value })}
          aria-describedby={`${id}-d-msg`}
          className="text-body"
        />
        <p id={`${id}-d-msg`} className="text-small text-text-muted">
          {G.descriptionHint}
        </p>
      </div>
      <div className="flex max-w-[320px] flex-col gap-2">
        <label htmlFor={`${id}-c`} className="text-small font-semibold">
          {G.city}
        </label>
        <Input
          id={`${id}-c`}
          value={value.city}
          maxLength={60}
          onChange={(e) => onChange({ ...value, city: e.target.value })}
        />
      </div>
    </div>
  );
}
