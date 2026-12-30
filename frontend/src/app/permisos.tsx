import { t } from '@lingui/core/macro';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { Boton } from '@/components/boton';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { CLAVES, consultarRoles, guardarPermisos } from '@/features/administracion/api';
import { MODULOS, nivelesPermitidos, type Nivel, type Permisos } from '@/features/administracion/catalogo';
import type { RolConPermisos } from '@/features/administracion/contrato';
import { ChipFiltro, EncabezadoAdmin, FilaFiltros, GrupoFilas, SEPARADOR_FILA } from '@/features/administracion/piezas';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing, vivo } from '@/theme';

const NIVELES: { nivel: Nivel; titulo: string }[] = [
  { nivel: 'ver', get titulo() { return t`Ver`; } },
  { nivel: 'editar', get titulo() { return t`Editar`; } },
  { nivel: 'ninguno', get titulo() { return t`Ninguno`; } },
];

// Color de la opción elegida, como en el diseño (.sb.on, .ed y .no).
const ELEGIDO: Record<Nivel, { fondo: string; texto: string }> = vivo({
  ver: { get fondo() { return colors.superficie; }, get texto() { return colors.texto; } },
  editar: { get fondo() { return colors.acentoFondo; }, get texto() { return colors.sobreOscuro; } },
  ninguno: { get fondo() { return colors.tonos.rosa.fondo; }, get texto() { return colors.tonos.rosa.fuerte; } },
});

const volver = () => (router.canGoBack() ? router.back() : router.replace('/administrar-empresa'));
const iguales = (a: Permisos, b: Permisos) => MODULOS.every(({ clave }) => a[clave] === b[clave]);

