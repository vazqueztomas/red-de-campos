'use client';

import { type ReactNode, useEffect } from 'react';

/** Hoja que sube desde abajo (celular). Se cierra con Escape, tocando afuera o con "Cerrar". */
export function Hoja({
  titulo,
  cerrar,
  onClose,
  children,
}: {
  titulo: string;
  cerrar: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40">
      <button type="button" aria-label={cerrar} onClick={onClose} className="absolute inset-0" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="relative w-full max-w-3xl space-y-3 rounded-t-2xl bg-fondo p-4 pb-6"
      >
        <h2 className="font-semibold text-lg">{titulo}</h2>
        {children}
      </div>
    </div>
  );
}
