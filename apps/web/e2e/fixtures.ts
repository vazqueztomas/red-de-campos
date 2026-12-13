import { test as base, expect, type Page } from '@playwright/test';
import { SEED_USERS, type SeedRole } from './seed-users';

interface Fixtures {
  /** Inicia sesión por la API (cookie en el contexto) y devuelve la página lista. */
  loginAs: (role: SeedRole) => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  loginAs: async ({ page }, use) => {
    await use(async (role) => {
      const { email, password } = SEED_USERS[role];
      // Va por el rewrite `/api` de la web: la cookie `sid` queda en el origen de la web.
      const res = await page.request.post('/api/auth/login', {
        data: { email, password },
        headers: { 'X-Requested-With': 'campos' },
      });
      expect(res.ok(), `login de ${role} falló (¿corrió el seed?): ${res.status()}`).toBeTruthy();
      return page;
    });
  },
});

export { expect };
