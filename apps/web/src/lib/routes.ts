/**
 * Mapa de rutas FIJO de la web. Cada tarea de la Fase 8 reemplaza solo el contenido de sus
 * páginas; no se agregan ni mueven rutas sin tocar este archivo.
 * `access`: public (sin sesión), auth (requiere sesión), admin (requiere is_admin).
 */
export type RouteAccess = 'public' | 'auth' | 'admin';

export interface RouteDef {
  /** Patrón estilo Next: `/campos/[id]`. */
  pattern: string;
  access: RouteAccess;
  /** Tarea del plan que la implementa. */
  task: string;
}

export const ROUTES = {
  // Pública: sin sesión muestra la landing; con sesión, el inicio (ver app/page.tsx).
  home: { pattern: '/', access: 'public', task: '8.3' },
  buscar: { pattern: '/buscar', access: 'auth', task: '8.3' },
  login: { pattern: '/login', access: 'public', task: '8.2' },
  registro: { pattern: '/registro', access: 'public', task: '8.2' },
  recuperar: { pattern: '/recuperar', access: 'public', task: '8.2' },
  resetear: { pattern: '/resetear', access: 'public', task: '8.2' },
  verificarEmail: { pattern: '/verificar-email', access: 'public', task: '8.2' },
  terminos: { pattern: '/terminos', access: 'public', task: '8.2' },
  privacidad: { pattern: '/privacidad', access: 'public', task: '8.2' },
  accesoDecidir: { pattern: '/acceso/decidir', access: 'public', task: '8.4' },
  // Link de invitación (WhatsApp/QR): público, muestra la bienvenida antes de pedir cuenta.
  invitacion: { pattern: '/i/[token]', access: 'public', task: 'invite-links' },
  invitacionAceptar: { pattern: '/invitaciones/aceptar', access: 'auth', task: '8.8' },
  campoNuevo: { pattern: '/campos/nuevo', access: 'auth', task: '8.5' },
  campo: { pattern: '/campos/[id]', access: 'auth', task: '8.4' },
  campoCompleta: { pattern: '/campos/[id]/completa', access: 'auth', task: '8.6' },
  campoEditar: { pattern: '/campos/[id]/editar', access: 'auth', task: '8.5' },
  campoAccesos: { pattern: '/campos/[id]/accesos', access: 'auth', task: '8.8' },
  campoInforme: { pattern: '/campos/[id]/informe', access: 'auth', task: 'informe' },
  lluviaNueva: { pattern: '/campos/[id]/lluvias/nueva', access: 'auth', task: '8.7' },
  pluviometros: { pattern: '/campos/[id]/pluviometros', access: 'auth', task: '8.7' },
  loteNuevo: { pattern: '/campos/[id]/lotes/nuevo', access: 'auth', task: '8.7' },
  loteFicha: { pattern: '/campos/[id]/lotes/[loteId]', access: 'auth', task: 'lote-ficha' },
  cultivoNuevo: {
    pattern: '/campos/[id]/lotes/[loteId]/cultivos/nuevo',
    access: 'auth',
    task: '8.7',
  },
  sueloNuevo: { pattern: '/campos/[id]/suelo/nuevo', access: 'auth', task: '8.7' },
  novedadNueva: { pattern: '/campos/[id]/novedades/nueva', access: 'auth', task: '8.7' },
  visitasCampo: { pattern: '/campos/[id]/visitas', access: 'auth', task: 'visitas' },
  visitaNueva: { pattern: '/campos/[id]/visitas/nueva', access: 'auth', task: 'visitas' },
  visitas: { pattern: '/visitas', access: 'auth', task: 'visitas' },
  profesionales: { pattern: '/profesionales', access: 'auth', task: 'profesionales' },
  perfilProfesional: { pattern: '/perfil-profesional', access: 'auth', task: 'profesionales' },
  notificaciones: { pattern: '/notificaciones', access: 'auth', task: '8.9' },
  recorrido: { pattern: '/recorrido', access: 'auth', task: 'recorrido' },
  compararCampos: { pattern: '/comparar', access: 'auth', task: 'comparar' },
  climaZona: { pattern: '/clima', access: 'auth', task: 'clima-zona' },
  adminReportes: { pattern: '/admin/reportes', access: 'admin', task: '8.9' },
  opiniones: { pattern: '/opiniones', access: 'public', task: 'opiniones' },
  offline: { pattern: '/~offline', access: 'public', task: '9.1' },
  // Modo demo: la API devuelve 404 a quien no esté habilitado (DEMO_MODE + DEMO_ALLOWED_EMAILS).
  demo: { pattern: '/demo', access: 'auth', task: 'demo' },
  // Modo super admin: la API devuelve 404 a quien no esté en SUPERADMIN_EMAILS (docs/super-admin.md).
  superadmin: { pattern: '/admin', access: 'auth', task: 'superadmin' },
  superadminUsuarios: { pattern: '/admin/usuarios', access: 'auth', task: 'superadmin' },
  superadminUsuario: { pattern: '/admin/usuarios/[id]', access: 'auth', task: 'superadmin' },
  superadminCampos: { pattern: '/admin/campos', access: 'auth', task: 'superadmin' },
  superadminModeracion: { pattern: '/admin/moderacion', access: 'auth', task: 'superadmin' },
  superadminAuditoria: { pattern: '/admin/auditoria', access: 'auth', task: 'superadmin' },
  superadminOpiniones: { pattern: '/admin/opiniones', access: 'auth', task: 'superadmin' },
  superadminSistema: { pattern: '/admin/sistema', access: 'auth', task: 'superadmin' },
} as const satisfies Record<string, RouteDef>;

