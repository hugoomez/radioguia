'use client';

import { ApiError } from '@radioguia/contracts';
import { Eye, EyeOff } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { StatusBanner } from '@/components/brand';
import { screenEnterVariants } from '@/components/motion/presets';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getApiClient } from '@/lib/api-client';
import { AUTH } from './copy';

type Mode = 'signin' | 'signup';
type Status =
  | 'idle'
  | 'submitting'
  | 'error_credentials'
  | 'error_origin'
  | 'error_rate'
  | 'error_network'
  | 'error_other';
type Field = 'email' | 'password' | 'displayName' | 'city';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validate(mode: Mode, v: Record<Field, string>): Partial<Record<Field, string>> {
  const e: Partial<Record<Field, string>> = {};
  if (!EMAIL.test(v.email.trim())) e.email = AUTH.errEmail;
  if (v.password.length < 8) e.password = AUTH.errPassword;
  if (mode === 'signup' && !v.displayName.trim()) e.displayName = AUTH.errName;
  return e;
}

/** Destino tras entrar: `?next=` solo si es una ruta interna (evita redirecciones abiertas). */
export function safeNext(raw: string | null): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/app';
}

/**
 * Qué decir ante un fallo al entrar o registrarse. Solo un 400/401 al entrar es "email o contraseña incorrectos":
 * un 403 es un origen no permitido (la web abierta desde otra dirección de Vercel) y un 429, demasiados intentos.
 * Antes todo 4xx se mostraba como credenciales incorrectas y escondía la causa real.
 */
export function classifyAuthError(err: unknown, mode: Mode): Exclude<Status, 'idle' | 'submitting'> {
  if (!(err instanceof ApiError) || err.status >= 500 || err.status === 0) return 'error_network';
  if (err.status === 403) return 'error_origin';
  if (err.status === 429) return 'error_rate';
  return mode === 'signin' && (err.status === 400 || err.status === 401) ? 'error_credentials' : 'error_other';
}

/**
 * Dirección oficial de la web (`NEXT_PUBLIC_APP_URL`, solo en producción). La sesión solo vale ahí: Vercel publica
 * también `<proyecto>-<equipo>.vercel.app` y desde esa dirección el servidor rechaza el inicio de sesión.
 */
export function canonicalRedirect(current: string, canonical: string | undefined): string | null {
  if (!canonical) return null;
  const here = new URL(current);
  const target = new URL(canonical);
  if (here.origin === target.origin || !here.hostname.endsWith('.vercel.app')) return null;
  return `${target.origin}${here.pathname}${here.search}`;
}

