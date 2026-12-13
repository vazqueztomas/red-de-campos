import { FichaCompleta } from '@/features/ficha/ficha-completa';

/** Ficha completa (tarea 8.6): la ficha pública redirige acá a quien ya tiene acceso vigente. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FichaCompleta campoId={id} />;
}
