import { EditarCampo } from '@/features/campo-form/editar-campo';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditarCampo id={id} />;
}
