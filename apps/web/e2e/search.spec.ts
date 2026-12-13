import { expect, test } from './fixtures';

test("el muestreador busca 'esperansa' y encuentra 'La Esperanza'", async ({ loginAs }) => {
  const page = await loginAs('muestreador');
  await page.goto('/buscar');
  await page.getByLabel('Nombre o localidad').fill('esperansa');
  const results = page.getByTestId('search-results');
  await expect(results.getByText('La Esperanza')).toBeVisible();
});
