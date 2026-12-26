import Link from 'next/link';
import { BetaBadge } from '@/components/brand/beta-badge';
import { LogoSimbolo } from '@/components/brand/logo';
import { VisitBeacon } from '@/features/superadmin/visit-beacon';
import { paths } from '@/lib/routes';
import { APP_VERSION_LABEL } from '@/lib/version';
import {
  MockAviso,
  MockBuscar,
  MockFicha,
  MockInforme,
  MockInvitar,
  MockLabores,
  MockLluvia,
  MockLote,
  MockLotes,
  MockNdvi,
  MockNovedad,
  MockProfesionales,
  MockPulverizar,
  MockRecorrido,
  MockSolicitud,
  MockStock,
  MockSuelo,
  MockVisitas,
  MockZona,
} from './mockups';

/**
 * Landing pública de Tranquera (ruta `/` sin sesión). Componente de servidor: todo el contenido
 * llega en el HTML (SEO y conexiones lentas); la única interacción son enlaces y <details>.
 * Solo describe funciones que existen en el MVP; lo planificado va marcado como "Próximamente".
 */

const REGISTRO = '/registro';
const LOGIN = paths.login();

const btnPrimario =
  'inline-flex min-h-12 items-center justify-center rounded-[0.625rem] bg-cultivo px-5 font-bold text-white hover:bg-cultivo-oscuro';
const btnSecundario =
  'inline-flex min-h-12 items-center justify-center rounded-[0.625rem] border-[1.5px] border-linea-fuerte bg-superficie px-5 font-bold text-tinta hover:border-tinta';

const PASOS_RESPONSABLE = [
  {
    t: 'Creá el perfil del campo',
    d: 'Marcá el punto en el mapa y cargá nombre y localidad. La ficha pública muestra solo una zona aproximada, nunca el punto exacto.',
  },
  {
    t: 'Cargá lo que pasa en el campo',
    d: 'Lluvias por pluviómetro, lotes, cultivos por campaña, análisis de suelo y novedades con foto.',
  },
  {
    t: 'Invitá por WhatsApp y decidí quién entra',
    d: 'Mandás un link de invitación por WhatsApp (o mostrás un código QR) y la persona entra sola, sin emails. También aprobás las solicitudes que te llegan. Podés sacar un acceso cuando quieras.',
  },
];

const PASOS_PROFESIONAL = [
  {
    t: 'Buscá el campo',
    d: 'Por nombre, por provincia y partido, o cerca de donde estás.',
  },
  {
    t: 'Entrá con el link o pedí acceso',
    d: 'Si el responsable te mandó un link, lo tocás, creás tu cuenta y ya estás adentro. Si no, le escribís un mensaje corto desde la ficha y te avisamos cuando lo apruebe.',
  },
  {
    t: 'Planificá el viaje y consultá todo en el lote',
    d: 'Armás el recorrido entre varios campos, y en el lote ves lluvias, suelo y novedades y dejás tu visita con fotos, también sin señal: la ficha queda guardada en tu celular.',
  },
];

