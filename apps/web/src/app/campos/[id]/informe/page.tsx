import { InformeScreen } from '@/features/informe/informe-screen';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InformeScreen campoId={id} />;
}
