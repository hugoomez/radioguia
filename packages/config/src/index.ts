/** Configuración compartida del monorepo. Dueño: A (ver docs/plans/ownership.json). */
export const packageName = '@radioguia/config' as const;

/** Opciones del compilador que todos los paquetes heredan y que no se deben relajar. */
export const REQUIRED_COMPILER_OPTIONS = {
  strict: true,
  noUncheckedIndexedAccess: true,
  exactOptionalPropertyTypes: false,
  moduleResolution: 'bundler',
  target: 'ES2023',
  verbatimModuleSyntax: true,
} as const;
