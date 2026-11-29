import { describe, expect, it } from 'vitest';
import { GET } from './route';

describe('GET /api/v1/health', () => {
  it('responde 200 con ok, version y mock', async () => {
    const res = GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, mock: process.env.NEXT_PUBLIC_MOCK_API === '1' });
    expect(typeof body.version).toBe('string');
  });
});
