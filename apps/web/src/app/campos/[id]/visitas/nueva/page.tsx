import { VisitaNueva } from '@/features/visitas/visita-form';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VisitaNueva campoId={id} />;
}
