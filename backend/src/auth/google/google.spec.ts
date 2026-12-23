import {
  type LoginTicket,
  OAuth2Client,
  type VerifyIdTokenOptions,
} from 'google-auth-library';
import { validarEntorno } from '../../config/entorno';
import { nombreDe } from './google.service';
import {
  ESPERA_GOOGLE_MS,
  GoogleNoDisponible,
  VerificadorGoogleOficial,
} from './verificador-google';

const ID_CLIENTE = '123456789012-abc.apps.googleusercontent.com';

const BASE = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRETO: 'x'.repeat(32),
  VERSION_TERMINOS: '1.0',
  VERSION_PRIVACIDAD: '1.0',
};

describe('B32: verificador de Google (sin red)', () => {
  const certs = jest.spyOn(
    OAuth2Client.prototype,
    'getFederatedSignonCertsAsync',
  );
  // verifyIdToken tiene dos firmas (con callback y con promesa) y spyOn toma
  // la de callback, que devuelve void: se tipa con la de promesa, la que usa
  // el verificador.
  const verificar = jest.spyOn(
    OAuth2Client.prototype,
    'verifyIdToken',
  ) as unknown as jest.MockInstance<
    Promise<LoginTicket>,
    [VerifyIdTokenOptions]
  >;
  const ticket = (datos: object) =>
    ({ getPayload: () => datos }) as unknown as LoginTicket;

  beforeEach(() => {
    certs.mockReset().mockResolvedValue({} as never);
    verificar.mockReset();
  });
  afterAll(() => jest.restoreAllMocks());

  it('exige que el token sea para nuestro ID de cliente y devuelve la cuenta', async () => {
    verificar.mockResolvedValue(
      ticket({
        sub: '1234567890',
        email: 'Ana@Gmail.com',
        email_verified: true,
        name: ' Ana Ruiz ',
      }),
    );
    const cuenta = await new VerificadorGoogleOficial(ID_CLIENTE).verificar(
      'id-token',
    );
    expect(verificar).toHaveBeenCalledWith({
      idToken: 'id-token',
      audience: ID_CLIENTE,
    });
    expect(cuenta).toEqual({
      sub: '1234567890',
      correo: 'Ana@Gmail.com',
      correoVerificado: true,
      nombre: 'Ana Ruiz',
    });
  });

  it('un token que la librería rechaza (firma, vencido, otra app) es null', async () => {
    verificar.mockRejectedValue(
      new Error('Wrong recipient, payload audience != requiredAudience'),
    );
    await expect(
      new VerificadorGoogleOficial(ID_CLIENTE).verificar('x'),
    ).resolves.toBeNull();
  });

  it('sin sub o sin correo es null; email_verified distinto de true es no verificado', async () => {
    const verificador = new VerificadorGoogleOficial(ID_CLIENTE);
    verificar.mockResolvedValueOnce(ticket({ email: 'a@b.c' }));
    await expect(verificador.verificar('x')).resolves.toBeNull();
    verificar.mockResolvedValueOnce(ticket({ sub: '1' }));
    await expect(verificador.verificar('x')).resolves.toBeNull();
    verificar.mockResolvedValueOnce(
      ticket({ sub: '1', email: 'a@b.c', email_verified: 'true' }),
    );
    await expect(verificador.verificar('x')).resolves.toMatchObject({
      correoVerificado: false,
      nombre: null,
    });
  });

  it('si no se pueden bajar las llaves de Google, avisa que no está disponible (no es un token falso)', async () => {
    certs.mockRejectedValue(new Error('ECONNRESET'));
    await expect(
      new VerificadorGoogleOficial(ID_CLIENTE).verificar('x'),
    ).rejects.toBeInstanceOf(GoogleNoDisponible);
    expect(verificar).not.toHaveBeenCalled();
  });
});

describe('B32: verificador de Google, tope de espera', () => {
  it('cada pedido a Google tiene tope: un servidor mudo no deja la petición colgada', () => {
    const verificador = new VerificadorGoogleOficial(ID_CLIENTE);
    const cliente = (verificador as unknown as { cliente: OAuth2Client })
      .cliente;
    expect(cliente.transporter.defaults.timeout).toBe(ESPERA_GOOGLE_MS);
  });
});

describe('B32: nombre de una cuenta nueva', () => {
  it.each([
    [{ nombre: 'Andrea Ruiz Mora', correo: 'a@x.ec' }, 'Andrea Ruiz Mora'],
    [{ nombre: '  Al  ', correo: 'alberto.p@x.ec' }, 'alberto.p'],
    [{ nombre: null, correo: 'maria.jose@x.ec' }, 'maria.jose'],
    [{ nombre: 'x'.repeat(100), correo: 'a@x.ec' }, 'x'.repeat(80)],
  ])('%j → %s', (cuenta, esperado) => {
    expect(nombreDe(cuenta)).toBe(esperado);
  });
});

describe('B32: GOOGLE_CLIENT_ID en el entorno', () => {
  it('opcional en desarrollo; con formato de ID de cliente de Google', () => {
    expect(validarEntorno(BASE).GOOGLE_CLIENT_ID).toBeUndefined();
    expect(
      validarEntorno({ ...BASE, GOOGLE_CLIENT_ID: ID_CLIENTE })
        .GOOGLE_CLIENT_ID,
    ).toBe(ID_CLIENTE);
    expect(() =>
      validarEntorno({ ...BASE, GOOGLE_CLIENT_ID: 'mi-secreto-de-cliente' }),
    ).toThrow('GOOGLE_CLIENT_ID');
  });

  it('obligatorio en producción', () => {
    expect(() =>
      validarEntorno({
        ...BASE,
        NODE_ENV: 'production',
        RESEND_API_KEY: 're_x',
      }),
    ).toThrow('GOOGLE_CLIENT_ID: hace falta en producción (B32)');
  });
});
