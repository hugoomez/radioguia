// @vitest-environment jsdom
import type { CaptionLine as Line } from '@radioguia/realtime-client';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CaptionLine,
  CaptionStack,
  CostTicker,
  EmptyState,
  formatCents,
  formatElapsed,
  formatLag,
  LagMeter,
  LangChip,
  LiveDot,
  Logo,
  lagLevel,
  lagSegments,
  MicButton,
  PocketMode,
  previousLines,
  QrPanel,
  qrPath,
  ringRadii,
  SignalRings,
  SpeakingWave,
  StatusBanner,
} from '.';

afterEach(cleanup);

// jsdom no trae IntersectionObserver (lo usa el number-ticker de Magic UI vía useInView).
class IO {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
vi.stubGlobal('IntersectionObserver', IO);

const l = (seq: number, text: string, kind: Line['kind'] = 'final', skipped = false): Line => ({
  lang: 'en',
  seq,
  text,
  kind,
  skipped,
  atMs: 0,
});

describe('constantes sin zod', () => {
  it('coinciden con los contratos', async () => {
    const c = await import('@radioguia/contracts');
    const mine = await import('./constants');
    expect(mine.LANG_META).toEqual(c.LANG_META);
    expect(mine.LAG).toEqual(c.LAG);
    for (const code of ['OVIEDO', 'AB23CD', 'oviedo', 'OVI', 'OVIED0'])
      expect(mine.JOIN_CODE_RE.test(code)).toBe(c.JoinCodeSchema.safeParse(code).success);
  });
});

describe('formatos', () => {
  it('retraso con coma decimal', () => {
    expect(formatLag(1834)).toBe('1,8 s');
    expect(formatLag(null)).toBe('—');
  });
  it('céntimos', () => {
    expect(formatCents(0.031)).toBe('3,1 ¢');
    expect(formatCents(0.42)).toBe('42 ¢');
  });
  it('tiempo transcurrido', () => {
    expect(formatElapsed(72)).toBe('01:12');
    expect(formatElapsed(3725)).toBe('1:02:05');
  });
  it('umbrales LAG', () => {
    expect(lagLevel(null)).toBe('idle');
    expect(lagLevel(2499)).toBe('ok');
    expect(lagLevel(2500)).toBe('warn');
    expect(lagLevel(4500)).toBe('warn');
    expect(lagLevel(4501)).toBe('bad');
  });
});

describe('LagMeter', () => {
  it('expone role=meter con valor y texto', () => {
    render(<LagMeter lagMs={1834} />);
    const m = screen.getByRole('meter');
    expect(m.getAttribute('aria-valuenow')).toBe('1.8');
    expect(m.getAttribute('aria-valuetext')).toBe('1,8 s');
    expect(m.dataset.level).toBe('ok');
    expect(m.textContent).toContain('1,8 s');
  });
  it('tramos y estado idle', () => {
    expect(lagSegments(1834)).toBe(4);
    expect(lagSegments(99_999)).toBe(10);
    expect(lagSegments(null)).toBe(0);
    render(<LagMeter lagMs={null} />);
    expect(screen.getByRole('meter').dataset.level).toBe('idle');
    cleanup();
    render(<LagMeter lagMs={0} />);
    expect(screen.getByRole('meter').dataset.level).toBe('idle');
  });
});

describe('LiveDot', () => {
  it('estados con texto', () => {
    render(<LiveDot state="reconnecting" />);
    expect(screen.getByText('Reconectando…')).toBeTruthy();
    render(<LiveDot state="live" label={null} />);
    expect(screen.getByText('EN DIRECTO').className).toContain('sr-only');
  });
});

describe('MicButton', () => {
  it('aria-pressed refleja silenciado y el toque llama a onToggle', () => {
    const onToggle = vi.fn();
    const { rerender } = render(<MicButton level={0.5} state="on" onToggle={onToggle} />);
    const b = screen.getByRole('button', { name: 'Silenciar micrófono' });
    expect(b.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(b);
    expect(onToggle).toHaveBeenCalledOnce();
    rerender(<MicButton level={0} state="muted" onToggle={onToggle} />);
    expect(b.getAttribute('aria-pressed')).toBe('true');
    rerender(<MicButton level={0} state="disabled" onToggle={onToggle} />);
    expect((b as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('LangChip', () => {
  it('botón con endónimo y aria-pressed; etiqueta sin onClick', () => {
    render(<LangChip lang="fr" selected onClick={() => {}} />);
    const b = screen.getByRole('button', { name: /Français/ });
    expect(b.getAttribute('aria-pressed')).toBe('true');
    render(<LangChip lang="de" count={3} />);
    expect(screen.queryByRole('button', { name: /Deutsch/ })).toBeNull();
    expect(screen.getByText('3')).toBeTruthy();
  });
});

describe('CaptionLine', () => {
  it('no reanima palabras ya pintadas: los nodos se conservan al crecer el parcial', () => {
    const { container, rerender } = render(<CaptionLine line={l(7, 'with the', 'partial')} />);
    const first = container.querySelectorAll('span')[0];
    rerender(<CaptionLine line={l(7, 'with the Cross of', 'partial')} />);
    const spans = container.querySelectorAll('span');
    expect(spans).toHaveLength(4);
    expect(spans[0]).toBe(first);
    expect(container.querySelector('p')?.textContent).toBe('with the Cross of');
  });
  it('parcial atenuado, final en texto, saltado en cursiva', () => {
    const { container, rerender } = render(<CaptionLine line={l(1, 'hola', 'partial')} />);
    expect(container.querySelector('p')?.className).toContain('text-text/78');
    rerender(<CaptionLine line={l(1, 'hola', 'final')} history />);
    expect(container.querySelector('p')?.className).toContain('text-text-muted');
    rerender(<CaptionLine line={l(1, 'hola', 'final')} />);
    expect(container.querySelector('p')?.className).toContain('text-text');
    rerender(<CaptionLine line={l(2, 'skip', 'final', true)} />);
    expect(container.querySelector('p')?.className).toContain('italic');
    expect(screen.getByLabelText('Saltado')).toBeTruthy();
  });
});

describe('CaptionStack', () => {
  it('actual + 3 anteriores, sin repetir la actual', () => {
    const history = [l(1, 'a'), l(2, 'b'), l(3, 'c'), l(4, 'd'), l(5, 'e')];
    expect(previousLines(l(5, 'e'), history).map((x) => x.seq)).toEqual([2, 3, 4]);
    expect(previousLines(l(6, 'f', 'partial'), history).map((x) => x.seq)).toEqual([3, 4, 5]);
    render(<CaptionStack current={l(6, 'f', 'partial')} history={history} currentTestId="caption-current" />);
    expect(screen.getByTestId('caption-current').textContent).toBe('f');
  });
});

describe('SignalRings', () => {
  it('radios separados y nombre accesible con los oyentes', () => {
    const r = ringRadii([
      { lang: 'en', listeners: 3 },
      { lang: 'fr', listeners: 3 },
      { lang: 'de', listeners: 0 },
    ]);
    const sorted = [...r].sort((a, b) => a - b);
    expect((sorted[1] ?? 0) - (sorted[0] ?? 0)).toBeGreaterThanOrEqual(9);
    expect((sorted[2] ?? 0) - (sorted[1] ?? 0)).toBeGreaterThanOrEqual(9);
    render(<SignalRings rings={[{ lang: 'en', listeners: 2 }]} />);
    expect(screen.getByRole('img', { name: 'English: 2' })).toBeTruthy();
  });
});

describe('QrPanel', () => {
  it('genera los módulos y muestra el código y la URL corta', () => {
    const { size, d } = qrPath('https://radioguia.app/l/OVIEDO');
    expect(size).toBeGreaterThanOrEqual(21);
    expect(d.startsWith('M')).toBe(true);
    render(<QrPanel joinCode="OVIEDO" joinUrl="https://radioguia.app/l/OVIEDO" variant="hero" />);
    expect(screen.getByText('OVIEDO')).toBeTruthy();
    expect(screen.getByText('radioguia.app/l/OVIEDO')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Código QR/ })).toBeTruthy();
  });
});

describe('StatusBanner, CostTicker, PocketMode, EmptyState, Logo, SpeakingWave', () => {
  it('error es role=alert; aviso es role=status', () => {
    render(<StatusBanner tone="error">Sin conexión</StatusBanner>);
    expect(screen.getByRole('alert').textContent).toContain('Sin conexión');
    render(<StatusBanner tone="warn">Reconectando…</StatusBanner>);
    expect(screen.getByRole('status')).toBeTruthy();
  });
  it('coste en céntimos con nombre accesible', () => {
    render(<CostTicker usd={0.031} />);
    expect(screen.getByText('Coste aproximado: 3,1 céntimos')).toBeTruthy();
  });
  it('modo bolsillo: un toque lo quita', () => {
    const onWake = vi.fn();
    render(<PocketMode line={l(1, 'the Victory Cross')} onWake={onWake} />);
    fireEvent.click(screen.getByTestId('pocket-mode'));
    expect(onWake).toHaveBeenCalled();
  });
  it('vacío con título y acción; logo y onda con nombre', () => {
    render(<EmptyState title="Crea tu primer tour en un minuto" action={<button type="button">Nuevo tour</button>} />);
    expect(screen.getByRole('heading', { name: 'Crea tu primer tour en un minuto' })).toBeTruthy();
    render(<Logo animated />);
    expect(screen.getByRole('img', { name: 'Radioguía' })).toBeTruthy();
    render(<SpeakingWave active lang="en" />);
    expect(screen.getByRole('img', { name: 'Traducción sonando' })).toBeTruthy();
  });
});
