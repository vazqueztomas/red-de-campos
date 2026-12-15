import type { Metadata } from 'next';
import { Directorio } from '@/features/profesionales/directorio';

export const metadata: Metadata = { title: 'Profesionales' };

export default function Page() {
  return <Directorio />;
}
