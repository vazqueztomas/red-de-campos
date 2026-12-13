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
