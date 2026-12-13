import { LegalPage } from '@/features/auth/legal';

export const dynamic = 'force-static';

export default function Page() {
  return <LegalPage doc="politica-de-privacidad" testId="legal-privacidad" />;
}