function TextField({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-small font-semibold text-text">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="text-small text-bad">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="text-small text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Formulario de entrar o registro con validación en línea (al salir de cada campo y al enviar). */
export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const id = useId();
  const [values, setValues] = useState<Record<Field, string>>({
    email: '',
    password: '',
    displayName: '',
    city: 'Oviedo',
  });
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [status, setStatus] = useState<Status>('idle');
  const [show, setShow] = useState(false);
  const [next, setNext] = useState('/app');
  useEffect(() => {
    const to = canonicalRedirect(window.location.href, process.env.NEXT_PUBLIC_APP_URL);
    if (to) window.location.replace(to);
    else setNext(safeNext(new URLSearchParams(window.location.search).get('next')));
  }, []);

  const errors = validate(mode, values);
  const set = (f: Field) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [f]: e.target.value }));
    if (status.startsWith('error')) setStatus('idle');
  };
  const blur = (f: Field) => () => setTouched((t) => ({ ...t, [f]: true }));
  const err = (f: Field) => (touched[f] ? errors[f] : undefined);
  const aria = (f: Field) => ({
    'aria-invalid': err(f) ? true : undefined,
    'aria-describedby': `${id}-${f}-msg`,
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ email: true, password: true, displayName: true });
    if (Object.keys(errors).length) return;
    setStatus('submitting');
    try {
      const api = getApiClient();
      if (mode === 'signin') await api.signIn({ email: values.email.trim(), password: values.password });
      else
        await api.signUp({
          email: values.email.trim(),
          password: values.password,
          displayName: values.displayName.trim(),
          city: values.city.trim() || undefined,
        });
      router.push(next);
    } catch (error) {
      setStatus(classifyAuthError(error, mode));
    }
  };

  const signin = mode === 'signin';
  const submitting = status === 'submitting';
  return (
    <motion.div variants={screenEnterVariants} initial="hidden" animate="shown" className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-display-m">{signin ? AUTH.signInTitle : AUTH.signUpTitle}</h1>
        <p className="text-body text-text-muted">{signin ? AUTH.signInSub : AUTH.signUpSub}</p>
      </header>

      {status === 'error_credentials' ? (
        <StatusBanner tone="error" testId="auth-error">
          {AUTH.errCredentials}
        </StatusBanner>
      ) : status === 'error_origin' ? (
        <StatusBanner tone="error" testId="auth-error">
          {AUTH.errOrigin}
        </StatusBanner>
      ) : status === 'error_rate' ? (
        <StatusBanner tone="warn" testId="auth-error">
          {AUTH.errRate}
        </StatusBanner>
      ) : status === 'error_network' ? (
        <StatusBanner tone="warn" testId="auth-error">
          {AUTH.errNetwork}
        </StatusBanner>
      ) : status === 'error_other' ? (
        <StatusBanner tone="error" testId="auth-error">
          {AUTH.errGeneric}
        </StatusBanner>
      ) : null}

      <form onSubmit={submit} noValidate className="flex flex-col gap-5" aria-busy={submitting}>
        {!signin ? (
          <TextField
            id={`${id}-displayName`}
            label={AUTH.displayName}
            hint={AUTH.displayNameHint}
            error={err('displayName')}
          >
            <Input
              id={`${id}-displayName`}
              autoComplete="name"
              value={values.displayName}
              onChange={set('displayName')}
              onBlur={blur('displayName')}
              {...aria('displayName')}
            />
          </TextField>
        ) : null}
        <TextField id={`${id}-email`} label={AUTH.email} error={err('email')}>
          <Input
            id={`${id}-email`}
            type="email"
            inputMode="email"
            autoComplete="email"
            value={values.email}
            onChange={set('email')}
            onBlur={blur('email')}
            {...aria('email')}
          />
        </TextField>
        <TextField
          id={`${id}-password`}
          label={AUTH.password}
          hint={signin ? undefined : AUTH.passwordHint}
          error={err('password')}
        >
          <div className="relative">
            <Input
              id={`${id}-password`}
              type={show ? 'text' : 'password'}
              autoComplete={signin ? 'current-password' : 'new-password'}
              value={values.password}
              onChange={set('password')}
              onBlur={blur('password')}
              className="pr-14"
              {...aria('password')}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? AUTH.hidePassword : AUTH.showPassword}
              aria-pressed={show}
              className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center text-text-muted hover:text-text"
            >
              {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
            </button>
          </div>
        </TextField>
        {!signin ? (
          <TextField id={`${id}-city`} label={AUTH.city}>
            <Input
              id={`${id}-city`}
              autoComplete="address-level2"
              value={values.city}
              onChange={set('city')}
              aria-describedby={undefined}
            />
          </TextField>
        ) : null}
        <Button type="submit" size="lg" className="mt-2 w-full" disabled={submitting} data-testid="auth-submit">
          {signin ? (submitting ? AUTH.signingIn : AUTH.signIn) : submitting ? AUTH.signingUp : AUTH.signUp}
        </Button>
      </form>

      <p className="text-body text-text-muted">
        {signin ? AUTH.toSignUp : AUTH.toSignIn}{' '}
        <Link
          href={`${signin ? '/registro' : '/entrar'}${next !== '/app' ? `?next=${encodeURIComponent(next)}` : ''}`}
          className="font-semibold text-text underline underline-offset-4"
        >
          {signin ? AUTH.toSignUpLink : AUTH.toSignInLink}
        </Link>
      </p>
    </motion.div>
  );
}
