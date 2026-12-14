/** Etiqueta "BETA" que va junto al logo. Sobre fondo oscuro usar `tono="oscuro"`. */
export function BetaBadge({ tono = 'claro' }: { tono?: 'claro' | 'oscuro' }) {
  return (
    <span
      data-testid="beta-badge"
      title="Versión de prueba: puede tener errores"
      className={`rounded-full border px-1.5 py-px font-sans text-[0.625rem] font-bold uppercase leading-4 tracking-wider ${
        tono === 'oscuro' ? 'border-paja text-paja' : 'border-tierra text-tierra'
      }`}
    >
      Beta
    </span>
  );
}
