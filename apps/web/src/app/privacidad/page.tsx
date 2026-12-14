import type { Metadata } from 'next';
import { LegalPage } from '@/features/auth/legal';

export const metadata: Metadata = {
  title: 'Política de privacidad',
  description:
    'Cómo Tranquera trata los datos de los campos y de las personas: qué se guarda, quién lo ve y cómo pedir que se borre.',
  alternates: { canonical: '/privacidad' },
};

export const dynamic = 'force-static';

export default function Page() {
  return <LegalPage doc="politica-de-privacidad" testId="legal-privacidad" />;
}
