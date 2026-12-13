import { expect, test } from './fixtures';

test('sin sesión, una ruta protegida redirige a /login', async ({ page }) => {
  await page.goto('/buscar');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('manifest instalable y página offline', async ({ page, request }) => {
  const res = await request.get('/manifest.webmanifest');
  const manifest = await res.json();
  expect(manifest.display).toBe('standalone');
  await page.goto('/~offline');
  await expect(page.getByTestId('offline-page')).toBeVisible();
});

test('con sesión (responsable) se ve la pantalla de inicio', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mis campos' })).toBeVisible();
});
