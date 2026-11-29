import { describe, expect, it } from 'vitest';
import { ConfigError, DEV_WORKER_SECRET, loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('sin clave de Soniox usa motores mock y el secreto de desarrollo', () => {
    const cfg = loadConfig({ SONIOX_API_KEY: '', STT_ENGINE: '', TTS_PROVIDER: '' });
    expect(cfg.sttEngine).toBe('mock');
    expect(cfg.ttsProvider).toBe('mock');
    expect(cfg.workerSecret).toBe(DEV_WORKER_SECRET);
    expect(cfg.devSecret).toBe(true);
    expect(cfg.port).toBe(8787);
  });

  it('con clave de Soniox usa la cascada por defecto', () => {
    const cfg = loadConfig({ SONIOX_API_KEY: 'k', PORT: '9000', UPLINK_MS: '80', CONDENSE_LLM: 'on' });
    expect(cfg.sttEngine).toBe('soniox-cascade');
    expect(cfg.ttsProvider).toBe('soniox');
    expect(cfg.port).toBe(9000);
    expect(cfg.uplinkMs).toBe(80);
    expect(cfg.condenseLlm).toBe(true);
  });

  it('mensaje claro si falta algo', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/WORKER_SHARED_SECRET/);
    expect(() => loadConfig({ STT_ENGINE: 'soniox-cascade' })).toThrow(/SONIOX_API_KEY/);
    expect(() => loadConfig({ TTS_PROVIDER: 'cartesia' })).toThrow(/CARTESIA_API_KEY/);
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(ConfigError);
    expect(() => loadConfig({ WORKER_SHARED_SECRET: 'corto' })).toThrow(/16 caracteres/);
  });
});
