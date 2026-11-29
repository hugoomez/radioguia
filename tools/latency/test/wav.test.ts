import { describe, expect, it } from 'vitest';
import { concatPcm, encodeWav } from '../src/wav';

describe('encodeWav', () => {
  it('cabecera PCM 16 bits mono y datos little-endian', () => {
    const wav = encodeWav(concatPcm([new Int16Array([1, -2]), new Int16Array([3])]), 48000);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(48000);
    expect(wav.readUInt32LE(40)).toBe(6);
    expect([wav.readInt16LE(44), wav.readInt16LE(46), wav.readInt16LE(48)]).toEqual([1, -2, 3]);
  });
});
