import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InvitacionScreen } from '@/features/invitar/invitacion-screen';

// El token es secreto: que no se indexe ni viaje en el Referer a otros sitios.
export const metadata: Metadata = {
  title: 'Invitación a un campo · Tranquera',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <Suspense fallback={null}>
      <InvitacionScreen token={decodeURIComponent(token)} />
    </Suspense>
  );
}
