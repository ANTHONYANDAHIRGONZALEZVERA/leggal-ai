# Frontend (Expo)
- Expo Router, TypeScript, TanStack Query, Zustand.
- Reutilizar componentes y tokens del tema; no duplicar estilos.
- Tema claro y oscuro: nada de colores escritos a mano; usar `colors` y
  `gradients` de `@/theme` (si falta uno, agregarlo a las DOS paletas en
  `theme/colors.ts`). Leer `colors.x` al dibujar: en una constante del módulo
  solo objetos (`colors.tonos.violeta`) o un `get`, si no queda el color de al
  abrir la app. Esa constante va envuelta en `vivo(...)` de `@/theme`: en
  desarrollo React Native congela los estilos y el `get` quedaría fijo. La prueba `theme/__tests__/tema-test.ts` lo revisa. Fondo con
  letra blanca: `colors.inverso` o `colors.acentoFondo`, nunca `colors.texto`
  ni `colors.acento` (en oscuro son claros).
- Español e inglés con Lingui: los textos se escriben en español con `t` de
  `@lingui/core/macro` (`` t`Guardar` ``) y se leen al dibujar, igual que los
  colores. En una constante del módulo, un `get` que devuelva el `t`, o `msg`
  y luego `i18n._(...)`; en zod, `error` como función que devuelve el `t`.
  Nunca comparar contra un texto traducido (comparar claves o números).
  Nada de `plural` de Lingui (usa `Intl.PluralRules`, que Hermes no trae):
  dos textos, `n === 1 ? ... : ...`. Fechas con `utils/calendario.ts`.
  Después de agregar textos: `npm run idiomas` y traducir
  `src/locales/en/messages.po`. Las pruebas en `idioma-test.ts` vigilan estas
  reglas. Lo que llega del servidor queda en español.
- Animaciones con Reanimated y Skia; respetar "reducir movimiento".
- Pruebas: Jest + React Native Testing Library; flujos completos con Maestro.
- Usar las skills de Expo (plugin expo@anthropic-plugin-directory) para estructura,
  navegación, animaciones y compilación con EAS.

## Optimización (siempre, en cada cambio)
Antes de dar por terminada una pantalla o componente, revisar su rendimiento:
- Animar solo `transform` y `opacity`, en el hilo de UI (Reanimated). Nada de
  `setState` por cuadro.
- Pausar lo que no se ve: las pestañas nativas dejan las pantallas montadas
  (usar `useIsFocused` y la prop `pausada` de Esfera, Anillo y Ondas). Al
  reanudar, seguir sin salto (`bucleDesde` en `src/utils/animacion.ts`).
- Si una animación depende de una medida (`onLayout`), usar valores
  compartidos (`withRepeat`/`withTiming`): en Android, una animación CSS
  agregada después de montar no arranca. Medir en la vista animada.
- Listas largas con `FlatList`/`FlashList`; consultas con caché de TanStack
  Query (`staleTime`) y sin reintentos donde cuentan para un límite.
- En Jest las animaciones no corren: probar el cálculo y confirmar en el
  teléfono.
