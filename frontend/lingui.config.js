// Idiomas de la app: el español es el original (los textos viven en el código)
// y el inglés se traduce en src/locales/en/messages.po.
const { formatter } = require('@lingui/format-po');

/** @type {import('@lingui/conf').LinguiConfig} */
module.exports = {
  sourceLocale: 'es',
  locales: ['es', 'en'],
  catalogs: [{ path: '<rootDir>/src/locales/{locale}/messages', include: ['<rootDir>/src'], exclude: ['**/__tests__/**'] }],
  compileNamespace: 'ts',
  // Sin números de línea: mover código no cambia los archivos de traducción.
  format: formatter({ lineNumbers: false }),
};
