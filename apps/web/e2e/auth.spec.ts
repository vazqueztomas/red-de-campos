import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * Registro → email en el outbox de la API (`apps/api/.mail-outbox/`, o Mailpit si el stack lo usa)
 * → verificar → login. Escrito pero no ejecutable en el entorno de la Ola 2 (sin navegadores).
 * `MAIL_OUTBOX_DIR` permite apuntar a otra carpeta.
 */
const OUTBOX = process.env.MAIL_OUTBOX_DIR ?? path.resolve(__dirname, '../../api/.mail-outbox');

async function findVerifyLink(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const files = (await readdir(OUTBOX).catch(() => [])).sort().reverse();
    for (const f of files) {
      const body = await readFile(path.join(OUTBOX, f), 'utf8');
      if (!body.includes(email)) continue;
      const m = body.match(/https?:\/\/[^\s"'<>]*\/verificar-email\?token=[A-Za-z0-9_\-%.]+/);
      if (m) return m[0];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No apareció el email de verificación para ${email} en ${OUTBOX}`);
}

test('registro → verificar email → login', async ({ page, context }) => {
  const email = `e2e-${Date.now()}@campos.test`;
  const password = 'una-clave-larga-e2e';

  await page.goto('/registro');
  await page.getByLabel('Nombre y apellido').fill('Ana E2E');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Contraseña/).fill(password);
  await page.getByLabel('¿A qué te dedicás?').selectOption('agronomo');
  await page.getByLabel(/Acepto los/).check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();

  // Registrado y con sesión: aviso persistente de email sin verificar.
  await expect(page.getByTestId('verify-banner')).toBeVisible();

  const link = await findVerifyLink(email);
  await page.goto(new URL(link).pathname + new URL(link).search);
  await expect(page.getByTestId('verify-done')).toBeVisible();
  await expect(page.getByTestId('verify-banner')).toHaveCount(0);

  // Cerrar sesión (cookie) y volver a ingresar.
  await context.clearCookies();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByTestId('verify-banner')).toHaveCount(0);
});

test('/terminos y /privacidad son públicas', async ({ page }) => {
  await page.goto('/terminos');
  await expect(page.getByTestId('legal-terminos')).toBeVisible();
  await page.goto('/privacidad');
  await expect(page.getByTestId('legal-privacidad')).toBeVisible();
});
