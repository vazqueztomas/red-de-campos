import { isDemoEmail } from '@campos/shared/demo';
import { UuidSchema } from '@campos/shared/ids';
import { AcceptInvitationInput, InviteInput, UpdateMemberInput } from '@campos/shared/members';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../http/errors';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { isDemoCampo } from '../demo/scope';
import {
  acceptInvitation,
  inviteMember,
  listMembers,
  listPendingInvitations,
  revokeMember,
  updateMember,
} from './service';

const CampoParams = z.object({ id: UuidSchema });
const MemberParams = z.object({ id: UuidSchema, userId: UuidSchema });
const toDate = (v: string | null | undefined) =>
  v === undefined ? undefined : v === null ? null : new Date(v);

const routes: FastifyPluginAsync = async (app) => {
  app.get('/campos/:id/members', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.manage_access', now);
    return { members: await listMembers(app.db, id, now) };
  });

  app.get('/campos/:id/invitations', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.manage_access', now);
    return { invitations: await listPendingInvitations(app.db, id, now) };
  });

  app.patch('/campos/:id/members/:userId', async (req) => {
    const user = requireUser(req);
    const { id, userId } = MemberParams.parse(req.params);
    const body = UpdateMemberInput.parse(req.body);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.manage_access', now);
    const row = await updateMember(
      app.db,
      id,
      userId,
      { role: body.role, expiresAt: toDate(body.expiresAt) },
      user,
      now,
    );
    return { userId: row.userId, role: row.role, expiresAt: row.expiresAt };
  });

  app.delete('/campos/:id/members/:userId', async (req, reply) => {
    const user = requireUser(req);
    const { id, userId } = MemberParams.parse(req.params);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.manage_access', now);
    await revokeMember(app.db, id, userId, user, now);
    return reply.status(204).send();
  });

  app.post('/campos/:id/invitations', async (req, reply) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const body = InviteInput.parse(req.body);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.manage_access', now);
    // Un campo demo solo invita cuentas demo, y uno real nunca a una cuenta demo.
    if ((await isDemoCampo(app.db, id)) !== isDemoEmail(body.email)) {
      throw new AppError(
        'demo_sandbox',
        400,
        'En el modo demo solo se puede invitar a cuentas demo (y al revés)',
      );
    }
    const result = await inviteMember(
      app.db,
      app.jobs,
      id,
      user,
      { email: body.email, role: body.role, expiresAt: toDate(body.expiresAt) ?? null },
      now,
      app.track,
    );
    return reply.status(result.status === 'invited' ? 201 : 200).send(result);
  });

  app.post('/invitations/accept', async (req) => {
    const user = requireUser(req);
    const { token } = AcceptInvitationInput.parse(req.body);
    const granted = await acceptInvitation(app.db, user, token, app.clock.now());
    return { campoId: granted.campoId, campoName: granted.campoName, role: granted.role };
  });
};

export default routes;
