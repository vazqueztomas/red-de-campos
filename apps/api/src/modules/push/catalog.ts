import type { PushGroup, PushPayload } from '@campos/shared/push';

/** A qué grupo de avisos pertenece cada `type` de notificación. Lo no listado cae en `recordatorios`. */
export const TYPE_GROUP: Record<string, PushGroup> = {
  access_requested: 'solicitudes',
  invitation_accepted: 'solicitudes',
  access_decided: 'accesos',
  access_granted: 'accesos',
  access_updated: 'accesos',
  access_revoked: 'accesos',
  access_expiring: 'accesos',
  lluvia_cargada: 'lluvia',
  pronostico_lluvia: 'pronostico',
};

export const groupOf = (type: string): PushGroup => TYPE_GROUP[type] ?? 'recordatorios';

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const campoUrl = (id: string) => (id ? `/campos/${id}` : '/notificaciones');

/**
 * Texto del aviso push para una notificación. Se arma SOLO con nombre de campo y datos que la
 * persona ya puede ver; nunca ubicación exacta, teléfonos ni análisis de suelo. `null` = esa
 * notificación no se manda por push.
 */
export function pushPayloadFor(type: string, p: Record<string, unknown>): PushPayload | null {
  const campoId = str(p.campoId);
  const campo = str(p.campoName) || 'un campo';
  switch (type) {
    case 'access_requested':
      return {
        title: 'Nueva solicitud de acceso',
        body: `${str(p.solicitanteNombre) || 'Alguien'} pide acceso a ${campo}`,
        url: campoId ? `/campos/${campoId}/accesos` : '/notificaciones',
        tag: `solicitud:${campoId}`,
      };
    case 'access_decided':
      return p.decision === 'approve'
        ? {
            title: 'Te aprobaron el acceso',
            body: `Ya podés ver ${campo}`,
            url: campoUrl(campoId),
            tag: `acceso:${campoId}`,
          }
        : {
            title: 'Acceso no aprobado',
            body: `No te dieron acceso a ${campo}`,
            url: '/notificaciones',
            tag: `acceso:${campoId}`,
          };
    case 'access_granted':
      return {
        title: 'Te dieron acceso',
        body: `Ya podés ver ${campo}`,
        url: campoUrl(campoId),
        tag: `acceso:${campoId}`,
      };
    case 'access_updated':
      return {
        title: 'Cambió tu acceso',
        body: `Se actualizó tu acceso a ${campo}`,
        url: campoUrl(campoId),
        tag: `acceso:${campoId}`,
      };
    case 'access_revoked':
      return {
        title: 'Acceso quitado',
        body: `Ya no tenés acceso a ${campo}`,
        url: '/notificaciones',
        tag: `acceso:${campoId}`,
      };
    case 'invitation_accepted':
      return {
        title: 'Aceptaron tu invitación',
        body: `${str(p.nombre) || 'Alguien'} se sumó a ${campo}`,
        url: campoId ? `/campos/${campoId}/accesos` : '/notificaciones',
        tag: `invitacion:${campoId}`,
      };
    case 'access_expiring':
      return {
        title: 'Tu acceso vence pronto',
        body: `Tu acceso a ${campo} está por vencer. Pedí una extensión desde la ficha.`,
        url: campoUrl(campoId),
        tag: `vence:${campoId}`,
      };
    case 'lluvia_cargada': {
      const mm = num(p.mm);
      return {
        title: `Llovió en ${campo}`,
        body: mm === null ? 'Hay una lluvia nueva cargada' : `Se cargaron ${mm} mm`,
        url: campoUrl(campoId),
        tag: `lluvia:${campoId}`,
      };
    }
    case 'pronostico_lluvia':
      return {
        title: 'Lluvia prevista en tus campos',
        body: str(p.resumen) || 'Se esperan lluvias en los próximos 3 días',
        url: '/recorrido',
        tag: 'pronostico',
      };
    case 'labor_manana':
      return {
        title: `Mañana hay labores en ${campo}`,
        body: str(p.resumen) || 'Tenés labores planificadas para mañana',
        url: campoId ? `/campos/${campoId}/completa` : '/notificaciones',
        tag: `labor:${campoId}`,
      };
    case 'resumen_semanal':
      return {
        title: `Resumen semanal de ${campo}`,
        body: str(p.resumen) || 'Ya está el resumen de la semana que pasó',
        url: campoId ? `/campos/${campoId}/informe` : '/notificaciones',
        tag: `resumen:${campoId}`,
      };
    default:
      return null;
  }
}
