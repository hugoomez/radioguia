import type { Metadata, Viewport } from 'next';
import { Atkinson_Hyperlegible_Next, Instrument_Serif, JetBrains_Mono } from 'next/font/google';
import { Providers } from '@/components/providers';
import './globals.css';

const display = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-instrument-serif',
  display: 'swap',
});
const sans = Atkinson_Hyperlegible_Next({ subsets: ['latin'], variable: '--font-atkinson', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains-mono', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Radioguía', template: '%s · Radioguía' },
  description: 'Un guía, todos los idiomas, cero aparatos. Traducción simultánea por IA en el móvil de cada turista.',
  applicationName: 'Radioguía',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0A1420' },
    { media: '(prefers-color-scheme: light)', color: '#F7F3EC' },
  ],
};

/**
 * ?theme=dark|light (revisión visual) y el oscuro por defecto de guía y proyector se aplican antes del primer
 * pintado para que no parpadee; luego Providers lo mantiene con forcedTheme (RouteTheme en cada layout). `lang` empieza en "es" y el oyente lo cambia con useDocumentLang.
 */
const THEME_QUERY_SCRIPT = `try{var t=new URLSearchParams(location.search).get('theme');if(t!=='dark'&&t!=='light'&&['app','p','entrar','registro'].indexOf(location.pathname.split('/')[1])>=0)t='dark';if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="es" suppressHydrationWarning className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: script fijo, sin datos del usuario */}
        <script dangerouslySetInnerHTML={{ __html: THEME_QUERY_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
