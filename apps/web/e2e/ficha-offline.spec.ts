import { expect, test } from './fixtures';

/**
 * Caché offline de la ficha (9.2). No ejecutable donde no hay navegadores; corre en CI con el stack.
 * Requiere el service worker activo (build de producción), para poder recargar sin red.
 */
test('una ficha abierta se ve sin conexión, con el banner de datos guardados', async ({
  loginAs,
  context,
}) => {
  const page = await loginAs('responsable');
  await page.goto('/');
  // El primer link de la página es el logo del header: se elige un campo sembrado del responsable.
  await page
    .getByRole('link', { name: /La Esperanza/ })
    .first()
    .click();
  await page.waitForURL(/\/campos\/[^/]+\/completa/);
  await expect(page.getByTestId('ficha-completa')).toBeVisible();
  const url = page.url();
  // Deja que la revalidación termine y la copia quede guardada.
  await page.waitForTimeout(1000);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('ficha-completa')).toBeVisible();
  await expect(page.getByTestId('banner-sin-conexion')).toHaveText(
    /Sin conexión · datos al \d{2}\/\d{2} \d{2}:\d{2}/,
  );
  expect(page.url()).toBe(url);

  await context.setOffline(false);
});

test('cerrar sesión borra la caché de fichas', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  await page.goto('/');
  // El primer link de la página es el logo del header: se elige un campo sembrado del responsable.
  await page
    .getByRole('link', { name: /La Esperanza/ })
    .first()
    .click();
  await page.waitForURL(/\/campos\/[^/]+\/completa/);
  await expect(page.getByTestId('ficha-completa')).toBeVisible();
  await page.waitForTimeout(1000);
  await page.getByTestId('nav-menu').click();
  await page.getByTestId('logout').click();
  await page.waitForURL('/');
  const cuenta = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('campos');
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('fichas').objectStore('fichas').count();
          req.onsuccess = () => resolve(req.result);
        };
      }),
  );
  expect(cuenta).toBe(0);
});
