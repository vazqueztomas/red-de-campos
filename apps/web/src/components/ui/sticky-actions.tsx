import type { ReactNode } from 'react';

/**
 * Barra de acciones fija abajo (el botón principal de un formulario siempre a mano).
 * El contenedor del formulario debe llevar `pb-28` para que no tape el último campo.
 */
export function StickyActions({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-[var(--barra-h,0px)] z-40 border-t-[1.5px] bg-superficie p-3">
      <div className="mx-auto flex max-w-xl flex-wrap items-center gap-3 [&>button]:min-w-0 [&>button]:flex-1">
        {children}
      </div>
    </div>
  );
}
