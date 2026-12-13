import { z } from 'zod';
import type { MailTemplate } from './index';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  /** Links del email (botones y enlaces), por nombre; útil para tests y para el driver `console`. */
  links: Record<string, string>;
}

const str = z.string().min(1);
const optStr = z.string().optional().nullable();

const schemas = {
  verify_email: z.object({ nombre: str, token: str }),
  reset_password: z.object({ nombre: str, token: str }),
  access_requested: z.object({
    campoName: str,
    solicitanteNombre: str,
    solicitanteActividad: optStr,
    mensaje: optStr,
    token: str,
  }),
  access_decided: z.object({
    campoName: str,
    decision: str,
    role: optStr,
    expiresAt: optStr,
    campoId: optStr,
  }),
  invitation: z.object({
    campoName: str,
    role: str,
    token: str,
    invitadoPorNombre: str,
  }),
  access_expiring: z.object({ campoName: str, expiresAt: str, campoId: optStr }),
} satisfies Record<MailTemplate, z.ZodTypeAny>;

const ROLES: Record<string, string> = {
  responsable: 'responsable',
  editor: 'editor',
  lector: 'lector',
};

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** dd/mm/aaaa en hora de Argentina. */
function fecha(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

interface Button {
  label: string;
  url: string;
}

function layout(title: string, paragraphs: string[], buttons: Button[], footer?: string): string {
  const p = paragraphs.map((t) => `<p style="margin:0 0 12px">${t}</p>`).join('');
  const b = buttons
    .map(
      (x) =>
        `<a href="${esc(x.url)}" style="display:inline-block;margin:4px 8px 4px 0;padding:10px 16px;background:#2f6b3a;color:#ffffff;text-decoration:none;border-radius:6px">${esc(x.label)}</a>`,
    )
    .join('');
  return `<!doctype html><html lang="es"><body style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;line-height:1.5"><h2 style="margin:0 0 16px">${esc(title)}</h2>${p}<p style="margin:16px 0">${b}</p>${footer ? `<p style="margin:16px 0 0;color:#6b7280;font-size:13px">${footer}</p>` : ''}<p style="margin:24px 0 0;color:#6b7280;font-size:13px">Red de Campos</p></body></html>`;
}

function textOf(lines: string[], buttons: Button[]): string {
  const links = buttons.map((b) => `${b.label}: ${b.url}`);
  return [...lines, '', ...links, '', 'Red de Campos'].join('\n');
}

/** Valida los datos del contrato y arma asunto, HTML, texto y links. Tira si los datos son inválidos. */
export function renderEmail(
  template: MailTemplate,
  rawData: Record<string, unknown>,
  webOrigin: string,
): RenderedEmail {
  const origin = webOrigin.replace(/\/+$/, '');
  const enc = encodeURIComponent;
  const schema = schemas[template];
  if (!schema) throw new Error(`Plantilla de email desconocida: ${String(template)}`);
  const parsed = schema.safeParse(rawData);
  if (!parsed.success) {
    throw new Error(
      `Datos inválidos para la plantilla ${template}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  const d = parsed.data as Record<string, string | null | undefined>;

  let subject: string;
  let title: string;
  let lines: string[];
  let buttons: Button[];
  let footer: string | undefined;
  const links: Record<string, string> = {};

  switch (template) {
    case 'verify_email': {
      const url = `${origin}/verificar-email?token=${enc(d.token!)}`;
      links.verify = url;
      subject = 'Confirmá tu email en Red de Campos';
      title = `Hola ${d.nombre}`;
      lines = [
        'Gracias por registrarte en Red de Campos.',
        'Confirmá tu dirección de email para poder crear y gestionar tus campos.',
      ];
      buttons = [{ label: 'Confirmar email', url }];
      footer = 'Si no creaste una cuenta, podés ignorar este mensaje.';
      break;
    }
    case 'reset_password': {
      const url = `${origin}/restablecer?token=${enc(d.token!)}`;
      links.reset = url;
      subject = 'Restablecé tu contraseña de Red de Campos';
      title = `Hola ${d.nombre}`;
      lines = [
        'Recibimos un pedido para restablecer tu contraseña.',
        'El enlace vence en 1 hora y solo se puede usar una vez.',
      ];
      buttons = [{ label: 'Elegir una contraseña nueva', url }];
      footer = 'Si no pediste el cambio, ignorá este mensaje: tu contraseña no se modificó.';
      break;
    }
    case 'access_requested': {
      const base = `${origin}/acceso/decidir?token=${enc(d.token!)}`;
      links.approve30 = `${base}&decision=approve&dias=30`;
      links.approveForever = `${base}&decision=approve&dias=0`;
      links.reject = `${base}&decision=reject`;
      subject = `${d.solicitanteNombre} pidió acceso a ${d.campoName}`;
      title = 'Nuevo pedido de acceso';
      lines = [
        `<strong>${esc(d.solicitanteNombre)}</strong>${d.solicitanteActividad ? ` (${esc(d.solicitanteActividad)})` : ''} pidió acceso a tu campo <strong>${esc(d.campoName)}</strong>.`,
      ];
      if (d.mensaje) lines.push(`Mensaje: &ldquo;${esc(d.mensaje)}&rdquo;`);
      lines.push(
        'Elegí qué hacer. Te vamos a pedir una confirmación antes de aplicar la decisión.',
      );
      buttons = [
        { label: 'Aprobar por 30 días', url: links.approve30 },
        { label: 'Aprobar sin vencimiento', url: links.approveForever },
        { label: 'Rechazar', url: links.reject },
      ];
      footer = 'Estos enlaces son personales: no los reenvíes.';
      break;
    }
    case 'access_decided': {
      const approved = /^approv/i.test(d.decision!);
      const url = d.campoId ? `${origin}/campos/${enc(d.campoId)}` : `${origin}/campos`;
      if (approved) {
        links.campo = url;
        subject = `Te dieron acceso a ${d.campoName}`;
        title = 'Pedido aprobado';
        const rol = d.role ? ` como ${esc(ROLES[d.role] ?? d.role)}` : '';
        const vence = d.expiresAt
          ? ` El acceso vence el ${esc(fecha(d.expiresAt))}.`
          : ' El acceso no tiene vencimiento.';
        lines = [
          `Tu pedido de acceso a <strong>${esc(d.campoName)}</strong> fue aprobado${rol}.${vence}`,
        ];
        buttons = [{ label: 'Ver el campo', url }];
      } else {
        subject = `Tu pedido de acceso a ${d.campoName}`;
        title = 'Pedido rechazado';
        lines = [
          `El responsable de <strong>${esc(d.campoName)}</strong> no aprobó tu pedido de acceso.`,
        ];
        buttons = [];
      }
      break;
    }
    case 'invitation': {
      const url = `${origin}/invitacion?token=${enc(d.token!)}`;
      links.accept = url;
      subject = `${d.invitadoPorNombre} te invitó a ${d.campoName}`;
      title = 'Te invitaron a un campo';
      lines = [
        `<strong>${esc(d.invitadoPorNombre)}</strong> te invitó a <strong>${esc(d.campoName)}</strong> como ${esc(ROLES[d.role!] ?? d.role)}.`,
        'Si todavía no tenés cuenta, vas a poder crearla al aceptar.',
      ];
      buttons = [{ label: 'Ver la invitación', url }];
      footer = 'Si no esperabas esta invitación, podés ignorarla.';
      break;
    }
    case 'access_expiring': {
      const url = d.campoId ? `${origin}/campos/${enc(d.campoId)}` : `${origin}/campos`;
      links.campo = url;
      subject = `Tu acceso a ${d.campoName} vence el ${fecha(d.expiresAt!)}`;
      title = 'Tu acceso está por vencer';
      lines = [
        `Tu acceso a <strong>${esc(d.campoName)}</strong> vence el <strong>${esc(fecha(d.expiresAt!))}</strong>.`,
        'Si lo necesitás después de esa fecha, pedí una extensión desde la ficha del campo.',
      ];
      buttons = [{ label: 'Pedí una extensión', url }];
      break;
    }
  }

  const stripTags = (s: string) =>
    s
      .replace(/<[^>]+>/g, '')
      .replace(/&ldquo;/g, '"')
      .replace(/&rdquo;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  const textLines = [title, '', ...lines.map(stripTags), ...(footer ? ['', footer] : [])];
  return {
    subject,
    html: layout(title, lines, buttons, footer ? esc(footer) : undefined),
    text: textOf(textLines, buttons),
    links,
  };
}
