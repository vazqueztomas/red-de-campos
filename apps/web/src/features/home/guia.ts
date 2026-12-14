import { paths } from '@/lib/routes';
import { diasEntre } from './resumen';
import { type CampoResumen, daysUntil, type MiCampo } from './types';

/** Una lluvia sin cargar por tantos días dispara el recordatorio. */
export const DIAS_SIN_LLUVIA = 7;
export const DIAS_VENCE_PRONTO = 7;

export type Accion =
  | { kind: 'sincronizar'; n: number; href: string }
  | { kind: 'solicitudes'; n: number; campo: string; href: string }
  | { kind: 'crearCampo'; href: string }
  | { kind: 'buscarCampo'; href: string }
  | { kind: 'venceAcceso'; days: number; campo: string; href: string }
  | { kind: 'primeraLluvia'; campo: string; href: string }
  | { kind: 'lluviaAtrasada'; days: number; campo: string; href: string }
  | { kind: 'analisis'; campo: string; href: string }
  | { kind: 'invitar'; campo: string; href: string }
  | { kind: 'cargarLluvia'; campo: string; href: string }
  | { kind: 'verCampo'; campo: string; href: string };

export interface EstadoInicio {
  items: MiCampo[];
  resumenes: Record<string, CampoResumen>;
  /** Lluvias guardadas en el teléfono que todavía no se enviaron. */
  sinEnviar: { n: number; campoId: string | null };
  hoy: string;
  now: Date;
  /** Muestreador, agrónomo o contratista: viene a consultar campos, no a cargar el suyo. */
  profesional?: boolean;
}

export const puedeCargar = (c: MiCampo) => c.role === 'responsable' || c.role === 'editor';

/**
 * La única acción que se destaca arriba de todo: la más útil según el estado. Va de lo que se
 * pierde si no se hace (datos sin enviar, gente esperando) a lo que ayuda a completar el campo.
 */
export function proximaAccion(e: EstadoInicio): Accion {
  const propios = e.items.filter((c) => c.role === 'responsable');
  const escribe = e.items.filter(puedeCargar);

  if (e.sinEnviar.n > 0) {
    const id = e.sinEnviar.campoId ?? e.items[0]?.id;
    return {
      kind: 'sincronizar',
      n: e.sinEnviar.n,
      href: id ? paths.campoCompleta(id) : paths.home(),
    };
  }
  for (const c of propios) {
    const n = e.resumenes[c.id]?.solicitudesPendientes ?? 0;
    if (n > 0) return { kind: 'solicitudes', n, campo: c.name, href: paths.campoAccesos(c.id) };
  }
  if (e.items.length === 0) {
    return e.profesional
      ? { kind: 'buscarCampo', href: paths.buscar() }
      : { kind: 'crearCampo', href: '/campos/nuevo' };
  }

  const porVencer = e.items
    .map((c) => ({ c, days: daysUntil(c.expiresAt, e.now) }))
    .filter(
      (x): x is { c: MiCampo; days: number } => x.days !== null && x.days <= DIAS_VENCE_PRONTO,
    )
    .sort((a, b) => a.days - b.days)[0];
  if (porVencer) {
    return {
      kind: 'venceAcceso',
      days: porVencer.days,
      campo: porVencer.c.name,
      href: paths.campoCompleta(porVencer.c.id),
    };
  }

  for (const c of escribe) {
    const r = e.resumenes[c.id];
    if (!r) continue;
    if (r.ultimaLluvia === undefined) {
      return { kind: 'primeraLluvia', campo: c.name, href: paths.lluviaNueva(c.id) };
    }
    if (r.ultimaLluvia) {
      const days = diasEntre(r.ultimaLluvia.fecha, e.hoy);
      if (days >= DIAS_SIN_LLUVIA) {
        return { kind: 'lluviaAtrasada', days, campo: c.name, href: paths.lluviaNueva(c.id) };
      }
    }
  }
  for (const c of propios) {
    if (e.resumenes[c.id]?.ultimoAnalisis === undefined) {
      return { kind: 'analisis', campo: c.name, href: paths.sueloNuevo(c.id) };
    }
  }
  for (const c of propios) {
    if (e.resumenes[c.id]?.invito === false) {
      return { kind: 'invitar', campo: c.name, href: paths.campoAccesos(c.id) };
    }
  }
  const primero = escribe[0];
  if (primero)
    return { kind: 'cargarLluvia', campo: primero.name, href: paths.lluviaNueva(primero.id) };
  const ver = e.items[0];
  return ver
    ? { kind: 'verCampo', campo: ver.name, href: paths.campoCompleta(ver.id) }
    : { kind: 'buscarCampo', href: paths.buscar() };
}

export type PasoId = 'campo' | 'lluvia' | 'suelo' | 'invitar';
export interface Paso {
  id: PasoId;
  hecho: boolean;
  href: string;
}

/**
 * Primeros pasos para quien carga su propio campo. `null` si no corresponde (solo tiene acceso a
 * campos ajenos), si ya está todo hecho o si falta un dato por consultar (no se afirma lo que no se sabe).
 */
export function primerosPasos(
  e: Pick<EstadoInicio, 'items' | 'resumenes' | 'profesional'>,
): Paso[] | null {
  const propios = e.items.filter((c) => c.role === 'responsable');
  if (propios.length === 0) {
    return e.items.length === 0 && !e.profesional
      ? [
          { id: 'campo', hecho: false, href: '/campos/nuevo' },
          { id: 'lluvia', hecho: false, href: '/campos/nuevo' },
          { id: 'suelo', hecho: false, href: '/campos/nuevo' },
          { id: 'invitar', hecho: false, href: '/campos/nuevo' },
        ]
      : null;
  }
  const rs = propios.map((c) => e.resumenes[c.id]);
  if (
    rs.some((r) => !r || r.ultimaLluvia === null || r.ultimoAnalisis === null || r.invito === null)
  ) {
    return null;
  }
  const primero = propios[0] as MiCampo;
  const pasos: Paso[] = [
    { id: 'campo', hecho: true, href: '/campos/nuevo' },
    {
      id: 'lluvia',
      hecho: rs.some((r) => r?.ultimaLluvia),
      href: paths.lluviaNueva(primero.id),
    },
    {
      id: 'suelo',
      hecho: rs.some((r) => r?.ultimoAnalisis),
      href: paths.sueloNuevo(primero.id),
    },
    { id: 'invitar', hecho: rs.some((r) => r?.invito), href: paths.campoAccesos(primero.id) },
  ];
  return pasos.every((p) => p.hecho) ? null : pasos;
}
