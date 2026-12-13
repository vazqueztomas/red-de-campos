import { POWERED_BY_ESRI, type RasterProvider } from './providers';

/**
 * Atribución de datos de Esri: se lee `copyrightText` de los metadatos del servicio (Esri pide no
 * fijarla en el código) y se guarda en localStorage una semana, así el pedido extra se hace una
 * vez por semana y no en cada mapa (los usuarios tienen poca señal). Mientras no hay valor
 * guardado se muestra la atribución por defecto del proveedor.
 */
const PREFIX = 'mapa:atribucion:';
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const inFlight = new Set<string>();

interface Cached {
  text: string;
  at: number;
}

/** Clave sin la query (no guardar el token). */
function keyOf(url: string) {
  return PREFIX + url.split('?')[0];
}

function read(url: string): Cached | null {
  try {
    const raw = globalThis.localStorage?.getItem(keyOf(url));
    if (!raw) return null;
    const c = JSON.parse(raw) as Cached;
    return typeof c.text === 'string' && typeof c.at === 'number' ? c : null;
  } catch {
    return null;
  }
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function attributionFor(p: RasterProvider): string {
  if (!p.metadataUrl) return p.attribution;
  const c = read(p.metadataUrl);
  return c ? `${POWERED_BY_ESRI} | ${escapeHtml(c.text)}` : p.attribution;
}

/** Refresca en segundo plano el `copyrightText` si no está guardado o venció. */
export async function refreshAttribution(
  p: RasterProvider,
  now = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const url = p.metadataUrl;
  if (!url || inFlight.has(url)) return;
  const c = read(url);
  if (c && now - c.at < TTL_MS) return;
  inFlight.add(url);
  try {
    const res = await fetchImpl(url);
    if (!res.ok) return;
    const data = (await res.json()) as { copyrightText?: unknown };
    if (typeof data.copyrightText === 'string' && data.copyrightText.trim()) {
      globalThis.localStorage?.setItem(
        keyOf(url),
        JSON.stringify({ text: data.copyrightText.trim(), at: now } satisfies Cached),
      );
    }
  } catch {
    // Sin red o sin cuota: queda la atribución por defecto.
  } finally {
    inFlight.delete(url);
  }
}
