// QR del enlace de una sesión en SVG (plan A05): margen 2, corrección M, colores de tokens.css.
import QRCode from 'qrcode';

export type QrTheme = 'dark' | 'light';

/**
 * Colores de `apps/web/src/styles/tokens.css`. Siempre módulos oscuros sobre fondo claro: muchos lectores (la
 * cámara de iOS incluida) fallan con QR invertidos. En tema oscuro el fondo es `--text` (#eef2f6), una tarjeta
 * clara sobre la pantalla oscura; en claro, `--bg` claro.
 */
export const QR_COLORS: Record<QrTheme, { dark: string; light: string }> = {
  dark: { dark: '#0a1420', light: '#eef2f6' },
  light: { dark: '#0a1420', light: '#f7f3ec' },
};

export function qrSvg(text: string, theme: QrTheme = 'light'): Promise<string> {
  return QRCode.toString(text, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: QR_COLORS[theme] });
}

export const parseQrTheme = (v: string | null): QrTheme => (v === 'dark' ? 'dark' : 'light');
