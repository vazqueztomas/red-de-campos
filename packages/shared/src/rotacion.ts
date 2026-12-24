/**
 * Rotación de un lote: ordena los cultivos por campaña y marca el antecesor, el actual y el
 * siguiente respecto de la campaña en curso. Un cultivo en una campaña futura es "planificado".
 */
export interface CultivoRotacion {
  id: string;
  campana: string;
  cultivo: string;
}

/** "2025/26" → 2025; "2026" → 2026. Sirve para comparar campañas como números. */
export function campanaInicio(campana: string): number {
  return Number.parseInt(campana.slice(0, 4), 10);
}

export interface Rotacion<T extends CultivoRotacion> {
  /** Cultivos de campañas anteriores a la actual, de la más reciente a la más vieja. */
  antecesores: T[];
  /** Cultivos de la campaña actual (más de uno si hay doble cultivo). */
  actuales: T[];
  /** Cultivos de campañas futuras, de la más cercana a la más lejana (planificados). */
  siguientes: T[];
  /** Cultivo de la campaña inmediata anterior con datos (el "antecesor" directo). */
  antecesor: T[];
  /** Cultivo de la campaña futura más cercana (el "siguiente" directo). */
  siguiente: T[];
  /** Cultivos que se repiten en campañas consecutivas (para avisar). */
  repetidos: string[];
}

export function armarRotacion<T extends CultivoRotacion>(
  cultivos: T[],
  campanaActual: string,
): Rotacion<T> {
  const actualN = campanaInicio(campanaActual);
  const orden = (a: T, b: T) =>
    campanaInicio(a.campana) - campanaInicio(b.campana) || a.cultivo.localeCompare(b.cultivo);
  const antecesores = cultivos
    .filter((c) => campanaInicio(c.campana) < actualN)
    .sort(orden)
    .reverse();
  const actuales = cultivos.filter((c) => campanaInicio(c.campana) === actualN).sort(orden);
  const siguientes = cultivos.filter((c) => campanaInicio(c.campana) > actualN).sort(orden);

  const primeraCampana = (xs: T[]) => (xs[0] ? xs.filter((c) => c.campana === xs[0]!.campana) : []);
  const antecesor = primeraCampana(antecesores);
  const siguiente = primeraCampana(siguientes);

  const porCampana = new Map<number, Set<string>>();
  for (const c of cultivos) {
    const n = campanaInicio(c.campana);
    porCampana.set(n, (porCampana.get(n) ?? new Set()).add(c.cultivo.toLowerCase()));
  }
  const repetidos = new Set<string>();
  for (const [n, set] of porCampana) {
    const prev = porCampana.get(n - 1);
    if (!prev) continue;
    for (const nombre of set) if (prev.has(nombre)) repetidos.add(nombre);
  }
  return { antecesores, actuales, siguientes, antecesor, siguiente, repetidos: [...repetidos] };
}
