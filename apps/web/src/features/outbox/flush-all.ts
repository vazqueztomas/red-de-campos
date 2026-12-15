import { flushLabores } from '@/lib/offline/labores';
import { flushOutbox } from '@/lib/offline/outbox';
import { flushVisitas } from '@/lib/offline/visitas';

/** Envía todo lo pendiente del celular: lluvias, visitas (con sus fotos) y labores. Nunca tira. */
export async function flushTodo(): Promise<void> {
  await flushOutbox().catch(() => {});
  await flushVisitas().catch(() => {});
  await flushLabores().catch(() => {});
}
