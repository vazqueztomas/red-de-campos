import { describe, expect, it } from 'vitest';
import type { MeUser } from './auth-provider';
import { decideAccess } from './guard';

const user = (isAdmin: boolean) => ({ id: '1', email: 'a@b.c', nombre: 'A', isAdmin }) as MeUser;

describe('decideAccess', () => {
  it('deja pasar rutas públicas y desconocidas', () => {
    expect(decideAccess('public', 'anonymous', null)).toBe('allow');
    expect(decideAccess(undefined, 'loading', null)).toBe('allow');
  });
  it('espera mientras carga y manda a login si no hay sesión', () => {
    expect(decideAccess('auth', 'loading', null)).toBe('wait');
    expect(decideAccess('auth', 'anonymous', null)).toBe('login');
  });
  it('admin exige is_admin', () => {
    expect(decideAccess('admin', 'authenticated', user(false))).toBe('forbidden');
    expect(decideAccess('admin', 'authenticated', user(true))).toBe('allow');
    expect(decideAccess('auth', 'authenticated', user(false))).toBe('allow');
  });
});
