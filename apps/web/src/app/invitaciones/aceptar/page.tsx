import { Suspense } from 'react';
import { AceptarInvitacion } from '@/features/accesos/aceptar-invitacion';

export default function Page() {
  return (
    <Suspense fallback={null}>
      <AceptarInvitacion />
    </Suspense>
  );
}
