import { AccesosScreen } from '@/features/accesos/accesos-screen';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AccesosScreen campoId={id} />;
}
