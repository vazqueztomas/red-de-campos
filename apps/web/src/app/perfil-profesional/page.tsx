import type { Metadata } from 'next';
import { PerfilForm } from '@/features/profesionales/perfil-form';

export const metadata: Metadata = { title: 'Mi perfil profesional' };

export default function Page() {
  return <PerfilForm />;
}
