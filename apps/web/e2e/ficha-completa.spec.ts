import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** Secciones secundarias de la ficha: están detrás de "Más". */
async function irAMas(page: Page, seccion: string) {
  await page.getByTestId('mas').click();
  await page
    .getByRole('dialog', { name: 'Más secciones' })
    .getByRole('button', { name: seccion })
    .click();
}

/**
 * Ficha completa (8.6). No ejecutable donde no hay navegadores; corre en CI contra el stack con seed.
 * El responsable es dueño de los campos sembrados; el muestreador tiene acceso a El Ombú (vence en ~3 días).
 */
test('el responsable recorre las pestañas y ve los botones de gestión', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  await page.goto('/buscar');
  await page.goto('/');
  // El primer link de la página es el logo del header: se elige un campo sembrado del responsable.
  await page
    .getByRole('link', { name: /La Esperanza/ })
    .first()
    .click();
  await page.waitForURL(/\/campos\/[^/]+\/completa/);
  await expect(page.getByTestId('rol')).toHaveText('Responsable');
  await page.getByTestId('gestionar').click();
  await expect(page.getByRole('link', { name: 'Editar campo' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('tab', { name: 'Lluvias' }).click();
  await expect(page.getByTestId('lluvia-chart')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cargar lluvia' })).toBeVisible();
  await irAMas(page, 'Suelo');
  await irAMas(page, 'Novedades');
  await expect(page.getByRole('link', { name: 'Nueva novedad' })).toBeVisible();
});

test('desde la ficha se llega a cargar lotes, cultivos y análisis de suelo', async ({
  loginAs,
}) => {
  const page = await loginAs('responsable');
  await page.goto('/');
  await page
    .getByRole('link', { name: /La Esperanza/ })
    .first()
    .click();
  await page.waitForURL(/\/campos\/[^/]+\/completa/);
  const ficha = page.url();

  await page.getByRole('tab', { name: 'Lotes' }).click();
  await page.getByRole('link', { name: 'Agregar un lote' }).click();
  await page.waitForURL(/\/lotes\/nuevo$/);
  await expect(page.getByLabel('Nombre del lote')).toBeVisible();

  await page.goto(ficha);
  await page.getByRole('tab', { name: 'Lotes' }).click();
  await page.getByRole('link', { name: 'Cargar cultivo en Lote Norte' }).click();
  await page.waitForURL(/\/lotes\/[^/]+\/cultivos\/nuevo$/);
  await expect(page.getByLabel('Cultivo')).toBeVisible();

  await page.goto(ficha);
  await irAMas(page, 'Suelo');
  await page.getByRole('link', { name: 'Cargar análisis de suelo' }).click();
  await page.waitForURL(/\/suelo\/nuevo$/);
  await expect(page.getByLabel('pH')).toBeVisible();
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
  // Desde el inicio se abre directo la ficha completa (funciona también sin conexión).
  await page.waitForURL(/\/campos\/[^/]+\/completa$/);
  await expect(page.getByRole('button', { name: 'Pedir extensión' })).toBeVisible();
  await expect(page.getByTestId('vencimiento')).toContainText('vence en');
  await expect(page.getByRole('link', { name: 'Editar campo' })).toHaveCount(0);
});
