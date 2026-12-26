'use client';

import { CondicionesPrevias } from './condiciones-previas';
import { HistorialClima } from './historial';
import { SemaforoPulverizar } from './semaforo-pulverizar';

/** Pestaña "Clima" de la ficha completa: condiciones previas arriba e historial abajo. */
export function ClimaTab({ campoId }: { campoId: string }) {
  return (
    <div className="space-y-6" data-testid="tab-clima">
      <SemaforoPulverizar campoId={campoId} />
      <CondicionesPrevias campoId={campoId} />
      <HistorialClima campoId={campoId} />
    </div>
  );
}
