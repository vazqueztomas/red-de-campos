import { getDb } from './db';
import { clearCachedHome } from './home-cache';
import { clearCachedMe } from './me-cache';
import { setAuthBlocked } from './outbox';

export type { OutboxItem, OutboxStatus } from './db';
export { getDb } from './db';
export * from './home-cache';
export * from './labores';
export * from './me-cache';
export * from './opiniones';
export * from './outbox';
export * from './visitas';

/**
 * Borra TODA la base local (fichas cacheadas y outbox). Hay que llamarla al cerrar sesión, para
 * que el próximo usuario del dispositivo no vea ni envíe datos del anterior.
 */
export async function clearOfflineData(): Promise<void> {
  clearCachedMe();
  clearCachedHome();
  const db = getDb();
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
  setAuthBlocked(false);
}
