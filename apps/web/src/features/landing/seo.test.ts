import { describe, expect, it } from 'vitest';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { LANDING_JSON_LD, SITE_URL } from './seo';

describe('SEO', () => {
  it('robots no permite indexar áreas privadas e incluye el sitemap', () => {
    const r = robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    const disallow = ([] as string[]).concat(rule.disallow ?? []);
    for (const p of ['/admin', '/demo', '/i/', '/campos', '/api/']) expect(disallow).toContain(p);
    expect(r.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });

  it('el sitemap solo lista páginas públicas', () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls).toContain(`${SITE_URL}/`);
    for (const u of urls) expect(u).not.toMatch(/\/(admin|demo|i|campos|buscar)(\/|$)/);
  });

  it('los datos estructurados son Organization y WebApplication', () => {
    expect(LANDING_JSON_LD['@graph'].map((g) => g['@type'])).toEqual([
      'Organization',
      'WebApplication',
    ]);
  });
});
