/**
 * Pantallas de muestra de la landing: maquetas livianas en HTML/CSS con datos de ejemplo,
 * dibujadas con los mismos tokens del estilo "Lote" que usa la app. No cargan imágenes.
 * Cada maqueta es una imagen para lectores de pantalla (role="img" + aria-label).
 */

import { LogoSimbolo } from '@/components/brand/logo';

function Screen({
  label,
  title,
  children,
  className = '',
  inicio = 'Inicio',
}: {
  label: string;
  title: string;
  children: React.ReactNode;
  className?: string;
  /** Entrada de la barra de abajo que se muestra activa. */
  inicio?: string;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className={`mx-auto w-full max-w-[22rem] overflow-hidden rounded-[1.75rem] border-[6px] border-tinta bg-fondo shadow-[0_24px_48px_-24px_rgba(26,43,30,0.45)] ${className}`}
    >
      <div className="flex items-center justify-between border-b-[1.5px] border-linea bg-tarjeta px-3 py-2 text-xs font-semibold text-tinta">
        <span className="flex items-center gap-1.5">
          <LogoSimbolo className="size-4 shrink-0 text-tierra" />
          <span className="font-display text-sm font-extrabold">{title}</span>
        </span>
        <span
          className="rounded-full border border-tierra px-1.5 text-[0.6rem] text-tierra"
          aria-hidden="true"
        >
          BETA
        </span>
      </div>
      <div className="p-3 text-left text-sm">{children}</div>
      <div
        className="flex border-t-[1.5px] border-linea bg-superficie text-center text-[0.65rem] font-semibold text-tinta-2"
        aria-hidden="true"
      >
        {['Inicio', 'Buscar', 'Recorrido', 'Avisos', 'Menú'].map((x) => (
          <span key={x} className={`flex-1 py-2 ${x === inicio ? 'text-cultivo' : ''}`}>
            {x}
          </span>
        ))}
      </div>
    </div>
  );
}

const card = 'rounded-[0.625rem] border-[1.5px] border-linea bg-superficie p-3';

/** Lluvias por mes de la campaña de ejemplo (mm). */
const MESES = [
  ['jul', 18],
  ['ago', 32],
  ['sep', 54],
  ['oct', 96],
  ['nov', 118],
  ['dic', 74],
] as const;

