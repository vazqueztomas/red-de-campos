import { UuidSchema } from '@campos/shared/ids';
import { CreateInviteLinkInput, InviteLinkTokenInput } from '@campos/shared/invite-links';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authorize } from '../access/authorize';
import { createRateLimiter } from '../auth/rate-limit';
import { requireUser } from '../auth/session';
import {
  acceptInviteLink,
  createInviteLink,
  inviteUrl,
  listInviteLinks,
  previewInviteLink,
  renewInviteLink,
  revokeInviteLink,
} from './service';

const CampoParams = z.object({ id: UuidSchema });
const LinkParams = z.object({ id: UuidSchema, linkId: UuidSchema });

/**
 * Links de invitación: el responsable arma un link (WhatsApp, copiar o QR) y quien lo abre entra
 * al campo con el rol elegido. Funciona sin email.
 */
const routes: FastifyPluginAsync = async (app) => {
  const createLimit = createRateLimiter(app, {
    name: 'invite_link_create',
    max: 30,
    windowMs: 3600_000,
  });
  // Abrir links: suficiente para uso normal, corta cualquier intento de adivinar tokens.
  const previewLimit = createRateLimiter(app, {
    name: 'invite_link_preview',
    max: 60,
    windowMs: 600_000,
  });
  const acceptLimit = createRateLimiter(app, {
    name: 'invite_link_accept',
    max: 20,
    windowMs: 3600_000,
  });

  const serialize = (link: { id: string; expiresAt: Date }, token: string) => ({
    id: link.id,
    expiresAt: link.expiresAt.toISOString(),
    url: inviteUrl(app.config.WEB_ORIGIN, token),
  });

  app.get('/campos/:id/invite-links', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.manage_access', now);
    return { links: await listInviteLinks(app.db, id, now) };
  });

  app.post('/campos/:id/invite-links', async (req, reply) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.manage_access', now);
    const body = CreateInviteLinkInput.parse(req.body ?? {});
    await createLimit.hit(user.id);
    const { link, token } = await createInviteLink(app.db, id, user, body, now);
    app.track(user.id, id, 'invite_link_creado');
    return reply.status(201).send(serialize(link, token));
  });

  app.post('/campos/:id/invite-links/:linkId/renew', async (req) => {
    const user = requireUser(req);
    const { id, linkId } = LinkParams.parse(req.params);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.manage_access', now);
    await createLimit.hit(user.id);
    const { link, token } = await renewInviteLink(app.db, id, linkId, now);
    return serialize(link, token);
  });

  app.delete('/campos/:id/invite-links/:linkId', async (req, reply) => {
    const user = requireUser(req);
    const { id, linkId } = LinkParams.parse(req.params);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.manage_access', now);
    await revokeInviteLink(app.db, id, linkId, now);
    return reply.status(204).send();
  });

  // POST (y no GET) para que el token no quede en logs ni en cachés.
  app.post('/invite-links/preview', async (req) => {
    await previewLimit.hit(req.ip);
    const { token } = InviteLinkTokenInput.parse(req.body);
    return previewInviteLink(app.db, token, req.user ?? null, app.clock.now());
  });

  app.post('/invite-links/accept', async (req) => {
    const user = requireUser(req);
    await acceptLimit.hit(user.id);
    const { token } = InviteLinkTokenInput.parse(req.body);
    const res = await acceptInviteLink(app.db, token, user, app.clock.now());
    if (res.joined) app.track(user.id, res.campoId, 'acceso_aprobado');
    return res;
  });
};

export default routes;
