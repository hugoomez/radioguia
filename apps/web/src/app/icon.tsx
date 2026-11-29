import { ImageResponse } from 'next/og';

// Icono de la app (pestaña, PWA): la "í" de Radioguía con sus arcos de señal, en piedra sobre la noche cantábrica.
export const size = { width: 512, height: 512 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#0A1420',
      }}
    >
      <svg width="320" height="320" viewBox="-1 -2.5 34 34" fill="none" role="img" aria-label="Radioguía">
        <path d="M12 30 V15" stroke="#EEF2F6" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="12" cy="10" r="1.8" fill="#D9C3A0" />
        <path d="M13.8 6.4 A4 4 0 0 1 15.6 8.2" stroke="#D9C3A0" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M14.7 3.1 A8 8 0 0 1 18.9 7.3" stroke="#D9C3A0" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M15.6 -0.2 A12 12 0 0 1 22.2 6.4" stroke="#D9C3A0" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </div>,
    { ...size },
  );
}
