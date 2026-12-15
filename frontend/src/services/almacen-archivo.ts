import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { StateStorage } from 'zustand/middleware';

// Para datos grandes de este teléfono (el historial del asistente). El almacén
// seguro tiene un límite de ~2 KB por valor y no alcanza. Cada clave es un
// archivo en la carpeta privada de la app: otras apps no pueden leerlo y el
// sistema lo cifra junto con el resto del teléfono. En web, localStorage.
const archivo = (clave: string) => new File(Paths.document, `${clave}.json`);

export const almacenArchivo: StateStorage =
  Platform.OS === 'web'
    ? {
        getItem: (clave) => globalThis.localStorage?.getItem(clave) ?? null,
        setItem: (clave, valor) => globalThis.localStorage?.setItem(clave, valor),
        removeItem: (clave) => globalThis.localStorage?.removeItem(clave),
      }
    : {
        getItem: async (clave) => {
          const a = archivo(clave);
          return a.exists ? a.text() : null;
        },
        setItem: async (clave, valor) => {
          await archivo(clave).write(valor);
        },
        removeItem: (clave) => {
          const a = archivo(clave);
          if (a.exists) a.delete();
        },
      };