const FAQ = [
  {
    q: '¿Cuánto cuesta?',
    a: 'Nada. Tranquera es gratis en esta etapa, para responsables y para profesionales.',
  },
  {
    q: '¿Cómo te cuento qué mejorar?',
    a: 'Desde “Tu opinión”, al pie de cada pantalla: elegís una carita, nos escribís si querés y listo. Podés hacerlo sin cuenta y sin señal; se envía sola cuando vuelve la conexión. Leemos todo.',
  },
  {
    q: '¿Tengo que instalar algo?',
    a: 'No hace falta. Se abre desde el navegador del celular o la computadora, y si querés la agregás a la pantalla de inicio para usarla como una app.',
  },
  {
    q: '¿Quién ve la ubicación de mi campo?',
    a: 'En la búsqueda y en la ficha pública solo se ve una zona aproximada (el punto se corre entre 1 y 3 km, siempre igual) y la superficie en rangos. La ubicación exacta (marcada con un pin en el mapa de la ficha, junto a los lotes), el cómo llegar (con un botón para abrirlo en el mapa del celular) y los contactos los ve solo quien tiene acceso. Además podés ocultar el campo de la búsqueda. Y si querés, elegís mostrar las lluvias (o las lluvias y los cultivos de la campaña) a cualquier persona con cuenta, sin invitación: nunca la ubicación exacta, los lotes ni los análisis.',
  },
  {
    q: '¿Cómo me contacto con el responsable de un campo?',
    a: 'Si tenés acceso, en la ficha están los botones para escribirle por WhatsApp (con un mensaje que ya nombra el campo) o llamarlo. El responsable elige quién ve su teléfono: solo él, quienes tienen acceso (lo normal) o cualquier persona con cuenta, que lo pide con “Ver contacto” desde la ficha pública. El número nunca aparece en la búsqueda.',
  },
  {
    q: '¿Qué diferencia hay entre lector y editor?',
    a: 'El lector consulta todo y puede dejar novedades (por ejemplo, “el camino está cortado”). El editor además carga y corrige lluvias, lotes y análisis. Solo el responsable aprueba accesos y edita los datos del campo.',
  },
  {
    q: '¿Qué pasa si no hay señal en el campo?',
    a: 'Las fichas que abriste quedan guardadas en el celular y se ven sin conexión, con la fecha de la última actualización. Con la ficha abierta antes, podés cargar una lluvia aunque no haya señal: queda en espera y se envía sola cuando vuelve la conexión.',
  },
  {
    q: '¿Cómo invito a alguien a mi campo?',
    a: 'Desde “Accesos” tocás “Invitar”, elegís qué va a poder hacer (solo ver, ver y cargar datos, o responsable) y lo mandás por WhatsApp, copiás el link o mostrás un código QR. No hace falta saber su email. El link es para una persona, vence en una semana y lo podés anular cuando quieras.',
  },
  {
    q: '¿Los accesos vencen?',
    a: 'Si vos querés. Por defecto el acceso de lector vence a los 30 días y el de editor no vence. Tres días antes y el día anterior, la persona recibe un aviso para pedir una extensión.',
  },
  {
    q: '¿En qué países funciona?',
    a: 'Por ahora en Argentina.',
  },
];

