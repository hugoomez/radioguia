#!/usr/bin/env node
// Guardia de contratos (00-COMMON K09). Si el PR toca packages/contracts/ o packages/realtime-client/src/api.ts:
//   1) la rama debe ser contract/* (common/* queda exenta: es la fase común que los crea);
//   2) el PR debe estar aprobado por un humano (reviewDecision == APPROVED, vía `gh pr view`).
// El resto de reglas de ficheros (solo contratos en contract/*) las aplica ownership-guard.mjs.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ownership = JSON.parse(readFileSync(new URL('../../docs/plans/ownership.json', import.meta.url), 'utf8'));
const isContract = (f) => ownership.contracts.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p));

export function evaluate({ branch, files, reviewDecision }) {
  const touched = files.filter(isContract);
  if (touched.length === 0) return { ok: true, reason: 'el PR no toca contratos' };
  if (/^common\//.test(branch)) return { ok: true, reason: 'fase común: exenta' };
  if (!/^contract\//.test(branch)) {
    return {
      ok: false,
      reason: `toca contratos (${touched.join(', ')}) desde ${branch}: usa una rama contract/* dedicada`,
    };
  }
  if (reviewDecision !== 'APPROVED') {
    return {
      ok: false,
      reason: `cambio de contrato sin aprobar (reviewDecision=${reviewDecision || 'ninguna'}): necesita la aprobación de un humano (docs/plans/README.md §6.1)`,
    };
  }
  return { ok: true, reason: 'cambio de contrato aprobado' };
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (process.argv.includes('--self-test')) {
    const cases = [
      [{ branch: 'feat/A-01', files: ['packages/db/x.ts'], reviewDecision: '' }, true],
      [{ branch: 'feat/A-01', files: ['packages/contracts/src/api.ts'], reviewDecision: 'APPROVED' }, false],
      [{ branch: 'contract/01-x', files: ['packages/contracts/src/api.ts'], reviewDecision: 'REVIEW_REQUIRED' }, false],
      [{ branch: 'contract/01-x', files: ['packages/realtime-client/src/api.ts'], reviewDecision: 'APPROVED' }, true],
      [{ branch: 'common/K03', files: ['packages/contracts/src/api.ts'], reviewDecision: '' }, true],
    ];
    let bad = 0;
    for (const [input, ok] of cases) {
      const r = evaluate(input);
      if (r.ok !== ok) bad += 1;
      console.log(`${r.ok === ok ? '✓' : '✗'} ${input.branch} → ${r.ok ? 'OK' : 'rechazado'}: ${r.reason}`);
    }
    process.exit(bad ? 1 : 0);
  }
  const branch = process.env.GUARD_BRANCH || process.env.GITHUB_HEAD_REF || '';
  if (!branch) {
    console.log('contract-guard: no es un PR (push a main), nada que comprobar.');
    process.exit(0);
  }
  const base = process.env.GUARD_BASE ?? 'origin/main';
  const files = execSync(`git diff --name-only ${base}...HEAD`, { encoding: 'utf8' }).split('\n').filter(Boolean);
  let reviewDecision = '';
  if (files.some(isContract) && /^contract\//.test(branch)) {
    const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')) : {};
    const pr = event.pull_request?.number;
    reviewDecision = pr
      ? execSync(`gh pr view ${pr} --json reviewDecision --jq .reviewDecision`, { encoding: 'utf8' }).trim()
      : '';
  }
  const r = evaluate({ branch, files, reviewDecision });
  console[r.ok ? 'log' : 'error'](`contract-guard: ${r.ok ? 'OK' : 'ERROR'} — ${r.reason}`);
  process.exit(r.ok ? 0 : 1);
}
