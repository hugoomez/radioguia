// Cabeceras de seguridad (plan A18). Las usa next.config.ts en `headers()`; sin dependencias de Next para poder
// probarlas en Node.
//
// script-src lleva 'unsafe-inline' porque las páginas son estáticas/PPR (cacheComponents) y Next inyecta scripts
// en línea sin nonce; un CSP con nonce obligaría a renderizar todo en dinámico. El riesgo principal (XSS) se
// mitiga con React (sin dangerouslySetInnerHTML con datos de usuario) y con el resto de directivas.

export interface CspOptions {
  /** URL pública de LiveKit (wss://….livekit.cloud o ws://localhost:7880). */
  livekitUrl?: string;
  dev?: boolean;
}

function livekitSources(url: string | undefined): string[] {
  const out = new Set(['wss://*.livekit.cloud', 'https://*.livekit.cloud']);
  if (url) {
    try {
      const u = new URL(url);
      const host = u.host;
      const secure = u.protocol === 'wss:' || u.protocol === 'https:';
      out.add(`${secure ? 'wss' : 'ws'}://${host}`);
      out.add(`${secure ? 'https' : 'http'}://${host}`);
    } catch {
      // URL mal formada: solo LiveKit Cloud
    }
  }
  return [...out];
}

export function buildCsp(opts: CspOptions = {}): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", ...(opts.dev ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'", 'data:'],
    // <audio> de LiveKit (srcObject) y del replay (blob:).
    'media-src': ["'self'", 'blob:', 'data:', 'mediastream:'],
    'connect-src': ["'self'", ...livekitSources(opts.livekitUrl), ...(opts.dev ? ['ws:'] : [])],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ');
}

export function securityHeaders(opts: CspOptions = {}): { key: string; value: string }[] {
  return [
    { key: 'Content-Security-Policy', value: buildCsp(opts) },
    // Micrófono solo para la consola del guía (mismo origen); pantalla encendida para el oyente.
    { key: 'Permissions-Policy', value: 'microphone=(self), screen-wake-lock=(self), camera=(), geolocation=()' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
  ];
}
