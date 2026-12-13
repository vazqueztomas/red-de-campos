import { PendingPage } from '@/components/pending-page';

/** Ficha completa (tarea 8.6): la ficha pública redirige acá a quien ya tiene acceso vigente. */
export default function Page() {
  return <PendingPage route="campoCompleta" />;
}
