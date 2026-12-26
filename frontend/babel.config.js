// babel-preset-expo ya trae Reanimated y el React Compiler; aquí solo se suma
// el macro de Lingui, que convierte t`...` en la búsqueda de la traducción.
module.exports = function configurar(api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: ['@lingui/babel-plugin-lingui-macro'],
  };
};
