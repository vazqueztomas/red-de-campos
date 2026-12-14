import { describe, expect, it } from 'vitest';
import { type EstadoInicio, primerosPasos, proximaAccion } from './guia';
import { mmDelMes } from './resumen';
import type { CampoResumen, MiCampo } from './types';

const NOW = new Date('2026-12-13T12:00:00Z');
const campo = (
  id: string,
  role: MiCampo['role'] = 'responsable',
  expiresAt: string | null = null,
) => ({ id, name: `Campo ${id}`, role, expiresAt }) as MiCampo;
const res = (o: Partial<CampoResumen> = {}): CampoResumen => ({
  ultimaLluvia: { fecha: '2026-12-12', mm: 5 },
  mesMm: 10,
  diasDesdeLluviaFuerte: null,
  ultimoAnalisis: '2026-06-01',
  solicitudesPendientes: 0,
  invito: true,
  ...o,
});
const estado = (
  items: MiCampo[],
  resumenes: Record<string, CampoResumen>,
  n = 0,
): EstadoInicio => ({
  items,
  resumenes,
  sinEnviar: { n, campoId: null },
  hoy: '2026-12-13',
  now: NOW,
});

describe('proximaAccion', () => {
  it('sin campos: crear el campo', () => {
    expect(proximaAccion(estado([], {})).kind).toBe('crearCampo');
  });
  it('profesional sin campos: buscar un campo', () => {
    expect(proximaAccion({ ...estado([], {}), profesional: true }).kind).toBe('buscarCampo');
  });
  it('lo sin enviar va antes que todo', () => {
    const a = proximaAccion(estado([campo('1')], { '1': res({ solicitudesPendientes: 2 }) }, 2));
    expect(a.kind).toBe('sincronizar');
  });
  it('luego las solicitudes de acceso', () => {
    expect(
      proximaAccion(estado([campo('1')], { '1': res({ solicitudesPendientes: 1 }) })).kind,
    ).toBe('solicitudes');
  });
  it('acceso por vencer en 7 días o menos', () => {
    const a = proximaAccion(estado([campo('1', 'lector', '2026-12-15T12:00:00Z')], { '1': res() }));
    expect(a).toMatchObject({ kind: 'venceAcceso', days: 2 });
  });
  it('sin lluvias en el período: cargar la primera', () => {
    const a = proximaAccion(estado([campo('1')], { '1': res({ ultimaLluvia: undefined }) }));
    expect(a.kind).toBe('primeraLluvia');
  });
  it('lluvia de hace 7 días o más: recordatorio con los días', () => {
    const a = proximaAccion(
      estado([campo('1')], { '1': res({ ultimaLluvia: { fecha: '2026-12-01', mm: 3 } }) }),
    );
    expect(a).toMatchObject({ kind: 'lluviaAtrasada', days: 12 });
  });
  it('si no se pudo consultar (null) no se afirma que falte nada', () => {
    const a = proximaAccion(
      estado([campo('1')], {
        '1': res({ ultimaLluvia: null, ultimoAnalisis: null, invito: null }),
      }),
    );
    expect(a.kind).toBe('cargarLluvia');
  });
  it('luego análisis de suelo faltante y luego invitar', () => {
    expect(
      proximaAccion(estado([campo('1')], { '1': res({ ultimoAnalisis: undefined }) })).kind,
    ).toBe('analisis');
    expect(proximaAccion(estado([campo('1')], { '1': res({ invito: false }) })).kind).toBe(
      'invitar',
    );
  });
  it('lector sin pendientes: ver el campo', () => {
    expect(proximaAccion(estado([campo('1', 'lector')], { '1': res() })).kind).toBe('verCampo');
  });
});

describe('primerosPasos', () => {
  it('usuario nuevo: 4 pasos sin hacer', () => {
    expect(primerosPasos({ items: [], resumenes: {} })?.every((p) => !p.hecho)).toBe(true);
  });
  it('marca lo hecho y desaparece al completar todo', () => {
    const p = primerosPasos({
      items: [campo('1')],
      resumenes: { '1': res({ ultimoAnalisis: undefined, invito: false }) },
    });
    expect(p?.map((x) => x.hecho)).toEqual([true, true, false, false]);
    expect(primerosPasos({ items: [campo('1')], resumenes: { '1': res() } })).toBeNull();
  });
  it('no corresponde a quien solo tiene acceso a campos ajenos ni con datos sin consultar', () => {
    expect(primerosPasos({ items: [campo('1', 'lector')], resumenes: {} })).toBeNull();
    expect(
      primerosPasos({ items: [campo('1')], resumenes: { '1': res({ invito: null }) } }),
    ).toBeNull();
  });
});

describe('mmDelMes', () => {
  it('suma las cargas de pluviómetros y de la serie sin pluviómetro, sin mezclarlas', () => {
    expect(
      mmDelMes(
        [
          { fecha: '2026-12-01', mm: 30, pluviometroId: 'qa' },
          { fecha: '2026-12-13', mm: 12.5, pluviometroId: 'qa' },
          { fecha: '2026-12-05', mm: 8, pluviometroId: null },
          { fecha: '2026-11-30', mm: 50, pluviometroId: 'qa' },
        ],
        '2026-12',
      ),
    ).toBe(42.5);
    expect(mmDelMes([], '2026-12')).toBe(0);
  });
});
