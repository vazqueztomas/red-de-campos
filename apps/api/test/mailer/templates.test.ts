import { describe, expect, it } from 'vitest';
import { renderEmail } from '../../src/modules/mailer/templates';

const WEB = 'http://localhost:3000';

describe('plantillas de email', () => {
  it('verify_email y reset_password arman el link con el token', () => {
    const v = renderEmail('verify_email', { nombre: 'Ana', token: 'tok/1' }, WEB);
    expect(v.links.verify).toBe(`${WEB}/verificar-email?token=tok%2F1`);
    expect(v.html).toContain('Hola Ana');
    const r = renderEmail('reset_password', { nombre: 'Ana', token: 'abc' }, `${WEB}/`);
    expect(r.links.reset).toBe(`${WEB}/resetear?token=abc`);
    expect(r.text).toContain(`${WEB}/resetear?token=abc`);
  });

  it('access_requested tiene 3 botones hacia la pantalla de confirmación', () => {
    const m = renderEmail(
      'access_requested',
      {
        campoName: 'La Esperanza',
        solicitanteNombre: 'Juan <b>',
        solicitanteActividad: 'ingeniero_agronomo',
        mensaje: 'Hola "che"',
        token: 'T',
      },
      WEB,
    );
    expect(m.links).toEqual({
      approve30: `${WEB}/acceso/decidir?token=T&decision=approve&dias=30`,
      approveForever: `${WEB}/acceso/decidir?token=T&decision=approve&dias=0`,
      reject: `${WEB}/acceso/decidir?token=T&decision=reject`,
    });
    expect(m.html).toContain('Juan &lt;b&gt;');
    expect(m.html).not.toContain('Juan <b>');
    expect(m.html.match(/<a href=/g)).toHaveLength(3);
  });

  it('access_decided: aprobado con vencimiento y rechazado', () => {
    const ok = renderEmail(
      'access_decided',
      {
        campoName: 'La Esperanza',
        decision: 'approved',
        role: 'lector',
        expiresAt: '2027-01-15T12:00:00.000Z',
        campoId: 'c1',
      },
      WEB,
    );
    expect(ok.links.campo).toBe(`${WEB}/campos/c1`);
    expect(ok.text).toContain('15/01/2027');
    expect(ok.subject).toContain('La Esperanza');
    const no = renderEmail('access_decided', { campoName: 'X', decision: 'rejected' }, WEB);
    expect(no.links).toEqual({});
    expect(no.html).toContain('no aprobó');
  });

  it('invitation y access_expiring', () => {
    const i = renderEmail(
      'invitation',
      { campoName: 'X', role: 'editor', token: 'inv', invitadoPorNombre: 'Pedro' },
      WEB,
    );
    expect(i.links.accept).toBe(`${WEB}/invitaciones/aceptar?token=inv`);
    const e = renderEmail(
      'access_expiring',
      { campoName: 'X', expiresAt: '2027-03-01T03:00:00.000Z', campoId: 'abc' },
      WEB,
    );
    expect(e.links.campo).toBe(`${WEB}/campos/abc`);
    expect(e.subject).toContain('01/03/2027');
    expect(e.html).toContain('Pedí una extensión');
  });

  it('datos inválidos tiran (el job falla y se reintenta/descarta)', () => {
    expect(() => renderEmail('verify_email', { nombre: 'Ana' }, WEB)).toThrow(/verify_email/);
  });
});
