import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useDeferredValue, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CampoBusqueda } from '@/components/campo-busqueda';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { CLAVES, consultarMiembros } from '@/features/administracion/api';
import type { Miembro } from '@/features/administracion/contrato';
import { contarMiembros, filtrarMiembros, FILTROS_ROL } from '@/features/administracion/miembros';
import { AvatarMiembro, ChipFiltro, EncabezadoAdmin, EtiquetaRol, FilaFiltros, Seccion } from '@/features/administracion/piezas';
import { colors, fontFamily, gradients, spacing } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/administrar-empresa'));

// "Miembros y roles" (F36, diseño Miembros): buscar por nombre o @usuario,
// filtrar por rol y entrar al detalle de cada persona.
export default function Miembros() {
  const { top, bottom } = useSafeAreaInsets();
  const [busqueda, setBusqueda] = useState('');
  const [rol, setRol] = useState<string | null>(null);
  // Mientras escribe, la lista se filtra sin frenar el teclado.
  const busquedaDiferida = useDeferredValue(busqueda);
  const miembros = useQuery({ queryKey: CLAVES.miembros, queryFn: consultarMiembros });
  const estado = usePantallaDeEstado(miembros, { onVolver: volver });
  if (estado) return estado;

  const lista = filtrarMiembros(miembros.data ?? [], busquedaDiferida, rol);

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <EncabezadoAdmin texto={t`Miembros`} destacado={t`y roles`} respaldo="/administrar-empresa" />

      <CampoBusqueda
        valor={busqueda}
        onCambiar={setBusqueda}
        placeholder={t`Buscar por nombre o @usuario`}
        accessibilityLabel={t`Buscar miembro`}
      />

      <FilaFiltros style={{ paddingTop: spacing.sm }}>
        {FILTROS_ROL.map((f) => (
          <ChipFiltro key={f.titulo} texto={f.titulo} elegido={rol === f.clave} onPress={() => setRol(f.clave)} />
        ))}
      </FilaFiltros>

      <Seccion>{miembros.data ? contarMiembros(lista.length) : t`Cargando…`}</Seccion>
      <FlatList
        data={lista}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => <FilaMiembro miembro={item} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ gap: 8, paddingHorizontal: spacing.md, paddingBottom: bottom + spacing.xl }}
        ListEmptyComponent={
          miembros.data ? (
            <Texto variante="subtitulo" style={{ textAlign: 'center', paddingTop: spacing.lg }}>
              {t`Nadie coincide con tu búsqueda.`}
            </Texto>
          ) : undefined
        }
      />
    </View>
  );
}

function FilaMiembro({ miembro }: { miembro: Miembro }) {
  const { id, nombre, nombreUsuario, rol, estado, esYo } = miembro;
  const activo = estado === 'activa';
  const linea = [nombreUsuario && `@${nombreUsuario}`, activo ? t`Activo` : t`Suspendido`].filter(Boolean).join(' · ');
  return (
    <Presionable
      accessibilityLabel={`${nombre}${esYo ? t` (tú)` : ''}, ${rol.nombre}, ${activo ? t`activo` : t`suspendido`}`}
      onPress={() => router.push({ pathname: '/miembro/[id]', params: { id } })}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        borderRadius: 18,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
      }}>
      <AvatarMiembro nombre={nombre} clave={rol.clave} activo={activo} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Texto variante="cuerpo" numberOfLines={1} style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
          {nombre}
          {esYo && <Texto variante="nota">{' '}{t`(tú)`}</Texto>}
        </Texto>
        <Texto variante="nota" numberOfLines={1}>
          {linea}
        </Texto>
      </View>
      <EtiquetaRol clave={rol.clave} nombre={rol.nombre} />
    </Presionable>
  );
}
