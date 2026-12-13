import { LegalPage } from '@/features/auth/legal';

export const dynamic = 'force-static';

export default function Page() {
  return <LegalPage doc="terminos-y-condiciones" testId="legal-terminos" />;
}
