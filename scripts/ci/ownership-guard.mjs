#!/usr/bin/env node
// Guardia de propiedad de carpetas (00-COMMON K02/K09). Lee docs/plans/ownership.json.
// Uso en CI:   node scripts/ci/ownership-guard.mjs                (rama de GITHUB_HEAD_REF, ficheros vs origin/main)
// Uso manual:  node scripts/ci/ownership-guard.mjs --branch feat/A-05-x --files a.ts b.ts
// Autoprueba:  node scripts/ci/ownership-guard.mjs --self-test
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const OWNERSHIP_PATH = new URL('../../docs/plans/ownership.json', import.meta.url);

const matches = (file, prefix) => (prefix.endsWith('/') ? file.startsWith(prefix) : file === prefix);
const inGroup = (ownership, group, file) => (ownership[group] ?? []).some((p) => matches(file, p));

/** Dueño de un fichero: 'contracts' manda sobre cualquier flujo; null si nadie lo reclama. */
export function ownerOf(ownership, file) {
  if (inGroup(ownership, 'contracts', file)) return 'contracts';
  for (const agent of ['A', 'B', 'C']) if (inGroup(ownership, agent, file)) return agent;
  if (inGroup(ownership, 'shared', file)) return 'shared';
  return null;
}

/** Devuelve la lista de violaciones ([] = todo bien). */
export function check(ownership, branch, files) {
  if (/^(common|integ)\//.test(branch)) return [];
  const violations = [];
  const contract = /^contract\//.test(branch);
  const feat = branch.match(/^feat\/([ABC])-/);
  if (!contract && !feat) {
    return [
      `Rama "${branch}" con nombre no permitido: usa feat/A-…, feat/B-…, feat/C-…, contract/… (agentes) o integ/… (humanos).`,
    ];
  }
  for (const file of files) {
    const owner = ownerOf(ownership, file);
    if (contract) {
      if (owner !== 'contracts' && file !== 'docs/DECISIONS.md' && file !== 'pnpm-lock.yaml') {
        violations.push(
          `${file}: una rama contract/* solo puede tocar contratos (+ docs/DECISIONS.md y pnpm-lock.yaml).`,
        );
      }
      continue;
    }
    const agent = feat[1];
    if (owner === 'contracts')
      violations.push(`${file}: es un contrato; solo se cambia en una rama contract/* con aprobación humana.`);
    else if (owner === null)
      violations.push(`${file}: no tiene dueño en ownership.json; solo lo pueden tocar ramas common/* o integ/*.`);
    else if (owner !== agent && owner !== 'shared')
      violations.push(`${file}: es del flujo ${owner}; la rama ${branch} es del flujo ${agent}.`);
  }
  return violations;
}

function changedFiles(base) {
  const out = execSync(`git diff --name-only --diff-filter=ACMRD ${base}...HEAD`, { encoding: 'utf8' });
  return out
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

function selfTest(ownership) {
  const cases = [
    ['feat/A-05-sesiones', ['apps/web/src/app/api/v1/sessions/route.ts', 'packages/db/src/schema.ts'], true],
    ['feat/A-05-sesiones', ['apps/web/src/components/brand/logo.tsx'], false],
    ['feat/B-03-segmentador', ['packages/pipeline/src/segmenter.ts', 'pnpm-lock.yaml', 'docs/DECISIONS.md'], true],
    ['feat/B-03-segmentador', ['infra/docker-compose.yml'], false],
    ['feat/C-04-entrada', ['apps/web/src/app/(listener)/l/[code]/page.tsx', 'apps/web/package.json'], true],
    ['feat/C-04-entrada', ['packages/realtime-client/src/api.ts'], false],
    ['feat/A-09-oyente', ['packages/realtime-client/src/livekit/listener.ts'], true],
    ['feat/A-09-oyente', ['packages/realtime-client/src/api.ts'], false],
    ['contract/01-campo-nuevo', ['packages/contracts/src/api.ts', 'docs/DECISIONS.md', 'pnpm-lock.yaml'], true],
    ['contract/01-campo-nuevo', ['packages/contracts/src/api.ts', 'apps/web/src/lib/api-client.ts'], false],
    ['feat/C-01-base', ['docs/BRIEFING.md'], false],
    ['common/K09-ci', ['docs/BRIEFING.md', 'packages/contracts/src/api.ts'], true],
    ['integ/codeowners', ['.github/CODEOWNERS'], true],
    ['arreglo-rapido', ['README.md'], false],
    ['feat/A-12-x', ['docs/plans/BLOCKERS.md', 'docs/plans/status/A.json'], true],
    ['feat/A-12-x', ['docs/plans/status/B.json'], false],
  ];
  let failed = 0;
  for (const [branch, files, ok] of cases) {
    const v = check(ownership, branch, files);
    const pass = (v.length === 0) === ok;
    if (!pass) failed += 1;
    console.log(
      `${pass ? '✓' : '✗'} ${branch} ${files.join(', ')} → ${v.length === 0 ? 'permitido' : 'rechazado'}${pass ? '' : ' (INESPERADO)'}`,
    );
  }
  console.log(`${cases.length - failed}/${cases.length} casos correctos`);
  return failed === 0;
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const ownership = JSON.parse(readFileSync(OWNERSHIP_PATH, 'utf8'));
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) process.exit(selfTest(ownership) ? 0 : 1);
  const bi = args.indexOf('--branch');
  const fi = args.indexOf('--files');
  const branch =
    bi >= 0
      ? args[bi + 1]
      : process.env.GUARD_BRANCH ||
        process.env.GITHUB_HEAD_REF ||
        execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim();
  if (!process.env.GUARD_BRANCH && !process.env.GITHUB_HEAD_REF && bi < 0 && (branch === 'main' || branch === 'HEAD')) {
    console.log('ownership-guard: push a main, nada que comprobar.');
    process.exit(0);
  }
  const files =
    fi >= 0
      ? args.slice(fi + 1).filter((a) => !a.startsWith('--'))
      : changedFiles(process.env.GUARD_BASE ?? 'origin/main');
  const violations = check(ownership, branch, files);
  if (violations.length) {
    console.error(`ownership-guard: ${violations.length} problema(s) en la rama ${branch}:`);
    for (const v of violations) console.error(`  ✗ ${v}`);
    console.error('Reglas: docs/plans/00-COMMON.md K02 y docs/plans/ownership.json.');
    process.exit(1);
  }
  console.log(`ownership-guard: OK (${files.length} ficheros, rama ${branch}).`);
}
