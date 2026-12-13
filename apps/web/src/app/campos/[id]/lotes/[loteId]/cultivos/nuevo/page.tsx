import { CultivoNuevo } from '@/features/carga/cultivo-form';

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; loteId: string }>;
}) {
  const { id, loteId } = await params;
  return <CultivoNuevo campoId={id} loteId={loteId} />;
}
