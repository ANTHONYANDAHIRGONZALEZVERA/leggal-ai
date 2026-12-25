import { t } from '@lingui/core/macro';
import { Modal } from 'react-native';

import { PantallaPermiso, type PuntoPermiso } from '@/components/pantalla-permiso';
import { colors, vivo } from '@/theme';

import type { useMicrofono } from './use-microfono';

// Para qué se usa el micrófono, antes de pedir el permiso (diseño PermisoSistema).
const PUNTOS_MICROFONO: PuntoPermiso[] = vivo([
  {
    icono: 'microfono',
    get texto() { return t`Consultas por voz al asistente`; },
    get fondo() { return colors.tonos.violeta.fondo; },
    get color() { return colors.acento; },
  },
  {
    icono: 'documento',
    get texto() { return t`Dictado de notas en cada caso`; },
    get fondo() { return colors.tonos.turquesa.fondo; },
    get color() { return colors.verdeAzuladoOscuro; },
  },
  {
    icono: 'escudo',
    get texto() { return t`Puedes desactivarlo en Ajustes`; },
    get fondo() { return colors.tonos.ambar.fondo; },
    get color() { return colors.tonos.ambar.color; },
  },
]);

/** La pantalla de permiso del micrófono, igual desde Inicio y desde el chat. */
export function ModalPermisoMicrofono({ microfono }: { microfono: ReturnType<typeof useMicrofono> }) {
  const bloqueado = microfono.aviso === 'bloqueado';
  return (
    <Modal
      visible={microfono.aviso !== null}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={microfono.ahoraNo}>
      <PantallaPermiso
        icono="microfono"
        titulo={t`Activa el`}
        destacado={t`micrófono`}
        descripcion={
          bloqueado
            ? t`El micrófono está desactivado para Leggal AI. Actívalo en los Ajustes del teléfono.`
            : t`Lo usamos solo cuando tocas el botón de voz. No grabamos en segundo plano.`
        }
        puntos={PUNTOS_MICROFONO}
        textoPermitir={bloqueado ? t`Abrir Ajustes` : t`Permitir micrófono`}
        onPermitir={() => void microfono.permitir()}
        onAhoraNo={microfono.ahoraNo}
      />
    </Modal>
  );
}
