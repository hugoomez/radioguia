import type { MetadataRoute } from 'next';

/** PWA instalable (C17): se abre en el panel del guía, en pantalla completa y con los colores de la marca. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Radioguía',
    short_name: 'Radioguía',
    description: 'Un guía, todos los idiomas, cero aparatos. Traducción simultánea por IA en el móvil de cada turista.',
    lang: 'es',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0A1420',
    theme_color: '#0A1420',
    icons: [
      { src: '/icon', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
