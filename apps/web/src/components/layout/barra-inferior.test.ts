import { expect, it } from 'vitest';
import { mostrarBarra } from './barra-inferior';

it('la barra global se oculta solo en pantallas de carga y edición', () => {
  expect(mostrarBarra('/')).toBe(true);
  expect(mostrarBarra('/buscar')).toBe(true);
  expect(mostrarBarra('/recorrido')).toBe(true);
  expect(mostrarBarra('/campos/abc/completa')).toBe(true);
  expect(mostrarBarra('/campos/abc/lotes/xyz')).toBe(true);
  expect(mostrarBarra('/campos/nuevo')).toBe(false);
  expect(mostrarBarra('/campos/abc/lluvias/nueva')).toBe(false);
  expect(mostrarBarra('/campos/abc/editar')).toBe(false);
  expect(mostrarBarra('/campos/abc/informe')).toBe(false);
});
