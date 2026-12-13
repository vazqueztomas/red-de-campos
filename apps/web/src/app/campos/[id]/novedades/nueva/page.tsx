import { NovedadNueva } from '@/features/carga/novedad-form';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NovedadNueva campoId={id} />;
}
