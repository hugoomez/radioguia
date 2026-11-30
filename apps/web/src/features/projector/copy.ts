// Textos del proyector (en español: lo ve el jurado en la sala). Plural sencillo.

export const P = {
  scan: 'Sacad el móvil y escanead',
  noInstall: 'Sin instalar nada. Elegís idioma y escucháis al guía en directo.',
  listeners: (n: number) => (n === 1 ? 'oyente' : 'oyentes'),
  languages: (n: number) => (n === 1 ? 'idioma' : 'idiomas'),
  original: 'voz original',
  costLabel: 'coste de la traducción',
  live: 'EN DIRECTO',
  reconnecting: 'Reconectando…',
  connecting: 'Conectando con la sesión…',
  replay: 'Grabación del ensayo',
  summaryTitle: 'Visita terminada',
  spotlightSub: (langs: number, listeners: number) =>
    `coste de traducción de este tour · ${langs} ${P.languages(langs)} · ${listeners} ${P.listeners(listeners)}`,
  spotlightHardware: 'Radioguías físicas para 30 personas',
  spotlightHardwareValue: '> 1.000 €',
  spotlightUs: 'Radioguía',
  spotlightUsValue: 'céntimos por tour',
} as const;
