import { Suspense } from 'react';
import { DecidirScreen } from '@/features/acceso/decidir-screen';

export default function Page() {
  return (
    <Suspense fallback={null}>
      <DecidirScreen />
    </Suspense>
  );
}
