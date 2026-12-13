import { afterEach, describe, expect, it } from 'vitest';
import { registerWorkers } from '../../src/modules/jobs/workers';
import { buildTestApp, jobsOf, readOutbox } from '../helpers';

describe('worker send_email (jobs fake)', () => {
  let app: Awaited<ReturnType<typeof buildTestApp>>;
  afterEach(async () => app.close());

  it('procesa access_requested y deja el email con los links en el outbox', async () => {
    app = await buildTestApp();
    await registerWorkers(app);
    await app.jobs.enqueue('send_email', {
      template: 'access_requested',
      to: 'duenio@test.com',
      data: {
        campoName: 'La Esperanza',
        solicitanteNombre: 'Juan',
        solicitanteActividad: 'ingeniero_agronomo',
        mensaje: 'Hola',
        token: 'TKN',
      },
    });
    expect(readOutbox(app)).toHaveLength(0);
    expect(await jobsOf(app).runPending('send_email')).toBe(1);
    const [mail] = readOutbox(app);
    expect(mail!.to).toBe('duenio@test.com');
    expect(mail!.template).toBe('access_requested');
    expect(mail!.links).toEqual({
      approve30: 'http://localhost:3000/acceso/decidir?token=TKN&decision=approve&dias=30',
      approveForever: 'http://localhost:3000/acceso/decidir?token=TKN&decision=approve&dias=0',
      reject: 'http://localhost:3000/acceso/decidir?token=TKN&decision=reject',
    });
  });
});
