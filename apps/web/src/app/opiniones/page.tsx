import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OpinionScreen } from '@/features/opiniones/opinion-screen';

export const metadata: Metadata = {
  title: 'Tu opinión',
  description: 'Contanos qué te parece Tranquera. Tu opinión nos ayuda a mejorarla.',
};

export default function Page() {
  return (
    <Suspense>
      <OpinionScreen />
    </Suspense>
  );
}
