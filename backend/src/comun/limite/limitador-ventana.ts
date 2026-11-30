/**
 * Límite de usos por clave en una ventana deslizante, en la memoria del
 * proceso. Sirve para rutas baratas que se llaman mientras la persona escribe
 * (B33), donde guardar cada consulta en la base sería más caro que la consulta
 * misma. Con varias instancias cada una cuenta por su lado: B12 lo pasará a
 * Redis junto con el resto de los límites.
 */
export class LimitadorVentana {
  private readonly usos = new Map<string, number[]>();

  constructor(
    private readonly maximo: number,
    private readonly ventanaMs: number,
    private readonly limpiarDesde = 10_000,
  ) {}

  /**
   * Cuenta un uso de la clave. Devuelve null si entra en el límite, o los
   * milisegundos que faltan para que se libere uno (para `Retry-After`).
   */
  registrar(clave: string, ahora = Date.now()): number | null {
    const desde = ahora - this.ventanaMs;
    const recientes = (this.usos.get(clave) ?? []).filter((t) => t > desde);
    if (recientes.length >= this.maximo) {
      this.usos.set(clave, recientes);
      return recientes[0] + this.ventanaMs - ahora;
    }
    recientes.push(ahora);
    this.usos.set(clave, recientes);
    // Sin esto el mapa crecería con cada persona que alguna vez consultó.
    if (this.usos.size > this.limpiarDesde) {
      this.limpiar(desde);
    }
    return null;
  }

  private limpiar(desde: number) {
    for (const [clave, marcas] of this.usos) {
      if (marcas[marcas.length - 1] <= desde) {
        this.usos.delete(clave);
      }
    }
  }
}
