import { LoteFicha } from '@/features/lote/lote-ficha';

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; loteId: string }>;
}) {
  const { id, loteId } = await params;
  return <LoteFicha campoId={id} loteId={loteId} />;
}
