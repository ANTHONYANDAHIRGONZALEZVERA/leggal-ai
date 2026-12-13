import { randomInt, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import type { ClaveRolBase } from './../src/permisos/catalogo';
import type { PrismaClient } from './../src/generated/prisma/client';
import { bdAdmin } from './bd-admin';

// Ayudas comunes de las e2e de administración de la empresa (B38, B40, B41 y
// B42): registrar personas, crear empresas y meter miembros con códigos
// reales. Cada archivo usa su propio dominio de correo, para que la limpieza
// de uno no borre lo de otro cuando corren en paralelo.

export interface Sesion {
  tokenAcceso: string;
  tokenRefresco: string;
  usuario: { id: string; correo: string };
}

export interface Empresa {
  id: string;
  admin: Sesion;
}

export interface CodigoCreado {
  id: string;
  codigo: string;
  estado: string;
  usos: number;
  rol: { id: string; codigo: string | null; nombre: string };
}

export class AyudasEmpresa {
  private constructor(
    readonly app: INestApplication<App>,
    readonly prisma: PrismaClient,
    private readonly dominio: string,
  ) {}

  /**
   * Levanta la app completa contra el PostgreSQL de Docker. `preparar` permite
   * reemplazar un proveedor (la prueba de humo de la IA usa el real).
   */
  static async iniciar(
    dominio: string,
    preparar: (modulo: TestingModuleBuilder) => TestingModuleBuilder = (m) => m,
  ): Promise<AyudasEmpresa> {
    const modulo = await preparar(
      Test.createTestingModule({ imports: [AppModule] }),
    ).compile();
    const app = modulo.createNestApplication<INestApplication<App>>();
    await app.init();
    return new AyudasEmpresa(app, bdAdmin(), dominio);
  }

  http = () => request(this.app.getHttpServer());

  con = (peticion: request.Test, token: string) =>
    peticion.set('Authorization', `Bearer ${token}`);

  async registrar(nombre = 'Andrea Ruiz Mora'): Promise<Sesion> {
    const { body } = await this.http()
      .post('/auth/register')
      .send({
        nombre,
        correo: `persona.${randomUUID()}${this.dominio}`,
        contrasena: 'Lunes.Claro.2026',
        aceptaTerminos: true,
      })
      .expect(201);
    return body as Sesion;
  }

  /** RUC de sociedad (tercer dígito 9, sin verificador) distinto en cada llamada. */
  rucNuevo = () => `179${String(randomInt(0, 10_000_000)).padStart(7, '0')}001`;

  /** Empresa nueva; su creador queda como Administrador con el tid en el token. */
  async empresaNueva(
    razonSocial = 'Estudio de prueba',
    creador?: Sesion,
  ): Promise<Empresa> {
    const persona = creador ?? (await this.registrar());
    const { body } = await this.con(
      this.http().post('/tenants'),
      persona.tokenAcceso,
    )
      .send({
        tipo: 'empresa',
        razonSocial,
        ruc: this.rucNuevo(),
        tamanoEquipo: '6-20',
      })
      .expect(201);
    return { id: body.empresa.id, admin: body as Sesion };
  }

  async rolId(tenantId: string, clave: ClaveRolBase): Promise<string> {
    const rol = await this.prisma.rol.findUniqueOrThrow({
      where: { tenantId_clave: { tenantId, clave } },
    });
    return rol.id;
  }

  async generar(
    empresa: Empresa,
    datos: Record<string, unknown> = {},
    clave: ClaveRolBase = 'abogado',
  ): Promise<CodigoCreado> {
    const { body } = await this.con(
      this.http().post('/invitations'),
      empresa.admin.tokenAcceso,
    )
      .send({ rolId: await this.rolId(empresa.id, clave), ...datos })
      .expect(201);
    return body.invitacion as CodigoCreado;
  }

  /** Una persona (nueva si no se da) canjea el código. */
  async canjear(codigo: string, persona?: Sesion) {
    const quien = persona ?? (await this.registrar());
    const { body } = await this.con(
      this.http().post('/invitations/redeem'),
      quien.tokenAcceso,
    )
      .send({ codigo })
      .expect(201);
    return {
      persona: quien,
      solicitudId: body.solicitud.id as string,
      sesion: body.sesion as Sesion | null,
    };
  }

  /**
   * Alguien ya dentro de la empresa con ese rol (código de acceso inmediato).
   * Devuelve su sesión con el tid y el id de su membresía.
   */
  async miembroCon(
    empresa: Empresa,
    clave: ClaveRolBase,
    nombre?: string,
  ): Promise<Sesion & { membresiaId: string }> {
    const { codigo } = await this.generar(
      empresa,
      { requiereAprobacion: false },
      clave,
    );
    const persona = nombre ? await this.registrar(nombre) : undefined;
    const { sesion, solicitudId } = await this.canjear(codigo, persona);
    return { ...sesion!, membresiaId: solicitudId };
  }

  auditoria = (accion: string, entidadId: string) =>
    this.prisma.auditoria.findMany({ where: { accion, entidadId } });

  /**
   * Borra todo lo de este dominio: primero la bitácora (su llave a empresas
   * es Restrict), después las empresas (en cascada) y las personas.
   */
  async limpiarYCerrar(): Promise<void> {
    const deEstasPruebas = { correo: { endsWith: this.dominio } };
    const empresas = await this.prisma.empresa.findMany({
      where: { membresias: { some: { usuario: deEstasPruebas } } },
      select: { id: true },
    });
    const ids = empresas.map((e) => e.id);
    await this.prisma.auditoria.deleteMany({
      where: { OR: [{ tenantId: { in: ids } }, { actor: deEstasPruebas }] },
    });
    await this.prisma.empresa.deleteMany({ where: { id: { in: ids } } });
    await this.prisma.usuario.deleteMany({ where: deEstasPruebas });
    await this.app.close();
  }
}
