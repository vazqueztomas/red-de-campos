import type { Metadata } from 'next';
import { LegalPage } from '@/features/auth/legal';

export const metadata: Metadata = {
  title: 'Términos y condiciones',
  description:
    'Las condiciones de uso de Tranquera para responsables de campos y profesionales que consultan sus datos.',
  alternates: { canonical: '/terminos' },
};

export const dynamic = 'force-static';

export default function Page() {
  return <LegalPage doc="terminos-y-condiciones" testId="legal-terminos" />;
}
