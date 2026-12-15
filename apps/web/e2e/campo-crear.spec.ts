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

  // Paso 3 (solo si hay parecidos): se sigue con el propio. La búsqueda de parecidos es async
  // (isVisible no espera), así que se espera a la revisión o directamente al paso de opciones.
  const ninguno = page.getByRole('button', { name: 'No es ninguno, crear el mío' });
  const crear = page.getByRole('button', { name: 'Crear campo' });
  await expect(ninguno.or(crear)).toBeVisible();
  if (await ninguno.isVisible()) await ninguno.click();

  // Paso 4: opciones y alta. Tras crear, la app abre la ficha completa.
  await crear.click();
  await expect(page).toHaveURL(/\/campos\/[0-9a-f-]{36}(\/completa)?$/);

  // Aparece en "Mis campos" (inicio).
  await page.goto('/');
  await expect(page.getByRole('link', { name: nombre })).toBeVisible();
});

test('un usuario sin email verificado ve el aviso con el link', async ({ loginAs }) => {
  test.skip(true, 'Necesita un usuario seed sin verificar (no existe todavía en seed-users).');
  const page = await loginAs('muestreador');
  await page.goto('/campos/nuevo');
  await expect(page.getByTestId('email-no-verificado')).toBeVisible();
});
