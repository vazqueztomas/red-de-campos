import { ClimaZonaScreen } from '@/features/clima-zona/clima-zona-screen';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ campo?: string | string[] }>;
}) {
  const { campo } = await searchParams;
  return <ClimaZonaScreen campoId={typeof campo === 'string' ? campo : undefined} />;
}
