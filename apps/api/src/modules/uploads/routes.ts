import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import {
  PDF_MAX_BYTES,
  SignUploadInput,
  UPLOAD_CONTENT_TYPES,
  UPLOAD_RULES,
  type UploadKind,
} from '@campos/shared/uploads';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../http/errors';
import { type Action, authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import type { LocalStorage } from '../storage/local';

const ACTION_BY_KIND: Record<UploadKind, Action> = {
  campo_foto: 'campo.edit',
  novedad_foto: 'novedad.create',
  visita_foto: 'visita.create',
  analisis_pdf: 'campo.write_data',
};

const UPLOAD_TTL_SEC = 600;
const KEY_RE =
  /^campos\/[0-9a-f-]{36}\/(campo_foto|novedad_foto|visita_foto|analisis_pdf)\/[0-9a-f-]{36}\.\w+$/;

const isLocal = (s: unknown): s is LocalStorage =>
  typeof s === 'object' && s !== null && 'verifySignature' in s && 'pathFor' in s;

const routes: FastifyPluginAsync = async (app) => {
  // POST /v1/uploads/sign
  app.post('/uploads/sign', async (req) => {
    const user = requireUser(req);
    const input = SignUploadInput.parse(req.body);
    await authorize(app.db, user.id, input.campoId, ACTION_BY_KIND[input.kind], app.clock.now());

    const rule = UPLOAD_RULES[input.kind];
    const allowed = rule.contentTypes as readonly string[];
    if (!allowed.includes(input.contentType)) {
      throw new AppError('invalid_content_type', 400, 'Tipo de archivo no permitido');
    }
    if (input.sizeBytes > rule.maxBytes) {
      throw new AppError(
        'file_too_large',
        413,
        `El archivo supera el máximo de ${rule.maxBytes / (1024 * 1024)} MB`,
      );
    }

    app.track(user.id, input.campoId, 'archivo_subido');
    const ext = UPLOAD_CONTENT_TYPES[input.contentType as keyof typeof UPLOAD_CONTENT_TYPES];
    const key = `campos/${input.campoId}/${input.kind}/${randomUUID()}.${ext}`;
    const signOpts = {
      expiresInSec: UPLOAD_TTL_SEC,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    };
    const signed = app.storage.signUpload
      ? await app.storage.signUpload(key, signOpts)
      : {
          url: await app.storage.getSignedUrl(key, { method: 'PUT', ...signOpts }),
          headers: { 'Content-Type': input.contentType },
        };
    return {
      key,
      uploadUrl: signed.url,
      method: 'PUT' as const,
      headers: signed.headers,
      expiresAt: new Date(app.clock.now().getTime() + UPLOAD_TTL_SEC * 1000).toISOString(),
    };
  });

  // Driver local: solo desarrollo y test.
  const storage = app.storage;
  if (app.config.NODE_ENV !== 'production' && isLocal(storage)) {
    await app.register(async (local) => {
      local.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: PDF_MAX_BYTES }, (_r, b, d) =>
        d(null, b),
      );

      // El navegador sube desde la web (otro origen): sin CORS el preflight del PUT da 404 y la
      // subida falla. Solo para orígenes permitidos; en producción el CORS lo pone el bucket.
      local.addHook('onRequest', async (req, reply) => {
        const origin = req.headers.origin;
        if (origin && app.config.ALLOWED_ORIGINS.includes(origin)) {
          reply.header('Access-Control-Allow-Origin', origin);
          reply.header('Vary', 'Origin');
        }
      });
      // OPTIONS /v1/uploads/local/* (preflight)
      local.options('/uploads/local/*', async (_req, reply) => {
        reply.header('Access-Control-Allow-Methods', 'GET, PUT');
        reply.header('Access-Control-Allow-Headers', 'Content-Type');
        reply.header('Access-Control-Max-Age', '600');
        return reply.status(204).send();
      });

      const Query = z.object({
        exp: z.coerce.number().int(),
        sig: z.string().min(1),
        size: z.coerce.number().int().positive().optional(),
        ct: z.string().optional(),
      });
      const keyOf = (params: unknown) => {
        const key = (params as { '*': string })['*'];
        if (!KEY_RE.test(key)) throw new AppError('invalid_key', 400, 'Clave inválida');
        return key;
      };

      // PUT /v1/uploads/local/*
      local.put('/uploads/local/*', { bodyLimit: PDF_MAX_BYTES }, async (req, reply) => {
        const key = keyOf(req.params);
        const q = Query.parse(req.query);
        if (q.size === undefined || q.ct === undefined) {
          throw new AppError('invalid_signature', 403, 'Firma inválida');
        }
        if (
          !storage.verifySignature(key, 'PUT', q.exp, q.sig, {
            sizeBytes: q.size,
            contentType: q.ct,
          })
        ) {
          throw new AppError('invalid_signature', 403, 'Firma inválida o vencida');
        }
        if (req.headers['content-type']?.split(';')[0]?.trim() !== q.ct) {
          throw new AppError('invalid_content_type', 400, 'Content-Type distinto al firmado');
        }
        const body = req.body;
        if (!Buffer.isBuffer(body)) throw new AppError('invalid_body', 400, 'Cuerpo inválido');
        if (body.length > q.size) {
          throw new AppError('file_too_large', 413, 'El archivo supera el tamaño declarado');
        }
        if (body.length !== q.size) {
          throw new AppError('size_mismatch', 400, 'El tamaño no coincide con el declarado');
        }
        await storage.putObject(key, body, q.ct);
        return reply.status(200).send({ ok: true });
      });

      // GET /v1/uploads/local/* (lectura con URL firmada, solo para desarrollo)
      local.get('/uploads/local/*', async (req, reply) => {
        const key = keyOf(req.params);
        const q = Query.parse(req.query);
        if (!storage.verifySignature(key, 'GET', q.exp, q.sig)) {
          throw new AppError('invalid_signature', 403, 'Firma inválida o vencida');
        }
        const path = storage.pathFor(key);
        if (!existsSync(path)) throw new AppError('not_found', 404, 'Archivo no encontrado');
        return reply.send(createReadStream(path));
      });
    });
  }
};

export default routes;
