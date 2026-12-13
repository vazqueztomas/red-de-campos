import { expect, test } from './fixtures';

// Requiere el stack con el seed. Se escribe pero no se ejecutó (sin navegadores en el entorno de desarrollo).

async function primerCampoId(page: import('@playwright/test').Page) {
  const res = await page.request.get('/api/me/campos');
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { items: { id: string; name: string }[] };
  return body.items[0]!.id;
}

test('cargar una lluvia y reemplazarla al repetir la fecha', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  const id = await primerCampoId(page);
  // Fecha única por corrida: con una fija, la segunda corrida contra la misma base ya encontraba
  // la lluvia (y el diálogo de reemplazo) en la primera carga.
  const t = Date.now();
  const fecha = `2018-${String(1 + (Math.floor(t / 28) % 12)).padStart(2, '0')}-${String(1 + (t % 28)).padStart(2, '0')}`;

  for (const mm of ['12', '7']) {
    await page.goto(`/campos/${id}/lluvias/nueva`);
    await page.getByLabel('Fecha').fill(fecha);
    await page.getByLabel(/Milímetros/).fill(mm);
    await page.getByRole('button', { name: 'Guardar lluvia' }).click();
    if (mm === '7') {
      await expect(page.getByRole('alertdialog')).toContainText('12 mm');
      await page.getByRole('button', { name: 'Reemplazar' }).click();
    }
    await expect(page.getByTestId('lluvia-guardada')).toBeVisible();
  }
});

test('agregar un pluviómetro', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  const id = await primerCampoId(page);
  const nombre = `Pluvio ${Date.now()}`;
  await page.goto(`/campos/${id}/pluviometros`);
  await page.getByLabel('Nombre').fill(nombre);
  await page.getByRole('button', { name: 'Agregar pluviómetro' }).click();
  await expect(page.getByText(nombre)).toBeVisible();
});

test('cargar una novedad con una foto', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  const id = await primerCampoId(page);
  await page.goto(`/campos/${id}/novedades/nueva`);
  await page.getByLabel('¿Qué pasó?').fill('Prueba e2e');
  await page.getByLabel('Agregar fotos').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    // PNG de 1x1.
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await page.getByRole('button', { name: 'Publicar novedad' }).click();
  await expect(page.getByTestId('novedad-guardada')).toBeVisible();
});

test('cargar un análisis de suelo con PDF', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  const id = await primerCampoId(page);
  await page.goto(`/campos/${id}/suelo/nuevo`);
  await expect(page.getByLabel('Lote').locator('option')).not.toHaveCount(1);
  await page.getByLabel('Lote').selectOption({ index: 1 });
  await page.getByLabel('pH').fill('6,4');
  await page.getByLabel(/PDF del informe/).setInputFiles({
    name: 'informe.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  });
  await page.getByRole('button', { name: 'Guardar análisis' }).click();
  await expect(page.getByTestId('suelo-guardado')).toBeVisible();
});

test('crear un lote marcando un punto y agregarle un cultivo', async ({ loginAs }) => {
  const page = await loginAs('responsable');
  const id = await primerCampoId(page);
  await page.goto(`/campos/${id}/lotes/nuevo`);
  const activar = page.getByRole('button', { name: 'Activar modo lotes' });
  const nombre = page.getByLabel('Nombre del lote');
  // La pantalla carga el campo async (isVisible no espera): se espera a una de las dos vistas.
  await expect(activar.or(nombre)).toBeVisible();
  if (await activar.isVisible()) await activar.click();
  await nombre.fill(`Lote E2E ${Date.now()}`);
  await page.getByLabel('Marcar un punto').check();
  await page.getByTestId('mapa').click({ position: { x: 150, y: 120 } });
  await page.getByRole('button', { name: 'Crear lote' }).click();
  await expect(page.getByTestId('lote-creado')).toBeVisible();
  await page.getByRole('link', { name: 'Agregar un cultivo' }).click();
  await page.getByLabel('Cultivo').fill('Soja');
  await page.getByRole('button', { name: 'Guardar cultivo' }).click();
  await expect(page.getByTestId('cultivo-guardado')).toBeVisible();
});

test('el lector solo ve el formulario de novedad', async ({ loginAs }) => {
  test.skip(true, 'Necesita un usuario seed con rol lector (no existe todavía en el seed).');
  const page = await loginAs('muestreador');
  const id = await primerCampoId(page);
  await page.goto(`/campos/${id}/lluvias/nueva`);
  await expect(page.getByTestId('lluvia-nueva-prohibido')).toBeVisible();
  await page.goto(`/campos/${id}/novedades/nueva`);
  await expect(page.getByTestId('novedad-nueva')).toBeVisible();
});
