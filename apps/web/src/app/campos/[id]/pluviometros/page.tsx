import { PluviometrosScreen } from '@/features/carga/pluviometros-screen';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PluviometrosScreen campoId={id} />;
}
