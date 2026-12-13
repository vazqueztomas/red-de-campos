import { expect, test } from './fixtures';

// Requiere el stack levantado con el seed (geo de AR cargada y `responsable` con email verificado).
test('crear un campo y verlo en "Mis campos"', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  const nombre = `Campo E2E ${Date.now()}`;

  await page.goto('/campos/nuevo');
  await expect(page.getByTestId('crear-campo')).toBeVisible();

  // Paso 1: ubicación (por coordenadas, para no depender de un clic sobre el canvas del mapa).
  await page.getByLabel('Latitud').fill('-33.89');
  await page.getByLabel('Longitud').fill('-60.57');
  await page.getByRole('button', { name: 'Continuar' }).click();

  // Paso 2: datos.
  await page.getByLabel('Nombre del campo').fill(nombre);
  const provincia = page.getByLabel(/^Provincia/);
  await expect(provincia.locator('option')).not.toHaveCount(1);
  await provincia.selectOption({ label: 'Buenos Aires' });
  await page.getByLabel('Localidad más cercana').fill('Pergamino');
  await page.getByLabel(/^Superficie/).fill('350');
  await page.getByRole('button', { name: 'Continuar' }).click();

  // Paso 3 (solo si hay parecidos): se sigue con el propio.
  const ninguno = page.getByRole('button', { name: 'No es ninguno, crear el mío' });
  if (await ninguno.isVisible({ timeout: 2000 }).catch(() => false)) await ninguno.click();

  // Paso 4: opciones y alta.
  await page.getByRole('button', { name: 'Crear campo' }).click();
  await expect(page).toHaveURL(/\/campos\/[0-9a-f-]{36}$/);

  // Aparece en "Mis campos" (inicio).
  await page.goto('/');
  await expect(page.getByText(nombre)).toBeVisible();
});

test('un usuario sin email verificado ve el aviso con el link', async ({ loginAs }) => {
  test.skip(true, 'Necesita un usuario seed sin verificar (no existe todavía en seed-users).');
  const page = await loginAs('muestreador');
  await page.goto('/campos/nuevo');
  await expect(page.getByTestId('email-no-verificado')).toBeVisible();
});
