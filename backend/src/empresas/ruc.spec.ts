import { cedulaValida, problemaRuc } from './ruc';

describe('RUC de Ecuador (mismas reglas que la app)', () => {
  it.each([
    [
      'sociedad privada (tercer dígito 9, sin dígito verificador)',
      '1790012345001',
    ],
    ['persona natural con cédula válida', '1710034065001'],
    [
      'entidad pública (tercer dígito 6, establecimiento 0001)',
      '1760001550001',
    ],
    ['ecuatoriano en el exterior (provincia 30)', '3090012345001'],
  ])('acepta: %s', (_caso, ruc) => {
    expect(problemaRuc(ruc)).toBeNull();
  });

  it.each([
    ['menos de 13 dígitos', '179001234500', 'El RUC tiene 13 dígitos'],
    ['letras', '17900123450AB', 'El RUC tiene 13 dígitos'],
    [
      'provincia 00',
      '0090012345001',
      'Revisa los dos primeros dígitos (provincia)',
    ],
    [
      'provincia 25',
      '2590012345001',
      'Revisa los dos primeros dígitos (provincia)',
    ],
    ['tercer dígito 7', '1770012345001', 'Revisa el tercer dígito del RUC'],
    [
      'persona natural con cédula inválida',
      '1710034064001',
      'Los 10 primeros dígitos no son una cédula válida',
    ],
    ['termina en 000', '1790012345000', 'El RUC no puede terminar en 000'],
    [
      'pública que termina en 0000',
      '1760001550000',
      'El RUC no puede terminar en 000',
    ],
  ])('rechaza: %s', (_caso, ruc, mensaje) => {
    expect(problemaRuc(ruc)).toBe(mensaje);
  });

  it('cédula: dígito verificador módulo 10', () => {
    expect(cedulaValida('1710034065')).toBe(true);
    expect(cedulaValida('1710034064')).toBe(false);
    expect(cedulaValida('171003406')).toBe(false);
  });
});
