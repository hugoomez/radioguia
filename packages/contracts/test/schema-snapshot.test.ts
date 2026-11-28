import { describe, expect, it } from 'vitest';
import { allSchemas, toJsonSchema } from '../src/index';

// Si este test falla, has cambiado un contrato. Eso exige una rama contract/* y la aprobación de un humano
// (docs/plans/README.md §6.1). Solo entonces: `pnpm --filter @radioguia/contracts test -u` y commitea el snapshot.
const MESSAGE = 'Cambio de contrato: necesita rama contract/* y aprobación humana';

describe('snapshot de JSON Schema', () => {
  for (const [name, schema] of Object.entries(allSchemas())) {
    it(name, async () => {
      const json = `${JSON.stringify(toJsonSchema(name, schema), null, 2)}\n`;
      await expect(json, MESSAGE).toMatchFileSnapshot(`./__snapshots__/schema/${name}.json`);
    });
  }

  it('lista de esquemas exportados', async () => {
    await expect(`${Object.keys(allSchemas()).join('\n')}\n`, MESSAGE).toMatchFileSnapshot(
      './__snapshots__/schema/_index.txt',
    );
  });
});
