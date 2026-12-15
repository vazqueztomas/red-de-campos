import { flushOutbox } from '@/lib/offline/outbox';
import { flushVisitas } from '@/lib/offline/visitas';

/** Envía todo lo pendiente del celular: lluvias y visitas (con sus fotos). Nunca tira. */
export async function flushTodo(): Promise<void> {
  await flushOutbox().catch(() => {});
  await flushVisitas().catch(() => {});
}
