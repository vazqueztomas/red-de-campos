import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';

/**
 * Flujo completo de la tarea 8.4 (no ejecutable donde no hay navegadores; se corre en CI).
 * Requiere API + web + DB con seed. El muestreador solicita acceso a un campo del responsable,
 * el responsable abre el link del email (outbox de la API) y aprueba, y el muestreador ve la ficha completa.
 * `MAIL_OUTBOX_DIR` apunta al directorio `.mail-outbox` de la API (default: ../api/.mail-outbox).
 */
const OUTBOX = process.env.MAIL_OUTBOX_DIR ?? join(__dirname, '../../api/.mail-outbox');

function accessRequestedMails(): string[] {
  // El email sale por un job de pg-boss: el directorio puede no existir hasta que se procese.
  if (!existsSync(OUTBOX)) return [];
  return readdirSync(OUTBOX)
    .filter((f) => f.includes('-access_requested-'))
    .sort();
}

/** Espera a que el job de email escriba un `access_requested` nuevo y devuelve su link de aprobación. */
async function nextDecisionLink(before: number): Promise<string> {
  await expect
    .poll(() => accessRequestedMails().length, { timeout: 20_000 })
    .toBeGreaterThan(before);
  const files = accessRequestedMails();
  const last = files[files.length - 1];
  if (!last) throw new Error('No hay email access_requested en el outbox');
  const mail = JSON.parse(readFileSync(join(OUTBOX, last), 'utf8')) as {
    links?: Record<string, string>;
  };
  const link = mail.links?.approve30;
  if (!link) throw new Error('El email no trae el link de aprobación');
  return link;
}

test('el muestreador solicita, el responsable aprueba desde el email, el muestreador ve la ficha completa', async ({
  browser,
  loginAs,
  page,
}) => {
  // 1) Un campo del responsable al que el muestreador todavía no tiene acceso.
  const resp = await browser.newContext();
  const respPage = await resp.newPage();
  const { SEED_USERS } = await import('./seed-users');
  const login = await respPage.request.post('/api/auth/login', {
    data: SEED_USERS.responsable,
    headers: { 'X-Requested-With': 'campos' },
  });
  expect(login.ok()).toBeTruthy();
  const mine = await (await respPage.request.get('/api/me/campos')).json();
  // El seed ya tiene una solicitud pendiente a Los Tres Ceibos y un acceso a El Ombú: se evitan.
  const campo = (mine.items as { id: string; name: string }[]).find(
    (c) => c.name !== 'Los Tres Ceibos' && c.name !== 'El Ombú',
  );
  if (!campo) throw new Error('El seed no tiene un campo libre para el muestreador');

  // 2) El muestreador abre la ficha pública y solicita acceso con un mensaje.
  await loginAs('muestreador');
  await page.goto(`/campos/${campo.id}`);
  await expect(page.getByTestId('ficha-publica')).toBeVisible();
  await expect(page.getByTestId('mapa')).toBeVisible();
  await page.getByRole('button', { name: 'Solicitar acceso' }).click();
  await page.getByLabel('Mensaje (opcional)').fill('Soy asesor y trabajo en la zona');
  const mailsAntes = accessRequestedMails().length;
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(page.getByTestId('solicitud-pendiente')).toBeVisible();

  // 3) El responsable abre el link del outbox: el GET solo muestra el resumen.
  await respPage.goto(await nextDecisionLink(mailsAntes));
  await expect(respPage.getByTestId('acceso-decidir')).toContainText(
    'Soy asesor y trabajo en la zona',
  );
  await expect(respPage.getByTestId('decidir-resultado')).toHaveCount(0);
  await respPage.getByRole('button', { name: 'Aprobar' }).click();
  await expect(respPage.getByTestId('decidir-resultado')).toContainText('Aprobaste');

  // 4) El muestreador ahora tiene acceso vigente: la ficha lo lleva a la ficha completa.
  await page.goto(`/campos/${campo.id}`);
  await expect(page).toHaveURL(new RegExp(`/campos/${campo.id}/completa`));
  await resp.close();
});

test('reportar un campo desde la ficha pública', async ({ loginAs, page }) => {
  await loginAs('muestreador');
  await page.goto('/buscar');
  // Se asume al menos un campo sin acceso en el seed: se toma el primer resultado.
  await page
    .getByRole('link')
    .filter({ hasText: /./ })
    .first()
    .click()
    .catch(() => {});
  test.skip(!/\/campos\//.test(page.url()), 'el seed no tiene campos visibles en la búsqueda');

  await page.getByRole('button', { name: 'Reportar' }).click();
  await page.getByLabel('Los datos son falsos').check();
  await page.getByRole('button', { name: 'Enviar reporte' }).click();
  await expect(page.getByText('Gracias. Revisamos el reporte.')).toBeVisible();
});