export function MockFicha() {
  const max = 120;
  return (
    <Screen
      title="La Esperanza"
      label="Ejemplo de ficha completa de un campo sin señal: banner de datos guardados, 392 milímetros acumulados en la campaña y lluvias por mes."
    >
      <div
        className="-mx-3 -mt-3 mb-3 flex border-b-[1.5px] border-linea bg-tarjeta text-center text-[0.7rem] font-semibold text-tinta-2"
        aria-hidden="true"
      >
        <span className="flex-1 border-t-2 border-cultivo py-2 text-cultivo">Resumen</span>
        <span className="flex-1 py-2">Lotes</span>
        <span className="flex-1 py-2">Labores</span>
        <span className="flex-1 py-2">Más</span>
      </div>
      <p className="rounded-md bg-aviso px-2 py-1 text-xs font-bold text-aviso-tinta">
        Sin conexión · datos al 12/12 18:40
      </p>
      <div className={`${card} mt-3`}>
        <p className="text-xs text-tinta-2">Campaña 2026/27 · Pluviómetro Casa</p>
        <p className="font-display text-3xl font-extrabold text-lluvia">
          392 <span className="text-base">mm</span>
        </p>
        <div className="mt-2 flex h-24 items-end gap-2 border-b border-linea-fuerte">
          {MESES.map(([mes, mm]) => (
            <div key={mes} className="flex flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[0.6rem] text-tinta-2">{mes === 'nov' ? mm : ''}</span>
              <span
                className="w-full max-w-5 rounded-t bg-lluvia"
                style={{ height: `${(mm / max) * 72}px` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-2 text-[0.6rem] text-tinta-2">
          {MESES.map(([mes]) => (
            <span key={mes} className="flex-1 text-center">
              {mes}
            </span>
          ))}
        </div>
      </div>
      <ul className="mt-3 flex flex-col gap-1.5">
        {[
          ['11/12', '22 mm', 'Casa'],
          ['04/12', '8 mm', 'Bajo'],
          ['28/11', '41 mm', 'Casa'],
        ].map(([f, mm, p]) => (
          <li key={f} className={`${card} flex items-center justify-between py-2`}>
            <span className="text-tinta-2">{f}</span>
            <span className="text-xs text-tinta-2">{p}</span>
            <span className="font-bold text-lluvia">{mm}</span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

export function MockBuscar() {
  return (
    <Screen
      title="Buscar"
      label="Ejemplo de búsqueda: un mapa con zonas aproximadas que llevan el nombre de cada campo, el elegido resaltado, y resultados con distancia redondeada y superficie en rangos."
    >
      <div className="rounded-[0.625rem] border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2 text-tinta-2">
        Pergamino
      </div>
      <div className="relative mt-3 h-28 overflow-hidden rounded-[0.625rem] border-[1.5px] border-linea bg-cultivo-suave">
        <div className="absolute inset-0 bg-[linear-gradient(115deg,transparent_46%,rgba(122,78,42,0.18)_47%,rgba(122,78,42,0.18)_49%,transparent_50%),linear-gradient(20deg,transparent_60%,rgba(29,90,158,0.18)_61%,rgba(29,90,158,0.18)_63%,transparent_64%)]" />
        {(
          [
            ['top-4 left-6', 'La Esperanza', true],
            ['top-14 left-36', 'El Ombú', false],
          ] as const
        ).map(([pos, n, sel]) => (
          <span key={n} className={`absolute flex items-center gap-1 ${pos}`}>
            <span
              className={`size-10 rounded-full border-2 border-dashed ${sel ? 'border-tierra bg-tierra/25' : 'border-cultivo bg-cultivo/15'}`}
            />
            <span
              className={`rounded border-2 bg-white px-1.5 text-[0.6875rem] font-semibold text-tinta ${sel ? 'border-tierra' : 'border-cultivo'}`}
            >
              {n}
            </span>
          </span>
        ))}
      </div>
      <ul className="mt-3 flex flex-col gap-2">
        {[
          ['La Esperanza', 'Pergamino, Buenos Aires', 'a ~10 km', '500–1000 ha'],
          ['El Ombú', 'Junín, Buenos Aires', 'a ~55 km', '100–500 ha'],
        ].map(([n, l, d, s]) => (
          <li key={n} className={card}>
            <span className="block font-bold">{n}</span>
            <span className="block text-xs text-tinta-2">{l}</span>
            <span className="mt-1 flex gap-2 text-xs">
              <span className="rounded-md bg-fondo px-2 py-0.5">{d}</span>
              <span className="rounded-md bg-fondo px-2 py-0.5">{s}</span>
            </span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

export function MockSolicitud() {
  return (
    <Screen
      title="Accesos"
      label="Ejemplo de la pantalla de accesos: una solicitud pendiente de un muestreador con los botones aprobar 30 días, sin vencimiento o rechazar, y la lista de miembros con su rol."
    >
      <p className="text-xs font-bold tracking-wide text-tinta-2 uppercase">Solicitudes</p>
      <div className={`${card} mt-1.5`}>
        <p className="font-bold">Martina Gómez · Muestreadora</p>
        <p className="mt-1 text-tinta-2">
          “Hola, mañana muestreo los lotes 3 y 4 para el análisis.”
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
          <span className="rounded-md bg-cultivo px-2.5 py-1.5 text-white">Aprobar 30 días</span>
          <span className="rounded-md border-[1.5px] border-linea-fuerte px-2.5 py-1.5">
            Sin vencimiento
          </span>
          <span className="rounded-md px-2.5 py-1.5 text-peligro">Rechazar</span>
        </div>
      </div>
      <p className="mt-3 text-xs font-bold tracking-wide text-tinta-2 uppercase">Miembros</p>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {[
          ['Vos', 'Responsable', null],
          ['Ignacio Ruiz', 'Editor', null],
          ['Laura Sosa', 'Lector', 'vence en 3 días'],
        ].map(([n, r, v]) => (
          <li key={n} className={`${card} flex items-center justify-between gap-2 py-2`}>
            <span className="font-semibold">{n}</span>
            <span className="flex items-center gap-1.5 text-xs">
              {r}
              {v && (
                <span className="rounded-md bg-aviso px-1.5 py-0.5 font-bold text-aviso-tinta">
                  {v}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

export function MockLluvia() {
  return (
    <Screen
      title="Cargar lluvia"
      label="Ejemplo del formulario de lluvia: fecha de hoy, 22 milímetros, pluviómetro Casa y el aviso de que se envía al volver la señal."
    >
      <div className="flex flex-col gap-2">
        <div className="text-xs font-semibold text-tinta-2">
          Fecha
          <span className={`${card} mt-1 block py-2 text-sm text-tinta`}>Hoy, 13/12</span>
        </div>
        <div className="text-xs font-semibold text-tinta-2">
          Milímetros
          <span
            className={`${card} mt-1 block py-2 font-display text-3xl font-extrabold text-lluvia`}
          >
            22
          </span>
        </div>
        <div className="text-xs font-semibold text-tinta-2">
          Pluviómetro
          <span className={`${card} mt-1 block py-2 text-sm text-tinta`}>Casa</span>
        </div>
        <span className="mt-1 rounded-[0.625rem] bg-cultivo py-2.5 text-center font-bold text-white">
          Guardar
        </span>
        <p className="rounded-md bg-aviso px-2 py-1.5 text-xs font-bold text-aviso-tinta">
          Sin señal: 2 lluvias esperando. Se envían solas cuando vuelva la conexión.
        </p>
      </div>
    </Screen>
  );
}

export function MockLotes() {
  return (
    <div
      role="img"
      aria-label="Ejemplo de lotes dibujados sobre el mapa con su cultivo de la campaña."
      className={`${card} w-full`}
    >
      <svg viewBox="0 0 200 90" className="h-24 w-full" aria-hidden="true">
        <rect width="200" height="90" rx="8" fill="var(--color-cultivo-suave)" />
        <path
          d="M12 12 L92 8 L98 52 L16 60 Z"
          fill="var(--color-cultivo)"
          fillOpacity=".2"
          stroke="var(--color-cultivo)"
          strokeWidth="2"
        />
        <path
          d="M104 10 L186 14 L182 78 L108 70 Z"
          fill="var(--color-paja)"
          fillOpacity=".45"
          stroke="var(--color-tierra)"
          strokeWidth="2"
        />
        <path
          d="M18 66 L98 58 L102 82 L20 84 Z"
          fill="var(--color-cultivo)"
          fillOpacity=".35"
          stroke="var(--color-cultivo)"
          strokeWidth="2"
        />
      </svg>
      <ul className="mt-2 flex flex-col gap-1 text-xs">
        <li className="flex justify-between">
          <span className="font-semibold">Lote 1 · 82 ha</span>
          <span className="text-tinta-2">Soja 1ª</span>
        </li>
        <li className="flex justify-between">
          <span className="font-semibold">Lote 2 · 120 ha</span>
          <span className="text-tinta-2">Maíz tardío</span>
        </li>
      </ul>
      <p className="mt-2 inline-flex rounded-md bg-cultivo px-2 py-1 text-xs font-semibold text-white">
        + Agregar un lote
      </p>
    </div>
  );
}

export function MockSuelo() {
  return (
    <div
      role="img"
      aria-label="Ejemplo de análisis de suelo de 0 a 20 centímetros con pH, materia orgánica, fósforo y nitratos, y el PDF del laboratorio."
      className={`${card} w-full`}
    >
      <p className="text-xs text-tinta-2">Lote 1 · 0–20 cm · 03/09</p>
      <dl className="mt-2 grid grid-cols-4 gap-1 text-center">
        {[
          ['pH', '6,1'],
          ['MO', '3,2 %'],
          ['P', '14 ppm'],
          ['N-NO₃', '18 ppm'],
        ].map(([k, v]) => (
          <div key={k} className="rounded-md bg-fondo px-1 py-1.5">
            <dt className="text-[0.65rem] text-tinta-2">{k}</dt>
            <dd className="text-xs font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-2 flex flex-wrap gap-1">
        <p className="inline-flex rounded-md border-[1.5px] border-linea-fuerte px-2 py-1 text-xs font-semibold">
          PDF del laboratorio
        </p>
        <p className="inline-flex rounded-md bg-cultivo px-2 py-1 text-xs font-semibold text-white">
          + Cargar análisis de suelo
        </p>
      </div>
    </div>
  );
}

export function MockAviso() {
  return (
    <div
      role="img"
      aria-label="Ejemplo de aviso en el celular: llovió en El Ombú, se cargaron 22 milímetros. Debajo, otro aviso: tu acceso a La Esperanza vence pronto."
      className={`${card} w-full`}
    >
      <p className="text-xs font-bold text-aviso-tinta">Tranquera · ahora</p>
      <p className="mt-1 font-semibold">Llovió en El Ombú</p>
      <p className="text-sm text-tinta-2">Se cargaron 22 mm</p>
      <p className="mt-3 text-xs font-bold text-aviso-tinta">Tranquera · hace 1 día</p>
      <p className="mt-1 font-semibold">Tu acceso vence pronto</p>
      <p className="text-sm text-tinta-2">Pedí una extensión desde la ficha.</p>
    </div>
  );
}

export function MockNovedad() {
  return (
    <div
      role="img"
      aria-label="Ejemplo de novedad con foto: el camino del fondo está cortado por agua."
      className={`${card} w-full`}
    >
      <div className="flex gap-2">
        <span className="h-14 w-16 shrink-0 rounded-md bg-[linear-gradient(160deg,var(--color-cultivo-suave),var(--color-paja))]" />
        <div>
          <p className="text-xs text-tinta-2">Martina · Lote 3 · hoy</p>
          <p className="mt-0.5 text-sm font-semibold">El camino del fondo está cortado por agua.</p>
        </div>
      </div>
    </div>
  );
}

export function MockInvitar() {
  return (
    <Screen
      title="Invitar"
      label="Ejemplo de la pantalla para invitar: se elige qué puede hacer la persona (solo ver, ver y cargar datos o responsable) y después aparecen los botones enviar por WhatsApp, copiar link y mostrar código QR."
    >
      <p className="text-xs font-bold tracking-wide text-tinta-2 uppercase">
        ¿Qué va a poder hacer?
      </p>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {[
          ['Solo ver', 'Lluvias, lotes, cultivos y suelo.', false],
          ['Ver y cargar datos', 'Además anota lluvias y análisis.', true],
          ['Responsable', 'Puede todo, también invitar.', false],
        ].map(([n, d, on]) => (
          <li
            key={n as string}
            className={`${card} py-2 ${on ? 'border-cultivo bg-cultivo-suave' : ''}`}
          >
            <span className="block font-bold">{n}</span>
            <span className="block text-xs text-tinta-2">{d}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-col gap-1.5 text-sm font-bold">
        <span className="rounded-[0.625rem] bg-[#1f7a3d] px-3 py-2.5 text-center text-white">
          Enviar por WhatsApp
        </span>
        <span className="rounded-[0.625rem] border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2.5 text-center">
          Copiar link
        </span>
        <span className="rounded-[0.625rem] border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2.5 text-center">
          Mostrar código QR
        </span>
      </div>
    </Screen>
  );
}

export function MockRecorrido() {
  const paradas = [
    [
      '1',
      'La Esperanza',
      ['Llovió 12 mm, la última lluvia fue hace 3 días', 'Es el mejor campo para empezar'],
    ],
    [
      '2',
      'El Ombú',
      ['Llovió 14 mm, la última lluvia fue hace 2 días', 'A 18 km del campo anterior'],
    ],
    [
      '3',
      'Los Tres Ceibos',
      [
        'Al final: llovió 42 mm hace poco, conviene dejar que el suelo se oree',
        'A 31 km del campo anterior',
      ],
    ],
  ] as const;
  return (
    <Screen
      label="Ejemplo de recorrido de muestreo: tres campos ordenados para visitar, cada uno con la lista de razones: cuánto llovió y hace cuántos días, y la distancia al campo anterior."
      title="Tu recorrido"
    >
      <p className="font-bold">49 km · aprox. 1 h de viaje (estimado)</p>
      <ol className="mt-2 flex flex-col gap-2">
        {paradas.map(([n, nombre, razones]) => (
          <li key={n} className={`${card} flex items-start gap-3`}>
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-cultivo font-display font-extrabold text-white"
              aria-hidden="true"
            >
              {n}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{nombre}</span>
              <ul className="mt-0.5 list-disc pl-4 text-xs text-tinta-2">
                {razones.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </span>
          </li>
        ))}
      </ol>
    </Screen>
  );
}

export function MockInforme() {
  const secciones = ['Lluvias', 'Cultivos', 'Suelo', 'Novedades'];
  return (
    <Screen
      label="Ejemplo de informe del campo: se eligen las secciones y el período y se descarga en PDF o CSV."
      title="Informe del campo"
    >
      <p className="font-bold">La Esperanza · campaña 2025/26</p>
      <ul className="mt-2 flex flex-col gap-2">
        {secciones.map((s) => (
          <li key={s} className={`${card} flex items-center gap-2`}>
            <span
              className="flex size-5 items-center justify-center rounded border-[1.5px] border-cultivo bg-cultivo text-xs text-white"
              aria-hidden="true"
            >
              ✓
            </span>
            {s}
          </li>
        ))}
      </ul>
      <p className="mt-3 rounded bg-cultivo px-3 py-2 text-center font-bold text-white">
        Descargar PDF
      </p>
    </Screen>
  );
}

export function MockVisitas() {
  const visitas = [
    [
      'Hoy 10:40',
      'Lote 3 · María (muestreo de suelo)',
      'Humedad buena a 20 cm. Tomé 12 submuestras.',
      '3 fotos · con ubicación',
    ],
    [
      'Ayer 16:15',
      'Lote 1 · Pablo',
      'Rastrojo parejo, sin encharcamientos.',
      '2 fotos · con ubicación',
    ],
  ] as const;
  return (
    <Screen
      label="Ejemplo de la bitácora de visitas de un campo: cada visita con fecha, lote, quién la hizo, una nota, la cantidad de fotos y si tiene ubicación."
      title="Bitácora de visitas"
    >
      <ul className="flex flex-col gap-2">
        {visitas.map(([cuando, donde, nota, extra]) => (
          <li key={cuando} className={card}>
            <span className="block font-bold">{cuando}</span>
            <span className="block text-xs text-tinta-2">{donde}</span>
            <span className="mt-1 block text-sm">{nota}</span>
            <span className="mt-1 block text-xs text-tinta-2">{extra}</span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

export function MockProfesionales() {
  const perfiles = [
    ['María Gómez', 'Muestreadora · Suelos, plagas', 'Buenos Aires · 14 campos visitados'],
    ['Pablo Ruiz', 'Agrónomo · Maíz, soja', 'Córdoba · 9 campos visitados'],
  ] as const;
  return (
    <Screen
      label="Ejemplo del directorio de profesionales: cada perfil con nombre, tipo, especialidades, zona y cantidad de campos visitados, y el botón Invitar a mi campo."
      title="Profesionales"
    >
      <ul className="flex flex-col gap-2">
        {perfiles.map(([nombre, tipo, zona]) => (
          <li key={nombre} className={card}>
            <span className="block font-bold">{nombre}</span>
            <span className="block text-xs text-tinta-2">{tipo}</span>
            <span className="mt-1 block text-sm">{zona}</span>
            <span className="mt-2 inline-block rounded border-[1.5px] border-linea-fuerte px-2 py-1 text-xs font-bold">
              Invitar a mi campo
            </span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

export function MockLabores() {
  const labores = [
    ['Siembra', 'Lote 2 · soja DM 46i', 'Hecha · 5 oct', 'bg-emerald-600'],
    ['Aplicación', 'Lote 2 · glifosato 2 l/ha', 'Planificada · mañana', 'bg-sky-600'],
    ['Fertilización', 'Lote 1 · urea 120 kg/ha', 'Planificada · 22 dic', 'bg-amber-600'],
  ] as const;
  return (
    <Screen
      label="Ejemplo del calendario de labores de un campo: una lista con siembra, aplicación y fertilización por lote, cada una con su fecha y si está hecha o planificada."
      title="Labores de la campaña 2026/27"
    >
      <ul className="flex flex-col gap-2">
        {labores.map(([tipo, que, estado, color]) => (
          <li key={tipo} className={card}>
            <span className="flex items-center gap-2 font-bold">
              <span className={`h-2.5 w-2.5 rounded-full ${color}`} aria-hidden="true" />
              {tipo}
            </span>
            <span className="block text-sm">{que}</span>
            <span className="block text-xs text-tinta-2">{estado}</span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

export function MockNdvi() {
  const puntos = [
    ['5 nov', 0.18],
    ['20 nov', 0.31],
    ['5 dic', 0.52],
    ['20 dic', 0.74],
  ] as const;
  const x = (i: number) => 20 + i * 86;
  const y = (v: number) => 90 - v * 80;
  return (
    <Screen
      label="Ejemplo del índice verde de un lote: un mapa del lote pintado en cuadritos, de verde oscuro a amarillo, con un manchón amarillo; el último valor, 0,74, vigor alto, y una línea que sube de 0,18 a 0,74 en cuatro imágenes del satélite."
      title="Lote 12 · Índice verde"
    >
      <div className={card}>
        <span className="block">
          <span className="text-2xl font-bold">0,74</span>{' '}
          <span className="font-bold">vigor alto</span>
        </span>
        <span className="block text-xs text-tinta-2">
          imagen del 20 dic · 92 % del lote sin nubes
        </span>
        <svg viewBox="0 0 300 96" className="mt-2 w-full" aria-hidden="true">
          {Array.from({ length: 12 * 5 }, (_, i) => {
            const c = i % 12;
            const r = Math.floor(i / 12);
            // manchón de bajo vigor en la esquina inferior derecha
            const d = Math.hypot(c - 9, r - 3.2);
            const v = d < 1.4 ? 0.22 : d < 2.6 ? 0.45 : 0.68 + ((c * 7 + r * 3) % 5) * 0.03;
            const color =
              v < 0.3 ? '#d8b04a' : v < 0.55 ? '#b5cf4e' : v < 0.72 ? '#5bab45' : '#1c6b30';
            return (
              <rect
                key={`${c}-${r}`}
                x={30 + c * 20}
                y={4 + r * 18}
                width="19"
                height="17"
                fill={color}
              />
            );
          })}
        </svg>
        <svg viewBox="0 0 300 110" className="mt-2 w-full text-cultivo" aria-hidden="true">
          <line x1="20" x2="280" y1={y(0)} y2={y(0)} stroke="currentColor" opacity="0.2" />
          <line x1="20" x2="280" y1={y(1)} y2={y(1)} stroke="currentColor" opacity="0.2" />
          <path
            d={puntos.map(([, v], i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          />
          {puntos.map(([f, v], i) => (
            <g key={f}>
              <circle cx={x(i)} cy={y(v)} r="3.5" fill="currentColor" />
              <text
                x={x(i)}
                y="106"
                textAnchor="middle"
                fontSize="9"
                fill="currentColor"
                opacity="0.7"
              >
                {f}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </Screen>
  );
}

export function MockStock() {
  const insumos = [
    ['Gasoil', '250 l', 'Stock bajo: mínimo 300 l'],
    ['Semilla de soja DM 46i', '8 bolsas', 'Último movimiento 5 oct'],
    ['Glifosato', '60 l', 'Último movimiento 16 dic'],
  ] as const;
  return (
    <Screen
      label="Ejemplo de la pestaña Stock de un campo: una lista de insumos, como gasoil, semilla y glifosato, cada uno con su saldo y un aviso cuando queda poco."
      title="Stock de insumos"
    >
      <ul className="flex flex-col gap-2">
        {insumos.map(([nombre, saldo, nota]) => (
          <li key={nombre} className={card}>
            <span className="flex items-baseline justify-between gap-2 font-bold">
              {nombre}
              <span>{saldo}</span>
            </span>
            <span className="block text-xs text-tinta-2">{nota}</span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

export function MockLote() {
  const tarjetas = [
    ['Antecesor', 'Maíz', '2025/26'],
    ['Campaña actual', 'Soja', '2026/27'],
    ['Siguiente', 'Trigo', '2027/28 · planificado'],
  ] as const;
  return (
    <Screen
      label="Ejemplo de la ficha de un lote: tres tarjetas con el cultivo antecesor, el actual y el siguiente, y debajo el último análisis de suelo del lote."
      title="Lote 12 · La Cañada"
    >
      <div className="grid grid-cols-3 gap-2">
        {tarjetas.map(([rol, cultivo, campana]) => (
          <div key={rol} className={card}>
            <span className="block text-[10px] uppercase text-tinta-2">{rol}</span>
            <span className="block font-bold">{cultivo}</span>
            <span className="block text-[10px] text-tinta-2">{campana}</span>
          </div>
        ))}
      </div>
      <div className={`${card} mt-2`}>
        <span className="block font-bold">Análisis de suelo · 1 oct</span>
        <span className="block text-sm">pH 6,4 · MO 3,1 % · P 18 ppm</span>
      </div>
    </Screen>
  );
}

export function MockZona() {
  const celdas = [
    ['bg-[#dbe9f6]', 'bg-[#a3c9e8]', 'bg-[#5b9fd3]', 'bg-[#a3c9e8]'],
    ['bg-[#a3c9e8]', 'bg-[#2b6fb3]', 'bg-[#143f7a]', 'bg-[#5b9fd3]'],
    ['bg-[#dbe9f6]', 'bg-[#5b9fd3]', 'bg-[#2b6fb3]', 'bg-[#a3c9e8]'],
  ];
  return (
    <Screen
      label="Ejemplo del mapa de lluvias de la zona: celdas en distintos azules según los milímetros caídos, y debajo el pronóstico de los próximos días con barras por día."
      title="Lluvias de la zona"
    >
      <div className="grid grid-cols-4 gap-0.5 overflow-hidden rounded" aria-hidden="true">
        {celdas.flat().map((c, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: maqueta estática
          <span key={i} className={`h-9 ${c}`} />
        ))}
      </div>
      <p className="mt-2 text-xs text-tinta-2">Mediana de 4 campos · últimos 7 días: 24 mm</p>
      <p className="mt-3 font-bold">Pronóstico en La Esperanza</p>
      <ul className="mt-1 flex flex-col gap-1 text-xs">
        {[
          ['Hoy', '3 mm', 'w-1/6'],
          ['Mañana', '14 mm', 'w-3/5'],
          ['Jueves', '6 mm', 'w-1/3'],
        ].map(([dia, mm, w]) => (
          <li key={dia} className="flex items-center gap-2">
            <span className="w-14 shrink-0">{dia}</span>
            <span className="h-2.5 flex-1 rounded-sm bg-linea">
              <span className={`block h-2.5 rounded-sm bg-[#2b6fb3] ${w}`} />
            </span>
            <span className="w-12 text-right font-semibold">{mm}</span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

export function MockPulverizar() {
  const horas: Array<[string, 'verde' | 'amarillo' | 'rojo']> = [
    ['9', 'rojo'],
    ['10', 'amarillo'],
    ['11', 'verde'],
    ['12', 'verde'],
    ['13', 'verde'],
    ['14', 'amarillo'],
    ['15', 'rojo'],
    ['16', 'rojo'],
  ];
  const color = { verde: 'bg-green-600', amarillo: 'bg-yellow-400', rojo: 'bg-red-600' } as const;
  return (
    <Screen
      label="Ejemplo del semáforo para pulverizar: ahora en amarillo, con cuidado, por viento de 17 kilómetros por hora; la próxima ventana buena es de 11 a 14 horas."
      title="El Ombú · Semáforo para pulverizar"
    >
      <div className={card}>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-6 rounded-full bg-yellow-400" />
          <span className="font-bold">Con cuidado</span>
        </span>
        <span className="mt-2 block text-xs">
          Viento 17 km/h: las gotas pueden derivar a otros lotes
        </span>
        <span className="block text-xs">Lluvia 0 mm · Humedad 70 % · 22 °C: bien</span>
        <span className="mt-2 flex gap-0.5" aria-hidden="true">
          {horas.map(([h, n]) => (
            <span key={h} className="flex flex-1 flex-col items-center gap-0.5">
              <span className={`h-5 w-full rounded-sm ${color[n]}`} />
              <span className="text-[9px] text-tinta-2">{h}</span>
            </span>
          ))}
        </span>
        <span className="mt-2 block text-xs font-bold">Próxima ventana buena: 11 a 14 h</span>
        <span className="block text-[10px] text-tinta-2">
          Orientativo, no reemplaza a tu asesor
        </span>
      </div>
    </Screen>
  );
}