export type RouteName = keyof typeof ROUTES;

/** Constructores de rutas concretas (usarlos en vez de armar strings a mano). */
export const paths = {
  home: () => '/',
  buscar: (q?: string) => (q ? `/buscar?q=${encodeURIComponent(q)}` : '/buscar'),
  login: (next?: string) => (next ? `/login?next=${encodeURIComponent(next)}` : '/login'),
  registro: (next?: string) => (next ? `/registro?next=${encodeURIComponent(next)}` : '/registro'),
  invitacion: (token: string) => `/i/${encodeURIComponent(token)}`,
  campo: (id: string) => `/campos/${id}`,
  campoCompleta: (id: string) => `/campos/${id}/completa`,
  accesoDecidir: (token: string) => `/acceso/decidir?token=${encodeURIComponent(token)}`,
  campoEditar: (id: string) => `/campos/${id}/editar`,
  campoAccesos: (id: string) => `/campos/${id}/accesos`,
  campoInforme: (id: string) => `/campos/${id}/informe`,
  lluviaNueva: (id: string) => `/campos/${id}/lluvias/nueva`,
  pluviometros: (id: string) => `/campos/${id}/pluviometros`,
  loteNuevo: (id: string) => `/campos/${id}/lotes/nuevo`,
  loteFicha: (id: string, loteId: string) => `/campos/${id}/lotes/${loteId}`,
  cultivoNuevo: (id: string, loteId: string) => `/campos/${id}/lotes/${loteId}/cultivos/nuevo`,
  sueloNuevo: (id: string) => `/campos/${id}/suelo/nuevo`,
  novedadNueva: (id: string) => `/campos/${id}/novedades/nueva`,
  visitasCampo: (id: string) => `/campos/${id}/visitas`,
  visitaNueva: (id: string) => `/campos/${id}/visitas/nueva`,
  visitas: () => '/visitas',
  recorrido: () => '/recorrido',
  compararCampos: () => '/comparar',
  profesionales: () => '/profesionales',
  perfilProfesional: () => '/perfil-profesional',
  climaZona: (campoId?: string) => (campoId ? `/clima?campo=${campoId}` : '/clima'),
  opiniones: (desde?: string) =>
    desde ? `/opiniones?desde=${encodeURIComponent(desde)}` : '/opiniones',
  demo: () => '/demo',
  superadmin: () => '/admin',
  superadminUsuarios: () => '/admin/usuarios',
  superadminUsuario: (id: string) => `/admin/usuarios/${id}`,
  superadminCampos: () => '/admin/campos',
  superadminModeracion: () => '/admin/moderacion',
  superadminAuditoria: () => '/admin/auditoria',
  superadminOpiniones: () => '/admin/opiniones',
  superadminSistema: () => '/admin/sistema',
} as const;

function patternToRegExp(pattern: string): RegExp {
  const src = pattern
    .split('/')
    .map((seg) => (/^\[.+\]$/.test(seg) ? '[^/]+' : seg.replace(/[.*+?^${}()|\\]/g, '\\$&')))
    .join('/');
  return new RegExp(`^${src}/?$`);
}

const COMPILED = (Object.entries(ROUTES) as [RouteName, RouteDef][]).map(
  ([name, def]) => [name, def, patternToRegExp(def.pattern)] as const,
);

/** Resuelve un pathname concreto a su definición ('/campos/nuevo' gana sobre '/campos/[id]'). */
export function matchRoute(pathname: string): { name: RouteName; def: RouteDef } | null {
  const clean = pathname.split(/[?#]/)[0] ?? pathname;
  const hits = COMPILED.filter(([, , re]) => re.test(clean));
  // Los patrones estáticos tienen prioridad sobre los dinámicos.
  hits.sort((a, b) => a[1].pattern.split('[').length - b[1].pattern.split('[').length);
  const hit = hits[0];
  return hit ? { name: hit[0], def: hit[1] } : null;
}