function Seccion({
  id,
  eyebrow,
  title,
  intro,
  children,
  className = '',
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  intro?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-titulo` : undefined} className={className}>
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="max-w-2xl">
          {eyebrow && (
            <p className="text-sm font-bold tracking-wide text-tierra uppercase">{eyebrow}</p>
          )}
          <h2 id={id ? `${id}-titulo` : undefined} className="mt-2 text-3xl sm:text-4xl">
            {title}
          </h2>
          {intro && <p className="mt-4 text-lg text-tinta-2">{intro}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

function Pasos({
  titulo,
  pasos,
  acento,
}: {
  titulo: string;
  pasos: { t: string; d: string }[];
  acento: string;
}) {
  return (
    <div className="rounded-[1rem] border-[1.5px] border-linea bg-superficie p-6">
      <h3 className="text-xl">{titulo}</h3>
      <ol className="mt-5 flex flex-col gap-5">
        {pasos.map((p, i) => (
          <li key={p.t} className="flex gap-4">
            <span
              className={`flex size-9 shrink-0 items-center justify-center rounded-full font-display font-extrabold text-white ${acento}`}
              aria-hidden="true"
            >
              {i + 1}
            </span>
            <div>
              <p className="font-bold">
                <span className="sr-only">Paso {i + 1}: </span>
                {p.t}
              </p>
              <p className="mt-1 text-tinta-2">{p.d}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Funcion({
  eyebrow,
  title,
  text,
  bullets,
  visual,
  invertida = false,
}: {
  eyebrow: string;
  title: string;
  text: string;
  bullets: string[];
  visual: React.ReactNode;
  invertida?: boolean;
}) {
  return (
    <article className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
      <div className={invertida ? 'md:order-2' : ''}>
        <p className="text-sm font-bold tracking-wide text-tierra uppercase">{eyebrow}</p>
        <h3 className="mt-2 text-2xl sm:text-3xl">{title}</h3>
        <p className="mt-3 text-lg text-tinta-2">{text}</p>
        <ul className="mt-5 flex flex-col gap-2">
          {bullets.map((b) => (
            <li key={b} className="flex gap-3">
              <Check />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className={invertida ? 'md:order-1' : ''}>{visual}</div>
    </article>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 20 20" className="mt-1 size-5 shrink-0 text-cultivo" aria-hidden="true">
      <path
        d="M4 10.5l4 4 8-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Tarjeta({
  title,
  text,
  visual,
  badge,
}: {
  title: string;
  text: string;
  visual?: React.ReactNode;
  badge?: string;
}) {
  return (
    <article className="flex flex-col gap-4 rounded-[1rem] border-[1.5px] border-linea bg-superficie p-5">
      {visual && <div className="rounded-[0.75rem] bg-fondo p-3">{visual}</div>}
      <div>
        <h3 className="flex flex-wrap items-center gap-2 text-lg">
          {title}
          {badge && (
            <span className="rounded-md bg-aviso px-2 py-0.5 font-sans text-xs font-bold text-aviso-tinta">
              {badge}
            </span>
          )}
        </h3>
        <p className="mt-1 text-tinta-2">{text}</p>
      </div>
    </article>
  );
}

export function Landing() {
  return (
    <div className="bg-fondo text-tinta" data-testid="landing">
      <VisitBeacon />
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-superficie focus:px-3 focus:py-2"
      >
        Saltar al contenido
      </a>
      <p
        data-testid="beta-strip"
        className="bg-paja px-4 py-1.5 text-center text-sm font-semibold text-tinta"
      >
        Tranquera está en BETA: todavía no es la versión final y puede tener errores. Tu opinión nos
        ayuda a mejorarla.
      </p>
      <header className="sticky top-0 z-40 border-b-[1.5px] border-linea bg-tarjeta/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-6">
          <Link
            href={paths.home()}
            className="flex min-h-11 items-center gap-1.5 sm:gap-2 font-display text-lg sm:text-xl font-extrabold tracking-tight"
          >
            <LogoSimbolo className="size-7 sm:size-8 shrink-0 text-tierra" />
            Tranquera
            <BetaBadge />
          </Link>
          <nav
            aria-label="Principal"
            className="flex items-center gap-0 sm:gap-1 text-sm font-semibold"
          >
            <a href="#como-funciona" className="hidden min-h-11 items-center px-3 md:flex">
              Cómo funciona
            </a>
            <a href="#funciones" className="hidden min-h-11 items-center px-3 md:flex">
              Funciones
            </a>
            <a href="#preguntas" className="hidden min-h-11 items-center px-3 md:flex">
              Preguntas
            </a>
            <Link
              href={LOGIN}
              className="flex min-h-11 items-center whitespace-nowrap px-1.5 sm:px-3"
            >
              Ingresar
            </Link>
            <Link
              href={REGISTRO}
              className="flex min-h-11 items-center whitespace-nowrap rounded-[0.625rem] bg-cultivo px-2.5 text-white hover:bg-cultivo-oscuro sm:px-4"
            >
              Crear cuenta
            </Link>
          </nav>
        </div>
      </header>

      <main id="contenido">
        {/* Hero: una promesa, un llamado a la acción. */}
        <section aria-labelledby="hero-titulo" className="overflow-hidden">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 md:grid-cols-[1.1fr_1fr] md:pt-20 md:pb-24">
            <div>
              <p className="inline-flex rounded-full bg-cultivo-suave px-3 py-1 text-sm font-bold text-cultivo-oscuro">
                Para responsables de campo y los profesionales que trabajan con ellos
              </p>
              <h1 id="hero-titulo" className="mt-5 text-4xl leading-[1.05] sm:text-5xl lg:text-6xl">
                Los datos de tu campo, a mano de quien trabaja en él.
              </h1>
              <p className="mt-5 max-w-xl text-lg text-tinta-2 sm:text-xl">
                Cargá lluvias, lotes, cultivos y análisis de suelo en un solo lugar. Vos decidís
                quién los ve, y el muestreador o el agrónomo los consulta en el lote, aunque no haya
                señal.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href={REGISTRO} className={btnPrimario}>
                  Crear cuenta gratis
                </Link>
                <a href="#como-funciona" className={btnSecundario}>
                  Ver cómo funciona
                </a>
              </div>
              <p className="mt-4 text-sm text-tinta-2">
                Gratis en esta etapa · Funciona en el celular, sin instalar nada · ¿Ya tenés cuenta?{' '}
                <Link href={LOGIN} className="font-semibold text-cultivo underline">
                  Ingresá
                </Link>
              </p>
            </div>
            <div className="relative">
              <div
                aria-hidden="true"
                className="absolute -inset-x-10 top-10 bottom-0 -z-10 rounded-[3rem] bg-[radial-gradient(circle_at_30%_30%,var(--color-paja),transparent_60%),radial-gradient(circle_at_80%_70%,var(--color-cultivo-suave),transparent_55%)] opacity-70"
              />
              <MockFicha />
            </div>
          </div>
        </section>

        {/* Franja de garantías (en lugar de logos o números que no tenemos). */}
        <section
          aria-label="Lo esencial"
          className="border-y-[1.5px] border-linea bg-tarjeta text-tinta"
        >
          <ul className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-3 sm:px-6">
            {[
              [
                'Vos aprobás cada acceso',
                'Por defecto nadie ve los datos del campo. Vos elegís si mostrar las lluvias.',
              ],
              ['La ubicación exacta es privada', 'En público solo se muestra una zona aproximada.'],
              ['Funciona sin señal', 'Las fichas se guardan y las lluvias esperan a la conexión.'],
            ].map(([t, d]) => (
              <li key={t}>
                <p className="font-display text-lg font-extrabold text-cultivo">{t}</p>
                <p className="mt-1 text-sm text-tinta-2">{d}</p>
              </li>
            ))}
          </ul>
        </section>

        <Seccion
          id="como-funciona"
          eyebrow="Cómo funciona"
          title="Tres pasos de cada lado de la tranquera"
          intro="El responsable abre la información de su campo; el profesional la encuentra y la usa en el lote."
        >
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <Pasos
              titulo="Si sos responsable del campo"
              pasos={PASOS_RESPONSABLE}
              acento="bg-tierra"
            />
            <Pasos
              titulo="Si sos muestreador, agrónomo o contratista"
              pasos={PASOS_PROFESIONAL}
              acento="bg-cultivo"
            />
          </div>
        </Seccion>

        <Seccion
          id="funciones"
          eyebrow="Funciones"
          title="Todo lo que hace falta saber antes de entrar al lote"
          className="border-t border-tinta/10 bg-superficie/60"
        >
          <div className="mt-14 flex flex-col gap-20 sm:gap-28">
            <Funcion
              eyebrow="Buscar"
              title="Encontrá el campo sin que nadie exponga su ubicación"
              text="Buscá por nombre, filtrá por provincia y partido, o mirá qué campos hay cerca. Los resultados se ven en lista y en el mapa."
              bullets={[
                'Distancias redondeadas y superficie en rangos.',
                'Cada campo se marca en el mapa con su nombre, como zona aproximada: nunca el punto exacto.',
                'El campo que elegís se resalta y el mapa se centra en él.',
                'En el celular podés agrandar cualquier mapa a pantalla completa con un botón, y pasar a la vista satélite con rutas y nombres de lugares.',
                'El responsable puede ocultar su campo de la búsqueda.',
              ]}
              visual={<MockBuscar />}
            />
            <Funcion
              invertida
              eyebrow="Accesos"
              title="Pedís acceso, el responsable lo aprueba con un toque"
              text="Desde la ficha pública mandás una solicitud con un mensaje. El responsable la ve en sus avisos y decide."
              bullets={[
                'Aprobar por 30 días, sin vencimiento, o rechazar.',
                'Roles por campo: lector o editor.',
                'Cambiás el rol o sacás un acceso cuando quieras.',
                'Con acceso, botones para escribir por WhatsApp o llamar al responsable.',
              ]}
              visual={<MockSolicitud />}
            />
            <Funcion
              eyebrow="Invitaciones"
              title="Invitás por WhatsApp, sin emails"
              text="Elegís qué va a poder hacer la persona y le mandás un link. Lo toca desde el celular, ve quién la invita y a qué campo, crea su cuenta y cae directo en la ficha."
              bullets={[
                'Tres opciones claras: solo ver, ver y cargar datos, o responsable.',
                'WhatsApp, copiar el link o código QR para mostrar en persona.',
                'El link vence solo y sirve una vez; ves quién entró y lo podés anular.',
              ]}
              visual={<MockInvitar />}
            />
            <Funcion
              invertida
              eyebrow="Lluvias"
              title="Cada lluvia, por pluviómetro, con el acumulado de la campaña"
              text="La carga es de un solo paso: la fecha ya viene en hoy, ponés los milímetros y elegís el pluviómetro. Los acumulados del mes, la campaña y el año se calculan solos."
              bullets={[
                'Varios pluviómetros por campo, cada uno con sus totales.',
                'Historial de lluvias en la ficha del campo.',
                'Si querés, mostrás las lluvias a cualquiera con cuenta, sin invitación. Vos elegís qué se ve y lo cambiás cuando quieras. Si las compartís, también suman al mapa de lluvias de la zona, sin mostrar cuál es tu campo.',
                'Si cargás sin señal, se envía sola al volver la conexión.',
              ]}
              visual={<MockLluvia />}
            />
            <Funcion
              eyebrow="Recorridos"
              title="Planificá el viaje: a qué campo ir primero y a cuál después"
              text="Elegís los campos que tenés que visitar (por ejemplo, para un muestreo de suelo) y Tranquera te sugiere el orden según la menor distancia y la lluvia, la que cayó y la que se espera."
              bullets={[
                'Sale desde donde estás o desde el mejor comienzo, con kilómetros y tiempo estimados entre campo y campo (en línea recta, con un margen por los caminos).',
                'Va primero a los campos donde se espera lluvia en los próximos días y al final a los que ya están mojados; cada campo muestra la lista de razones, por ejemplo "Llovió 12 mm, la última lluvia fue hace 3 días".',
                'Pone antes los accesos que vencen pronto, y cada dato muestra de dónde sale.',
                'Cambiás el orden a mano con un toque y abrís el recorrido en Google Maps.',
              ]}
              visual={<MockRecorrido />}
            />
            <Funcion
              invertida
              eyebrow="Bitácora de visitas"
              title="Dejá registro de cada visita al lote, con fotos y ubicación"
              text="Si sos muestreador o asesor, anotás qué viste en cada lote, sacás fotos y la visita guarda dónde y cuándo la hiciste. El responsable ve la bitácora completa del campo, con un mapa de las visitas."
              bullets={[
                'Funciona sin señal: la visita y sus fotos quedan guardadas en tu celular y se envían solas cuando vuelve internet.',
                'Las fotos se reducen en el celular antes de enviarse, para no gastar datos.',
                'La ubicación es opcional y la ven solo el responsable del campo y vos; los otros profesionales con acceso no ven tus visitas.',
                'Te avisamos en la app cuando alguien registra una visita en tu campo.',
              ]}
              visual={<MockVisitas />}
            />
            <Funcion
              eyebrow="Directorio de profesionales"
              title="Encontrá a un muestreador o agrónomo y dale acceso a tu campo"
              text="Los profesionales pueden armar un perfil opcional con su zona y sus especialidades. Si sos responsable de un campo, los buscás en el directorio y les das acceso con un toque."
              bullets={[
                'El perfil nace oculto: aparece solo si el profesional lo activa, y lo apaga cuando quiera.',
                'Se ve únicamente con sesión iniciada, y nunca muestra email ni teléfono.',
                'Cada perfil dice en cuántos campos trabajó y en qué partidos, pero nunca el nombre ni la ubicación de esos campos.',
                'Con "Invitar a mi campo" elegís campo, qué puede hacer y por cuánto tiempo; la persona recibe un aviso en la app.',
              ]}
              visual={<MockProfesionales />}
            />
            <Funcion
              invertida
              eyebrow="Ficha de cada lote"
              title="La rotación y el suelo de cada lote, en un solo lugar"
              text="Cada lote tiene su propia ficha, con el nombre o número que quieras: ves de un vistazo el cultivo antecesor, el de esta campaña y el siguiente que planificás, y cargás ahí mismo los análisis de suelo."
              bullets={[
                'Te avisamos si un cultivo se repite en campañas seguidas.',
                'Configurás cada lote: número o código, superficie, tipo y serie de suelo, aptitud y notas propias.',
                'Solo la ve quien tiene acceso completo al campo, nunca la vista pública.',
              ]}
              visual={<MockLote />}
            />
            <Funcion
              eyebrow="Calendario de labores"
              title="El cuaderno de campo de cada lote: qué se hizo y qué viene"
              text="Cargás la siembra, las aplicaciones, la fertilización y la cosecha de cada lote, las que ya hiciste y las que tenés planificadas, y las ves en una lista o en un calendario por mes."
              bullets={[
                'Una misma labor se puede cargar en varios lotes de una vez, con el producto, la dosis o el rinde según el tipo.',
                'Filtrás por campaña y por lote, y marcás una labor planificada como hecha con un toque.',
                'Funciona sin señal: lo que cargues se envía solo al volver internet.',
                'El día antes te avisamos de las labores planificadas. Las labores las ve quien tiene acceso completo al campo, nunca la vista pública.',
              ]}
              visual={<MockLabores />}
            />
            <Funcion
              invertida
              eyebrow="Índice verde satelital"
              title="Mirá cómo viene cada lote desde el satélite, sin pisar el campo"
              text="Dibujás el contorno del lote y Tranquera busca las imágenes del satélite Sentinel-2 y te muestra el índice verde (NDVI): qué tan verde y vigoroso está el cultivo, con su evolución en el tiempo y un mapa del lote pintado por colores para ver manchones."
              bullets={[
                'Mapa dentro del lote, en cuadritos de 10 metros: ves dónde el cultivo viene más flojo (manchones) y vas directo a mirar.',
                'Una imagen nueva cada unos 5 días: elegís la fecha y comparás cómo cambió cada zona.',
                'Solo cuentan las imágenes sin nubes ni sombras: te decimos de qué parte del lote es cada medición.',
                'Es una guía para saber dónde ir a mirar, no reemplaza el recorrido: las partes tapadas por nubes quedan sin color.',
                'Datos abiertos de Copernicus (Sentinel-2). Lo ve quien tiene acceso completo al campo, nunca la vista pública.',
              ]}
              visual={<MockNdvi />}
            />
            <Funcion
              eyebrow="Stock de insumos"
              title="Cuánto gasoil, semilla y químico te queda, sin planilla"
              text="En la pestaña Stock cargás lo que entra y lo que sale de cada insumo (gasoil, semillas, químicos, fertilizantes, alambre) y la app te da el saldo al instante. Sin precios ni contabilidad: solo cantidades."
              bullets={[
                'Cada salida puede asignarse a un lote, para saber qué se usó dónde.',
                'Definís un mínimo por insumo y te marca cuándo queda poco.',
                'No te deja registrar una salida mayor que lo que hay.',
                'Hace falta conexión para cargarlo. Solo lo ve quien tiene acceso completo al campo, nunca la vista pública.',
              ]}
              visual={<MockStock />}
            />
            <Funcion
              invertida
              eyebrow="Lluvias y pronóstico"
              title="Cuánto llovió en la zona y qué se viene, según dónde mires"
              text="Un mapa con la lluvia acumulada de los últimos 7 o 30 días o de la campaña, armado con lo que cargan los campos que eligieron compartir sus lluvias. Abajo, el pronóstico de los próximos días para tu campo, para otro campo o para el punto del mapa que toques."
              bullets={[
                'Cada zona muestra la mediana de varios campos y solo aparece cuando hay al menos 3: nunca se ve la lluvia ni el lugar de un campo solo.',
                'Donde todavía no hay campos suficientes, una estimación con las estaciones meteorológicas de INTA, marcada como estimada.',
                'Pronóstico de MET Noruega a 3 y 7 días, con la fuente a la vista; de un campo ajeno solo se usa la zona aproximada.',
                'Desde la ficha de cualquier campo, un toque en "Ver pronóstico de lluvia".',
              ]}
              visual={<MockZona />}
            />
            <Funcion
              eyebrow="Semáforo para pulverizar"
              title="¿Es buen momento para pulverizar? Mirá el semáforo antes de salir"
              text="En la pestaña Clima de tu campo, un semáforo cruza el pronóstico de viento, lluvia, humedad y temperatura, hora por hora, y te dice si conviene aplicar, si hay que tener cuidado o si es mejor esperar."
              bullets={[
                'Cada color viene con su motivo: por ejemplo, viento de 22 km/h (deriva) o lluvia en las próximas 3 horas (se lava el producto).',
                'Te muestra las próximas 24 horas y la próxima ventana de al menos 2 horas seguidas en verde.',
                'Es una guía orientativa según el pronóstico de la zona, no una recomendación técnica: antes de aplicar, mirá la etiqueta del producto y consultá a tu asesor.',
                'Pronóstico de MET Noruega, con la fuente a la vista. Lo ve quien tiene acceso completo al campo, nunca la vista pública.',
              ]}
              visual={<MockPulverizar />}
            />
          </div>

          <div className="mt-24 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <Tarjeta
              title="Lotes y cultivos"
              text="Dibujá el contorno de cada lote o marcá un punto, y registrá qué se sembró en cada campaña. Si tu campo es chico, usalo en modo simple, sin lotes."
              visual={<MockLotes />}
            />
            <Tarjeta
              title="Análisis de suelo"
              text="Cargá pH, materia orgánica, fósforo, nitratos y otros valores por lote y profundidad, con el PDF del laboratorio adjunto. Buscás un lote por nombre o código y ves todo su historial de análisis."
              visual={<MockSuelo />}
            />
            <Tarjeta
              title="Clima e historial de la zona"
              text="Apenas creás el campo se trae solo el historial de su zona: lluvia, temperatura y humedad del suelo día por día de los últimos 10 años, por semana, mes o campaña, y se actualiza todos los días. Tus pluviómetros mandan; los días sin carga se completan con la lluvia medida por las estaciones de INTA más cercanas (con cuántas son y a qué distancia están) o, donde no hay estaciones a menos de 40 km (la lluvia cambia mucho de un campo a otro), con satélite. Todo queda marcado como estimado."
            />
            <Tarjeta
              title="Compará campañas, lotes y campos"
              text="En la ficha, la pestaña Comparar pone lado a lado hasta cuatro campañas: lluvia mes a mes y acumulada, contra el promedio de la zona; qué se sembró en cada lote con su rinde; y qué se hizo (labores, visitas, novedades, análisis de suelo). Con Lotes comparás hasta cuatro lotes del campo: cultivo y rinde, rotación y cambio del suelo entre análisis. Y desde el inicio, Comparar campos pone tus campos lado a lado en una campaña: lluvia, superficie y rinde promedio. La lluvia se compara por campo, no por lote."
            />
            <Tarjeta
              title="Suelo de referencia del INTA"
              text="La ficha muestra la unidad de suelo de las cartas del INTA (escala 1:50.000) donde está el campo: series, taxonomía y capacidad de uso explicada. Sin acceso se ven los suelos predominantes de la zona, nunca el punto exacto. Hoy cubre la provincia de Buenos Aires."
            />
            <Tarjeta
              title="Condiciones previas al muestreo"
              text="Antes de ir al campo, el muestreador ve cómo venía la zona: lluvia de los últimos 7, 30 y 90 días contra la normal, días desde la última lluvia fuerte y la humedad del suelo."
            />
            <Tarjeta
              title="Informe para el banco, el arrendador o el asesor"
              text="El responsable descarga en PDF (o en CSV para planilla) las lluvias, los cultivos, el suelo y las novedades de una campaña o de las fechas que elija. No incluye la ubicación exacta ni teléfonos, y aclara que son datos cargados por el responsable, sin certificación."
              visual={<MockInforme />}
            />
            <Tarjeta
              title="Resumen semanal en PDF"
              text="Cada lunes te avisamos que ya está el resumen de la semana que pasó: la lluvia día por día y las novedades, en un PDF de una página. Lo abrís desde el aviso, lo descargás o lo compartís por WhatsApp. Se arma al abrirlo, y también podés pedir las últimas ocho semanas."
            />
            <Tarjeta
              title="Novedades con foto"
              text="Responsable, editores y lectores dejan lo que ven en el campo: un camino cortado, una tranquera rota, el estado de un lote."
              visual={<MockNovedad />}
            />
            <Tarjeta
              title="Avisos en el celular"
              text="Activá los avisos y recibilos aunque tengas la app cerrada: solicitudes y aprobaciones de acceso, el vencimiento de un acceso (a los 3 días y el día anterior), lluvias nuevas en tus campos y un resumen si se esperan 10 mm o más en los próximos 3 días. Elegís qué te avisamos y solo mostramos el nombre del campo. En iPhone hace falta tener la app instalada en la pantalla de inicio."
              visual={<MockAviso />}
            />
            <Tarjeta
              title="La lluvia de hoy en un toque"
              text="Desde el inicio tocás 5, 10, 20 o 30 mm (o “Sin lluvia”) y queda cargada para hoy. Si te equivocaste, tenés unos segundos para deshacer. Sin señal queda en espera y se envía sola. En el celular instalado, mantené apretado el ícono para cargar la lluvia directo."
            />
            <Tarjeta
              title="Un inicio que te dice qué hacer"
              text="Al entrar ves lo próximo para hacer: cargar la lluvia, responder a quien pidió acceso o sumar un análisis de suelo. Cada campo muestra su última lluvia, lo acumulado del mes y cuándo cayó la última lluvia fuerte, y si recién empezás hay una lista de primeros pasos."
            />
            <Tarjeta
              title="Todo a un toque, en cualquier pantalla"
              text="Una barra abajo te lleva a Inicio, Buscar, Recorrido y Avisos (con el número de avisos nuevos), y el Menú trae visitas, comparar campos, clima de la zona, profesionales y tu perfil. En la ficha de un campo o de un lote, las pestañas de cada sección quedan arriba. Al cargar un dato, la barra se corre para que el botón de guardar quede siempre a mano."
            />
            <Tarjeta
              title="Hecho para señal débil"
              text="Las fichas que abriste se ven sin conexión, con la hora de la última actualización. Pantallas livianas, letra grande y alto contraste para leer a pleno sol."
            />
            <Tarjeta
              title="Como una app, sin tienda"
              text="Agregala a la pantalla de inicio del celular y abrila como cualquier app. Se actualiza sola."
            />
          </div>
        </Seccion>

        <Seccion
          id="privacidad"
          eyebrow="Tus datos, tus reglas"
          title="La información es del campo, y la abre quien lo maneja"
        >
          <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [
                'Ubicación protegida',
                'El punto público se corre entre 1 y 3 km y queda fijo, para que no se pueda adivinar con búsquedas repetidas.',
              ],
              [
                'Permisos claros',
                'Responsable, “ver y cargar datos” o “solo ver”: cada uno puede lo justo. Siempre queda al menos un responsable.',
              ],
              [
                'Accesos que vencen solos',
                'Al lector se le corta el acceso a los 30 días si no lo extendés. Sin trámites.',
              ],
              [
                'Archivos privados',
                'Los PDF y las fotos se guardan en almacenamiento privado y se abren con enlaces que vencen.',
              ],
            ].map(([t, d]) => (
              <li key={t} className="border-t-[3px] border-tierra pt-4">
                <p className="font-display text-lg font-extrabold">{t}</p>
                <p className="mt-1 text-tinta-2">{d}</p>
              </li>
            ))}
          </ul>
        </Seccion>

        <Seccion
          id="preguntas"
          eyebrow="Preguntas frecuentes"
          title="Lo que suelen preguntar"
          className="border-t border-tinta/10 bg-superficie/60"
        >
          <div className="mt-10 flex max-w-3xl flex-col gap-3">
            {FAQ.map((f) => (
              <details
                key={f.q}
                className="group rounded-[0.75rem] border-[1.5px] border-linea bg-superficie px-5 py-1 open:pb-4"
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 font-bold [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span
                    aria-hidden="true"
                    className="font-display text-2xl text-tierra transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="text-tinta-2">{f.a}</p>
              </details>
            ))}
          </div>
        </Seccion>

        <section aria-labelledby="cta-titulo" className="bg-tierra text-crema">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <h2 id="cta-titulo" className="text-3xl text-white sm:text-4xl">
                Abrí la información de tu campo.
              </h2>
              <p className="mt-3 text-lg text-crema">
                Creá tu cuenta en un minuto y cargá tu primer campo hoy. Si sos profesional, buscá
                el campo donde trabajás y pedí acceso.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href={REGISTRO}
                className="inline-flex min-h-12 items-center justify-center rounded-[0.625rem] bg-crema px-5 font-bold text-tinta hover:bg-white"
              >
                Crear cuenta gratis
              </Link>
              <Link
                href={LOGIN}
                className="inline-flex min-h-12 items-center justify-center rounded-[0.625rem] border-[1.5px] border-crema/70 px-5 font-bold text-white hover:border-white"
              >
                Ya tengo cuenta
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-tinta text-fondo">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="flex items-center gap-2 font-display text-lg font-extrabold">
            <LogoSimbolo className="size-7 text-paja" />
            Tranquera
          </p>
          <nav aria-label="Legales" className="flex gap-4">
            <Link href="/terminos" className="underline">
              Términos y condiciones
            </Link>
            <Link href="/privacidad" className="underline">
              Privacidad
            </Link>
            <Link href="/opiniones?desde=landing" className="underline">
              Tu opinión
            </Link>
          </nav>
          <p className="text-fondo/80">
            <span data-testid="app-version">{APP_VERSION_LABEL}</span> · © 2026
          </p>
        </div>
      </footer>
    </div>
  );
}
