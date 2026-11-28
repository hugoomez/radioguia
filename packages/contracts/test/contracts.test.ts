import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ApiError,
  allSchemas,
  CONTRACTS_VERSION,
  decodeMessage,
  encodeMessage,
  IDENTITY,
  JOIN_CODE_ALPHABET,
  JoinCodeSchema,
  type RealtimeMessage,
  RealtimeMessageSchema,
  roomName,
  TRACK,
} from '../src/index';

const fixture = (kind: 'valid' | 'invalid', name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${kind}/${name}.json`, import.meta.url), 'utf8'));

const schemas = allSchemas();

describe('fixtures de contrato', () => {
  it('hay un fixture válido y uno inválido por cada esquema exportado (y ninguno huérfano)', () => {
    const names = Object.keys(schemas).sort();
    for (const kind of ['valid', 'invalid'] as const) {
      const files = readdirSync(new URL(`./fixtures/${kind}/`, import.meta.url))
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.replace(/\.json$/, ''))
        .sort();
      expect(files, kind).toEqual(names);
    }
  });

  for (const [name, schema] of Object.entries(schemas)) {
    it(`${name}: acepta el válido y rechaza el inválido`, () => {
      const ok = schema.safeParse(fixture('valid', name));
      expect(ok.success, ok.success ? '' : JSON.stringify(ok.error.issues)).toBe(true);
      expect(schema.safeParse(fixture('invalid', name)).success).toBe(false);
    });
  }
});

describe('codec', () => {
  const caption = fixture('valid', 'CaptionEventSchema') as RealtimeMessage;
  const status = fixture('valid', 'StatusEventSchema') as RealtimeMessage;

  it('ida y vuelta conserva el mensaje', () => {
    for (const msg of [caption, status]) {
      expect(decodeMessage(encodeMessage(msg))).toEqual(RealtimeMessageSchema.parse(msg));
    }
  });

  it('decodeMessage devuelve null con basura, JSON no válido o mensajes que no cumplen el esquema', () => {
    expect(decodeMessage(new Uint8Array([0xff, 0xfe, 0x00]))).toBeNull();
    expect(decodeMessage(new TextEncoder().encode('{no es json'))).toBeNull();
    expect(decodeMessage(new TextEncoder().encode('{"v":1,"type":"hello"}'))).toBeNull();
    expect(decodeMessage(new TextEncoder().encode('null'))).toBeNull();
  });

  it('un mensaje con el texto máximo cabe en 15 KB', () => {
    const big = { ...(caption as object), text: 'é'.repeat(600) } as RealtimeMessage;
    expect(encodeMessage(big).byteLength).toBeLessThan(15 * 1024);
  });
});

describe('constantes', () => {
  it('versión, nombres de sala, identidades y pistas', () => {
    expect(CONTRACTS_VERSION).toBe(1);
    expect(roomName('a1b2c3d4e5f6')).toBe('rg_a1b2c3d4e5f6');
    expect(IDENTITY.guide('u1')).toBe('guide_u1');
    expect(TRACK.translated('en')).toBe('tr-en');
  });

  it('el alfabeto de códigos generados no tiene caracteres ambiguos y sus códigos validan', () => {
    for (const c of '01OIL') expect(JOIN_CODE_ALPHABET).not.toContain(c);
    expect(JoinCodeSchema.safeParse(JOIN_CODE_ALPHABET.slice(0, 6)).success).toBe(true);
  });

  it('ApiError lleva código, estado y detalles', () => {
    const e = new ApiError('SESSION_FULL', 'El grupo está completo', 409, { max: 150 });
    expect(e).toBeInstanceOf(Error);
    expect([e.code, e.status, e.message]).toEqual(['SESSION_FULL', 409, 'El grupo está completo']);
  });
});
