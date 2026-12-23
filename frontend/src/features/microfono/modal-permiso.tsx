import { Modal } from 'react-native';

import { PantallaPermiso, type PuntoPermiso } from '@/components/pantalla-permiso';
import { colors } from '@/theme';

import type { useMicrofono } from './use-microfono';

// Para qué se usa el micrófono, antes de pedir el permiso (diseño PermisoSistema).
const PUNTOS_MICROFONO: PuntoPermiso[] = [
  { icono: 'microfono', texto: 'Consultas por voz al asistente', get fondo() { return colors.tonos.violeta.fondo; }, get color() { return colors.acento; } },
  { icono: 'documento', texto: 'Dictado de notas en cada caso', get fondo() { return colors.tonos.turquesa.fondo; }, get color() { return colors.verdeAzuladoOscuro; } },
  { icono: 'escudo', texto: 'Puedes desactivarlo en Ajustes', get fondo() { return colors.tonos.ambar.fondo; }, get color() { return colors.tonos.ambar.color; } },
];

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
        titulo="Activa el"
        destacado="micrófono"
        descripcion={
          bloqueado
            ? 'El micrófono está desactivado para Leggal AI. Actívalo en los Ajustes del teléfono.'
            : 'Lo usamos solo cuando tocas el botón de voz. No grabamos en segundo plano.'
        }
        puntos={PUNTOS_MICROFONO}
        textoPermitir={bloqueado ? 'Abrir Ajustes' : 'Permitir micrófono'}
        onPermitir={() => void microfono.permitir()}
        onAhoraNo={microfono.ahoraNo}
      />
    </Modal>
  );
}
