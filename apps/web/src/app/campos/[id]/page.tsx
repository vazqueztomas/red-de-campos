import { FichaPublicaPage } from '@/features/ficha-publica/ficha-publica-page';

/**
 * `/campos/[id]`: ficha pública (8.4). Quien tiene acceso vigente es redirigido a la ficha
 * completa (8.6, `/campos/[id]/completa`).
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FichaPublicaPage id={id} />;
}
