import { describe, expect, it } from 'vitest';
import { matchRoute, paths } from './routes';

describe('matchRoute', () => {
  it('resuelve rutas estáticas y dinámicas', () => {
    expect(matchRoute('/')?.name).toBe('home');
    expect(matchRoute('/campos/nuevo')?.name).toBe('campoNuevo');
    expect(matchRoute('/campos/abc')?.name).toBe('campo');
    expect(matchRoute(paths.cultivoNuevo('a', 'b'))?.name).toBe('cultivoNuevo');
    expect(matchRoute(paths.loteFicha('a', 'b'))?.name).toBe('loteFicha');
    expect(matchRoute('/admin/reportes')?.def.access).toBe('admin');
    expect(matchRoute('/login?next=/')?.def.access).toBe('public');
    expect(matchRoute('/no-existe')).toBeNull();
  });
});
