/**
 * Deja que un estilo guardado en una constante siga cambiando con el tema.
 *
 * En desarrollo, React Native congela el `style` de cada vista la primera vez
 * que se dibuja (deepFreezeAndThrowOnMutationInDev): sus `get` quedan fijos en
 * el color de ese momento y cambiarle el color lanza un error. Así, al pasar a
 * oscuro, los textos y botones seguían con los colores del tema claro (letra
 * oscura sobre fondo oscuro en el celular; en la app publicada no pasa porque
 * no congela). React Native no congela lo que ya está sellado, y un objeto
 * sellado sí deja cambiar sus valores: por eso se sella todo, también lo de
 * adentro. Toda constante del módulo con un color del tema va envuelta en esto
 * (la prueba theme/__tests__/tema-test.ts lo revisa).
 */
export function vivo<T>(objeto: T): T {
  if (objeto && typeof objeto === 'object' && !Object.isSealed(objeto)) {
    // Primero lo de adentro: los `get` se leen solo para recorrerlos, sin guardarlos.
    for (const clave of Object.keys(objeto)) {
      const descriptor = Object.getOwnPropertyDescriptor(objeto, clave);
      if (descriptor && 'value' in descriptor) vivo(descriptor.value);
    }
    Object.seal(objeto);
  }
  return objeto;
}
