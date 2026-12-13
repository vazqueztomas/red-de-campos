import { eq } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { featureFlags } from '../../db/schema';

/** Interruptores que el super admin cambia desde /admin/sistema. Sin fila en la tabla = `default`. */
export const FLAGS = {
  registro_abierto: {
    default: true,
    label: 'Registro de cuentas nuevas',
    descripcion: 'Apagado: nadie puede crear una cuenta (las existentes siguen entrando).',
  },
  solicitudes_abiertas: {
    default: true,
    label: 'Solicitudes de acceso a campos',
    descripcion: 'Apagado: nadie puede pedir acceso a un campo (los accesos vigentes siguen).',
  },
} as const;

export type FlagKey = keyof typeof FLAGS;
export const FLAG_KEYS = Object.keys(FLAGS) as FlagKey[];

export async function isFlagOn(db: DbOrTx, key: FlagKey): Promise<boolean> {
  const [row] = await db
    .select({ enabled: featureFlags.enabled })
    .from(featureFlags)
    .where(eq(featureFlags.key, key));
  return row?.enabled ?? FLAGS[key].default;
}

export async function listFlags(db: DbOrTx) {
  const rows = await db.select().from(featureFlags);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return FLAG_KEYS.map((key) => {
    const row = byKey.get(key);
    return {
      key,
      label: FLAGS[key].label,
      descripcion: FLAGS[key].descripcion,
      enabled: row?.enabled ?? FLAGS[key].default,
      default: FLAGS[key].default,
      updatedAt: row?.updatedAt ?? null,
    };
  });
}

export async function setFlag(db: DbOrTx, key: FlagKey, enabled: boolean, by: string, now: Date) {
  await db
    .insert(featureFlags)
    .values({ key, enabled, updatedBy: by, updatedAt: now })
    .onConflictDoUpdate({
      target: featureFlags.key,
      set: { enabled, updatedBy: by, updatedAt: now },
    });
}
