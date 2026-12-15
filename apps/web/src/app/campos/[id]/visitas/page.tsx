import { Bitacora } from '@/features/visitas/bitacora';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Bitacora campoId={id} />;
}