// "Permisos por rol" (F39, diseño Permisos): una pestaña por rol y la matriz
// de módulos con Ver, Editar y Ninguno. Lo que no se puede dar aparece
// bloqueado (docs/api/permisos.md): Aprobar respuestas IA fuera de Abogado/a y
// Administrador, Administración del Administrador y Editar en Auditoría.
// Los cambios de todos los roles se guardan juntos con "Guardar cambios".
export default function PermisosPorRol() {
  const { top, bottom } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const roles = useQuery({ queryKey: CLAVES.roles, queryFn: consultarRoles });
  const [rolActivo, setRolActivo] = useState('abogado');
  const [cambios, setCambios] = useState<Record<string, Permisos>>({});

  const original = (clave: string) => roles.data?.find((r) => r.clave === clave)?.permisos;
  const pendientes = Object.entries(cambios).filter(([clave, permisos]) => {
    const antes = original(clave);
    return antes && !iguales(antes, permisos);
  });

  const guardar = useMutation({
    mutationFn: () => Promise.all(pendientes.map(([clave, permisos]) => guardarPermisos(clave, permisos))),
    onSuccess: (guardados) => {
      cliente.setQueryData<RolConPermisos[]>(CLAVES.roles, (lista) => lista?.map((r) => guardados.find((g) => g.clave === r.clave) ?? r));
      void cliente.invalidateQueries({ queryKey: CLAVES.misPermisos });
      setCambios({});
      avisar(t`Permisos guardados`, 'exito');
    },
    onError: avisarFallo,
  });

  // Salir con cambios sin guardar: pregunta antes de perderlos.
  usePreventRemove(pendientes.length > 0 && !guardar.isPending, ({ repeat }) =>
    Alert.alert(t`¿Salir sin guardar?`, t`Los cambios en los permisos se perderán.`, [
      { text: t`Seguir editando`, style: 'cancel' },
      {
        text: t`Salir`,
        style: 'destructive',
        onPress: () => {
          setCambios({});
          repeat();
        },
      },
    ]),
  );

  const estado = usePantallaDeEstado(roles, { onVolver: volver });
  if (estado) return estado;

  const rol = roles.data?.find((r) => r.clave === rolActivo);
  const permisos = cambios[rolActivo] ?? rol?.permisos;

  function elegir(modulo: (typeof MODULOS)[number]['clave'], nivel: Nivel) {
    if (!permisos) return;
    setCambios((antes) => ({ ...antes, [rolActivo]: { ...permisos, [modulo]: nivel } }));
  }

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <EncabezadoAdmin texto={t`Permisos`} destacado={t`por rol`} respaldo="/administrar-empresa" />

      <FilaFiltros>
        {(roles.data ?? []).map((r) => (
          <ChipFiltro key={r.clave} texto={r.nombre} elegido={r.clave === rolActivo} onPress={() => setRolActivo(r.clave)} />
        ))}
      </FilaFiltros>

      <ScrollView contentContainerStyle={{ paddingBottom: spacing.md }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xs }}>
          <Texto variante="seccion">{t`Módulo`}</Texto>
          <Texto variante="seccion">{t`Acceso`}</Texto>
        </View>
        {!rol || !permisos ? (
          <Texto variante="nota" style={{ paddingHorizontal: spacing.lg }}>
            {t`Cargando permisos…`}
          </Texto>
        ) : (
          <Aparecer key={rolActivo}>
            <GrupoFilas>
              {MODULOS.map(({ clave, nombre }, i) => {
                const permitidos = nivelesPermitidos(rolActivo, clave);
                const bloqueado = permitidos.length === 1;
                return (
                  <View key={clave} style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingLeft: 12, paddingRight: 8 }, i > 0 && SEPARADOR_FILA]}>
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Texto variante="cuerpo" style={{ flexShrink: 1, fontFamily: fontFamily.bold, fontSize: 13, lineHeight: 16 }}>
                        {nombre}
                      </Texto>
                      {bloqueado && <Icono nombre="candado" tamano={12} color={colors.textoSecundario} />}
                    </View>
                    <View accessibilityRole="radiogroup" accessibilityLabel={nombre} style={{ flexDirection: 'row', gap: 2, padding: 3, borderRadius: 12, backgroundColor: colors.superficieSuave }}>
                      {NIVELES.map(({ nivel, titulo }) => {
                        const elegido = permisos[clave] === nivel;
                        const posible = permitidos.includes(nivel);
                        return (
                          <Presionable
                            key={nivel}
                            accessibilityRole="radio"
                            accessibilityLabel={`${nombre}: ${titulo}${posible ? '' : t`, bloqueado`}`}
                            accessibilityState={{ checked: elegido, disabled: !posible }}
                            disabled={!posible}
                            onPress={() => elegir(clave, nivel)}
                            style={{
                              height: 36,
                              minWidth: 44,
                              paddingHorizontal: 8,
                              borderRadius: 9,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: elegido ? ELEGIDO[nivel].fondo : 'transparent',
                              boxShadow: elegido && nivel === 'ver' ? '0 4px 10px -6px rgba(60,40,140,0.6)' : undefined,
                            }}>
                            <Texto variante="nota" style={{ fontSize: 11, fontFamily: fontFamily.bold, color: elegido ? ELEGIDO[nivel].texto : colors.textoSecundario }}>
                              {titulo}
                            </Texto>
                          </Presionable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </GrupoFilas>
          </Aparecer>
        )}

        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginHorizontal: spacing.md, marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: colors.tonos.violeta.fondo }}>
          <Icono nombre="escudo" tamano={16} color={colors.tonos.violeta.fuerte} />
          <Texto variante="nota" style={{ flex: 1, fontSize: 13, lineHeight: 19, color: colors.tonos.violeta.fuerte }}>
            {t`Solo abogados y administradores pueden aprobar contenido generado por IA.`}
          </Texto>
        </View>
      </ScrollView>

      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: bottom + spacing.md }}>
        <Boton
          titulo={pendientes.length > 1 ? t`Guardar cambios (${pendientes.length} roles)` : t`Guardar cambios`}
          deshabilitado={pendientes.length === 0}
          cargando={guardar.isPending}
          onPress={() => guardar.mutate()}
        />
      </View>
    </View>
  );
}
