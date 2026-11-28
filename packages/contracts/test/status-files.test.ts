import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AgentStatusSchema } from '../src/index';

describe('docs/plans/status/*.json', () => {
  for (const agent of ['A', 'B', 'C'] as const) {
    it(`${agent}.json valida con AgentStatusSchema`, () => {
      const raw = JSON.parse(
        readFileSync(new URL(`../../../docs/plans/status/${agent}.json`, import.meta.url), 'utf8'),
      );
      const parsed = AgentStatusSchema.parse(raw);
      expect(parsed.agent).toBe(agent);
    });
  }
});
