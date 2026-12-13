import { LoteNuevo } from '@/features/carga/lote-form';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LoteNuevo campoId={id} />;
}
