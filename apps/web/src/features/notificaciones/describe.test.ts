import { describe, expect, it } from 'vitest';
import { describeNotification } from './describe';

const role = (r: string) => r;

describe('describeNotification', () => {
  it('solicitud de acceso lleva a la pantalla de accesos', () => {
    const v = describeNotification(
      {
        type: 'access_requested',
        payload: { campoId: 'c1', campoName: 'La Esperanza', solicitanteNombre: 'Ana' },
      },
      role,
    );
    expect(v.key).toBe('access_requested');
    expect(v.values).toEqual({ solicitanteNombre: 'Ana', campoName: 'La Esperanza' });
    expect(v.href).toBe('/campos/c1/accesos');
  });
  it('visita nueva lleva a la bitácora del campo', () => {
    const v = describeNotification(
      {
        type: 'visita_nueva',
        payload: { campoId: 'c1', campoName: 'El Ombú', authorNombre: 'María' },
      },
      role,
    );
    expect(v).toEqual({
      key: 'visita_nueva',
      values: { campoName: 'El Ombú', authorNombre: 'María' },
      href: '/campos/c1/visitas',
    });
  });
  it('decisión: aprobada lleva al campo, rechazada no', () => {
    const base = { campoId: 'c1', campoName: 'X' };
    expect(
      describeNotification(
        { type: 'access_decided', payload: { ...base, decision: 'approve', role: 'lector' } },
        role,
      ),
    ).toMatchObject({ key: 'access_decided_approve', href: '/campos/c1' });
    expect(
      describeNotification(
        { type: 'access_decided', payload: { ...base, decision: 'reject' } },
        role,
      ),
    ).toMatchObject({ key: 'access_decided_reject', href: null });
  });
  it('tipo desconocido cae en el genérico', () => {
    expect(describeNotification({ type: 'otra', payload: {} }, role)).toEqual({
      key: 'unknown',
      values: {},
      href: null,
    });
  });
});

describe('describeNotification: lluvia y pronóstico', () => {
  it('lluvia cargada lleva al campo', () => {
    expect(
      describeNotification(
        { type: 'lluvia_cargada', payload: { campoId: 'c1', campoName: 'X', mm: 18.5 } },
        role,
      ),
    ).toEqual({
      key: 'lluvia_cargada',
      values: { campoName: 'X', mm: '18.5' },
      href: '/campos/c1',
    });
  });
  it('pronóstico lleva al planificador de recorridos', () => {
    expect(
      describeNotification({ type: 'pronostico_lluvia', payload: { resumen: 'X (12 mm)' } }, role),
    ).toEqual({ key: 'pronostico_lluvia', values: { resumen: 'X (12 mm)' }, href: '/recorrido' });
  });
});
