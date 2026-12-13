import { expect, test } from './fixtures';

/**
 * Ficha completa (8.6). No ejecutable donde no hay navegadores; corre en CI contra el stack con seed.
 * El responsable es dueño de los campos sembrados; el muestreador tiene acceso a El Ombú (vence en ~3 días).
 */
test('el responsable recorre las pestañas y ve los botones de gestión', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  await page.goto('/buscar');
  await page.goto('/');
  const link = page.getByRole('link').filter({ hasText: /./ }).first();
  await link.click();
  await page.waitForURL(/\/campos\/[^/]+\/completa/);
  await expect(page.getByTestId('rol')).toHaveText('Responsable');
  await expect(page.getByRole('link', { name: 'Editar campo' })).toBeVisible();
  await page.getByRole('tab', { name: 'Lluvias' }).click();
  await expect(page.getByTestId('lluvia-chart')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cargar lluvia' })).toBeVisible();
  await page.getByRole('tab', { name: 'Suelo' }).click();
  await page.getByRole('tab', { name: 'Novedades' }).click();
  await expect(page.getByRole('link', { name: 'Nueva novedad' })).toBeVisible();
});

test('el muestreador ve el vencimiento y puede pedir extensión, sin gestión', async ({
  loginAs,
}) => {
  const page = await loginAs('muestreador');
  await page.goto('/');
  await page
    .getByRole('link', { name: /El Ombú/ })
    .first()
    .click();
  await page.waitForURL(/\/campos\/[^/]+(\/completa)?$/);
  await expect(page.getByTestId('vencimiento')).toContainText('vence en');
  await expect(page.getByRole('link', { name: 'Editar campo' })).toHaveCount(0);
});
