import { expect, test } from './fixtures';

// Requiere el stack con el seed y el service worker (build de producción). Escrito pero no ejecutado
// en el entorno de desarrollo (sin navegadores de Playwright).

test('offline → cargar 12 mm → online → una sola vez en la API aunque se fuerce un doble flush', async ({
  loginAs,
  context,
}) => {
  const page = await loginAs('responsable');
  const res = await page.request.get('/api/me/campos');
  const campoId = ((await res.json()) as { items: { id: string }[] }).items[0]!.id;
  // Fecha única por corrida para no chocar con el seed ni con corridas anteriores.
  const dia = String(1 + (Date.now() % 28)).padStart(2, '0');
  const fecha = `2019-03-${dia}`;
  const lluviasDe = async () => {
    const r = await page.request.get(`/api/campos/${campoId}/lluvias`, {
      params: { desde: fecha, hasta: fecha, pluviometro: 'campo' },
    });
    return ((await r.json()) as { lluvias: { fecha: string; mm: number }[] }).lluvias.filter(
      (l) => l.fecha === fecha,
    );
  };

  await page.goto(`/campos/${campoId}/lluvias/nueva`);
  await expect(page.getByLabel('Fecha')).toBeVisible();

  await context.setOffline(true);
  await page.getByLabel('Fecha').fill(fecha);
  await page.getByLabel(/Milímetros/).fill('12');
  await page.getByRole('button', { name: 'Guardar lluvia' }).click();
  await expect(page.getByTestId('lluvia-pendiente')).toBeVisible();
  await expect(page.getByTestId('outbox-indicator')).toContainText('1 registro pendiente de envío');
  await expect(page.getByTestId('outbox-item')).toHaveAttribute('data-status', 'pendiente');

  await context.setOffline(false);
  // Doble flush forzado: el evento `online` más dos clics seguidos en "Reintentar".
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  const reintentar = page
    .getByTestId('outbox-indicator')
    .getByRole('button', { name: 'Reintentar' });
  // Si el flush por `online` ya terminó, el botón no existe: los clics no esperan (sin timeout,
  // el primero se quedaba los 30 s del test esperándolo).
  await reintentar.click({ noWaitAfter: true, timeout: 500 }).catch(() => {});
  await reintentar.click({ noWaitAfter: true, timeout: 500 }).catch(() => {});

  await expect(page.getByTestId('outbox-indicator')).toBeHidden();
  const guardadas = await lluviasDe();
  expect(guardadas).toHaveLength(1);
  expect(guardadas[0]?.mm).toBe(12);
});
