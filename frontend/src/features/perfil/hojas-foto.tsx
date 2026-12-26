import { t } from '@lingui/core/macro';
import { Modal } from 'react-native';

import { HojaOpciones } from '@/components/hoja-opciones';
import { PantallaPermiso, type PuntoPermiso } from '@/components/pantalla-permiso';
import { colors, vivo } from '@/theme';

import type { FlujoFotoPerfil } from './use-foto-perfil';

// Para qué se usa la cámara, antes de pedir el permiso (diseño PermisoSistema).
const PUNTOS_CAMARA: PuntoPermiso[] = vivo([
  {
    icono: 'camara',
    get texto() { return t`Solo para tu foto de perfil`; },
    get fondo() { return colors.tonos.violeta.fondo; },
    get color() { return colors.acento; },
  },
  {
    icono: 'candado',
    get texto() { return t`Quitamos la ubicación y los datos ocultos de la foto`; },
    get fondo() { return colors.tonos.turquesa.fondo; },
    get color() { return colors.verdeAzuladoOscuro; },
  },
  {
    icono: 'escudo',
    get texto() { return t`Puedes desactivarla en Ajustes`; },
    get fondo() { return colors.tonos.ambar.fondo; },
    get color() { return colors.tonos.ambar.color; },
  },
]);

/**
 * Lo que se abre encima al cambiar la foto: la hoja (Tomar foto, Elegir de la
 * galería, Quitar foto) y la pantalla que explica el permiso de cámara.
 */
export function HojasFotoPerfil({ flujo }: { flujo: FlujoFotoPerfil }) {
  const { hoja, permiso } = flujo;
  return (
    <>
      <HojaOpciones visible={hoja.visible} opciones={hoja.opciones} onCerrar={hoja.cerrar} />

      <Modal visible={permiso.aviso !== null} animationType="slide" statusBarTranslucent onRequestClose={permiso.ahoraNo}>
        <PantallaPermiso
          icono="camara"
          titulo={t`Activa la`}
          destacado={t`cámara`}
          descripcion={
            permiso.aviso === 'bloqueado'
              ? t`La cámara está desactivada para Leggal AI. Actívala en los Ajustes del teléfono.`
              : t`La usamos solo cuando tocas Tomar foto. No la abrimos en segundo plano.`
          }
          puntos={PUNTOS_CAMARA}
          textoPermitir={permiso.aviso === 'bloqueado' ? t`Abrir Ajustes` : t`Permitir cámara`}
          onPermitir={() => void permiso.permitir()}
          onAhoraNo={permiso.ahoraNo}
        />
      </Modal>
    </>
  );
}
