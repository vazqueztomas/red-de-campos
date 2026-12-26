import { LogoSimbolo } from '@/components/brand/logo';

/**
 * Estructura común del estilo "Lote" para pantallas de cuenta, acceso e invitaciones:
 * columna angosta, título grande y el contenido en una tarjeta blanca de borde fino.
 */
export function Pantalla({
  titulo,
  kicker,
  intro,
  ancho = 'md',
  marca = false,
  children,
  ...rest
}: {
  titulo: React.ReactNode;
  kicker?: string;
  intro?: React.ReactNode;
  ancho?: 'md' | 'lg' | 'xl';
  /** Muestra el sello de la marca arriba (pantallas de ingreso). */
  marca?: boolean;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, 'title'>) {
  const max = { md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-5xl' }[ancho];
  return (
    <main className={`mx-auto flex w-full flex-col gap-5 px-4 py-6 ${max}`} {...rest}>
      <header className="flex flex-col gap-2">
        {marca && <LogoSimbolo className="size-10 text-tierra" />}
        {kicker && (
          <p className="text-sm font-bold uppercase tracking-wide text-cultivo">{kicker}</p>
        )}
        <h1 className="text-3xl leading-tight">{titulo}</h1>
        {intro && <div className="text-lg text-tinta-2">{intro}</div>}
      </header>
      {children}
    </main>
  );
}

/** Tarjeta blanca de borde fino: el contenedor básico de cada bloque. */
export function Tarjeta({
  className = '',
  tono = 'neutro',
  ...props
}: React.HTMLAttributes<HTMLElement> & { tono?: 'neutro' | 'cultivo' | 'aviso' }) {
  const fondo = {
    neutro: 'border-linea-fuerte bg-superficie',
    cultivo: 'border-cultivo bg-cultivo-suave',
    aviso: 'border-aviso-borde bg-aviso text-aviso-tinta',
  }[tono];
  return <section className={`rounded border-[1.5px] p-4 ${fondo} ${className}`} {...props} />;
}

export const btnPrimario =
  'inline-flex min-h-14 w-full items-center justify-center rounded bg-cultivo px-5 py-3 text-lg font-semibold text-white hover:bg-cultivo-oscuro disabled:opacity-60';
export const btnSecundario =
  'inline-flex min-h-14 w-full items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-5 py-3 text-lg font-semibold text-tinta hover:bg-fondo disabled:opacity-60';
