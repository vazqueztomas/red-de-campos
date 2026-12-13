import { AccesosScreen } from '@/features/accesos/accesos-screen';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ invitar?: string }>;
}) {
  const { id } = await params;
  const { invitar } = await searchParams;
  return <AccesosScreen campoId={id} startInvite={invitar === '1'} />;
}
