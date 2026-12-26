import type { NotificationDto } from '@campos/shared/notifications';
import { paths } from '@/lib/routes';

export interface NotificationView {
  /** Clave dentro de `notificaciones.types`. */
  key: string;
  values: Record<string, string>;
  href: string | null;
}

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

/** Traduce el `type` + `payload` de la API a clave de mensaje, valores y destino. */
export function describeNotification(
  n: Pick<NotificationDto, 'type' | 'payload'>,
  roleLabel: (role: string) => string,
): NotificationView {
  const p = n.payload;
  const campoId = str(p.campoId);
  const campoName = str(p.campoName);
  const role = p.role ? roleLabel(str(p.role)) : '';
  const campo = campoId ? paths.campo(campoId) : null;
  switch (n.type) {
    case 'access_requested':
      return {
        key: 'access_requested',
        values: { solicitanteNombre: str(p.solicitanteNombre), campoName },
        href: campoId ? paths.campoAccesos(campoId) : null,
      };
    case 'access_decided':
      return {
        key: p.decision === 'approve' ? 'access_decided_approve' : 'access_decided_reject',
        values: { campoName, role },
        href: p.decision === 'approve' ? campo : null,
      };
    case 'access_updated':
      return { key: 'access_updated', values: { campoName, role }, href: campo };
    case 'access_revoked':
      return { key: 'access_revoked', values: { campoName }, href: null };
    case 'access_granted':
      return {
        key: 'access_granted',
        values: { campoName, role, invitadoPorNombre: str(p.invitadoPorNombre) },
        href: campo,
      };
    case 'invitation_accepted':
      return {
        key: 'invitation_accepted',
        values: { campoName, nombre: str(p.nombre) },
        href: campoId ? paths.campoAccesos(campoId) : null,
      };
    case 'access_expiring':
      return { key: 'access_expiring', values: { campoName }, href: campo };
    case 'lluvia_cargada':
      return {
        key: 'lluvia_cargada',
        values: { campoName, mm: typeof p.mm === 'number' ? String(p.mm) : '' },
        href: campo,
      };
    case 'pronostico_lluvia':
      return {
        key: 'pronostico_lluvia',
        values: { resumen: str(p.resumen) },
        href: paths.recorrido(),
      };
    case 'labor_manana':
      return {
        key: 'labor_manana',
        values: { campoName, resumen: str(p.resumen) },
        href: campo,
      };
    case 'resumen_semanal':
      return {
        key: 'resumen_semanal',
        values: { campoName, resumen: str(p.resumen) },
        href: campoId ? paths.campoInforme(campoId) : null,
      };
    case 'visita_nueva':
      return {
        key: 'visita_nueva',
        values: { campoName, authorNombre: str(p.authorNombre) },
        href: campoId ? paths.visitasCampo(campoId) : null,
      };
    default:
      return { key: 'unknown', values: {}, href: null };
  }
}
