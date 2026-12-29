import { View } from 'react-native';

import { Boton } from './boton';
import { IlustracionVacia, type TemaIlustracion } from './ilustracion-vacia';
import { Texto } from './texto';
import { TituloDestacado } from './titulo-destacado';

type Accion = { titulo: string; onPress: () => void };

type Props = {
  texto: string;
  destacado: string;
  descripcion: string;
  accion?: Accion;
  /** Qué dibujo: carpeta (listas) o calendario (Agenda). */
  tema?: TemaIlustracion;
  /** Más chico donde hay poco espacio (la Agenda tiene la semana arriba). */
  anchoIlustracion?: number;
};

/**
 * "Estado vacío": la ilustración de línea, el título, por qué no hay nada y
 * qué hacer. Sirve para cualquier lista (casos, clientes, documentos, agenda…).
 */
export function EstadoVacio({ texto, destacado, descripcion, accion, tema, anchoIlustracion }: Props) {
  return (
    // Ocupa el alto que deja la lista y se centra en él.
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
        <IlustracionVacia tema={tema} ancho={anchoIlustracion} />
      </View>
      <TituloDestacado texto={texto} destacado={destacado} style={{ justifyContent: 'center' }} />
      <Texto variante="nota" style={{ textAlign: 'center', maxWidth: 300 }}>
        {descripcion}
      </Texto>
      {accion && (
        <Boton
          titulo={accion.titulo}
          variante="blanco"
          onPress={accion.onPress}
          style={{ alignSelf: 'stretch', marginTop: 10 }}
        />
      )}
    </View>
  );
}
