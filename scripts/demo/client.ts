// Cliente mínimo de la API para los scripts de demo (A17): login como el usuario demo y llamadas con su cookie.
export interface DemoEnv {
  api: string;
  email: string;
  password: string;
  code: string;
}

export function demoEnv(argv = process.argv.slice(2)): DemoEnv {
  const arg = (n: string) => {
    const i = argv.indexOf(`--${n}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const api = (
    arg('api') ??
    process.env.DEMO_API_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    'http://localhost:3000'
  ).replace(/\/$/, '');
  const password = arg('password') ?? process.env.SEED_DEMO_PASSWORD ?? '';
  if (!password) {
    console.error('Falta SEED_DEMO_PASSWORD (contraseña del usuario demo; no va en el repo).');
    process.exit(2);
  }
  return {
    api,
    email: arg('email') ?? process.env.DEMO_EMAIL ?? 'demo@radioguia.test',
    password,
    code: (arg('code') ?? process.env.DEMO_JOIN_CODE ?? 'OVIEDO').trim().toUpperCase(),
  };
}

export class DemoApi {
  private cookie = '';
  constructor(readonly api: string) {}

  async call<T = Record<string, unknown>>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; data: T }> {
    const res = await fetch(`${this.api}${path}`, {
      method,
      headers: {
        origin: new URL(this.api).origin,
        ...(this.cookie && { cookie: this.cookie }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const set = res.headers.getSetCookie().map((c) => c.split(';')[0]);
    if (set.length) this.cookie = set.join('; ');
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, data: data as T };
  }

  async must<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await this.call<T>(method, path, body);
    if (r.status >= 400) throw new Error(`${method} ${path} → ${r.status}: ${JSON.stringify(r.data).slice(0, 300)}`);
    return r.data;
  }

  async login(email: string, password: string): Promise<void> {
    await this.must('POST', '/api/auth/sign-in/email', { email, password });
  }
}

export const ok = (msg: string) => console.log(`✅ ${msg}`);
export const ko = (msg: string) => console.log(`❌ ${msg}`);
