// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALE, messages } from '@/i18n/messages';
import { HomeScreen } from './home-screen';
import { daysUntil } from './types';

type Handler = (path: string, opts?: { query?: Record<string, unknown> }) => unknown;
let handler: Handler = () => ({});
let failAll = false;
vi.mock('@/lib/api', () => ({
  api: async (path: string, opts?: { query?: Record<string, unknown> }) => {
    if (failAll) throw new Error('x');
    return handler(path, opts);
  },
}));
vi.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({ status: 'authenticated', user: { nombre: 'Tomás', actividad } }),
}));
vi.mock('@/features/outbox/use-outbox', () => ({ useOutbox: () => outboxItems }));
let actividad = 'productor';
let outboxItems: { campoId: string }[] = [];

const NOW = new Date('2026-12-13T12:00:00Z');
const item = (id: string, name: string, role: string, expiresAt: string | null) => ({
  id,
  name,
  localidad: 'Pergamino',
  area1: { id: 'a1', name: 'Buenos Aires' },
  role,
  expiresAt,
});

/** Responde cada endpoint; `over` pisa respuestas puntuales por sufijo de ruta. */
function router(items: unknown[], over: Record<string, unknown> = {}): Handler {
  return (path) => {
    if (path === '/me/campos') return { items };
    if (path === '/notifications') return { items: [], unreadCount: over.unread ?? 0 };
    for (const [suffix, value] of Object.entries(over)) {
      if (path.endsWith(suffix)) {
        if (value instanceof Error) throw value;
        return value;
      }
    }
    if (path.endsWith('/lluvias'))
      return {
        lluvias: [
          { fecha: '2026-12-12', mm: 12.5, pluviometroId: 'p1' },
          { fecha: '2026-12-01', mm: 27.5, pluviometroId: 'p1' },
        ],
      };
    if (path.endsWith('/clima/resumen')) return { diasDesdeLluviaFuerte: 3 };
    if (path.endsWith('/analisis-suelo')) return { analisis: [{ fecha: '2026-06-01' }] };
    if (path.endsWith('/access-requests')) return { items: [] };
    if (path.endsWith('/members')) return { members: [{}, {}] };
    if (path.endsWith('/invite-links')) return { links: [] };
    return {};
  };
}

async function setup() {
  render(
    <NextIntlClientProvider locale={LOCALE} messages={messages}>
      <HomeScreen now={NOW} />
    </NextIntlClientProvider>,
  );
  await act(async () => {});
}

beforeEach(() => {
  handler = () => ({});
  failAll = false;
  outboxItems = [];
  actividad = 'productor';
  localStorage.clear();
});
afterEach(cleanup);

describe('daysUntil', () => {
  it('redondea hacia arriba y no baja de 0', () => {
    expect(daysUntil('2026-12-20T11:00:00Z', NOW)).toBe(7);
    expect(daysUntil('2026-12-01T00:00:00Z', NOW)).toBe(0);
    expect(daysUntil(null, NOW)).toBeNull();
  });
});

describe('HomeScreen', () => {
  it('separa mis campos de los campos con acceso y muestra el badge de vencimiento', async () => {
    handler = router([
      item('1', 'La Esperanza', 'responsable', null),
      item('2', 'El Ombú', 'lector', '2026-12-18T12:00:00Z'),
    ]);
    await setup();
    const mis = screen.getByTestId('mis-campos');
    const acc = screen.getByTestId('campos-con-acceso');
    expect(mis.textContent).toContain('La Esperanza');
    expect(mis.textContent).not.toContain('El Ombú');
    expect(acc.textContent).toContain('El Ombú');
    expect(acc.textContent).toContain('Lector');
    expect(screen.getByTestId('expiry-badge').textContent).toBe('vence en 5 días');
    // El lector no ve el atajo de cargar lluvia; el responsable sí.
    expect(mis.textContent).toContain('Cargar lluvia');
    expect(acc.textContent).not.toContain('Cargar lluvia');
  });

  it('muestra en la tarjeta la última lluvia, el mes y el análisis de suelo', async () => {
    handler = router([item('1', 'La Esperanza', 'responsable', null)]);
    await setup();
    const datos = screen.getByTestId('campo-datos').textContent ?? '';
    expect(datos).toContain('12,5 mm');
    // Las lluvias están en un pluviómetro (no en la serie "sin pluviómetro"): igual se suman.
    expect(datos).toContain('Este mes40 mm');
    expect(datos).toContain('hace 3 días');
    expect(datos).toContain('del ');
    expect(screen.getByText('Hola, Tomás')).toBeTruthy();
  });

  it('con varios pluviómetros toma el que más acumuló y lo aclara', async () => {
    handler = router([item('1', 'La Esperanza', 'responsable', null)], {
      '/lluvias': {
        lluvias: [
          { fecha: '2026-12-13', mm: 12.5, pluviometroId: 'a' },
          { fecha: '2026-12-01', mm: 30, pluviometroId: 'a' },
          { fecha: '2026-12-05', mm: 10, pluviometroId: 'b' },
          { fecha: '2026-11-20', mm: 99, pluviometroId: 'b' },
        ],
      },
    });
    await setup();
    const datos = screen.getByTestId('campo-datos').textContent ?? '';
    expect(datos).toContain('pluviómetro con más lluvia)42,5 mm');
  });

  it('usuario nuevo: propone cargar el campo y muestra los primeros pasos', async () => {
    handler = router([]);
    await setup();
    expect(screen.getByTestId('proxima-accion').dataset.kind).toBe('crearCampo');
    // Sin campos no se repite la invitación a cargar uno: ni botón extra ni sección vacía.
    expect(screen.queryByTestId('crear-primer-campo')).toBeNull();
    expect(screen.queryByTestId('mis-campos')).toBeNull();
    expect(screen.getAllByText('Cargar mi campo')).toHaveLength(1);
    expect(screen.getByTestId('primeros-pasos').textContent).toContain('0 de 4 listos');
  });

  it('profesional sin campos: propone buscar un campo y no cargar el suyo', async () => {
    actividad = 'agronomo';
    handler = router([]);
    await setup();
    const a = screen.getByTestId('proxima-accion');
    expect(a.dataset.kind).toBe('buscarCampo');
    expect(a.textContent).not.toContain('Cargar mi campo');
    expect(screen.queryByTestId('primeros-pasos')).toBeNull();
  });

  it('prioriza responder solicitudes de acceso', async () => {
    handler = router([item('1', 'La Esperanza', 'responsable', null)], {
      '/access-requests': { items: [{}, {}] },
    });
    await setup();
    const a = screen.getByTestId('proxima-accion');
    expect(a.dataset.kind).toBe('solicitudes');
    expect(a.textContent).toContain('2 personas pidieron acceso a La Esperanza');
  });

  it('avisa de lluvias sin enviar y de avisos sin leer', async () => {
    outboxItems = [{ campoId: '1' }];
    handler = router([item('1', 'La Esperanza', 'responsable', null)], { unread: 3 });
    await setup();
    expect(screen.getByTestId('proxima-accion').dataset.kind).toBe('sincronizar');
    const avisos = screen.getByTestId('avisos').textContent ?? '';
    expect(avisos).toContain('3 avisos sin leer');
    expect(avisos).toContain('1 lluvia sin enviar');
  });

  it('sin datos de un endpoint no inventa nada: omite ese dato', async () => {
    handler = router([item('1', 'La Esperanza', 'responsable', null)], {
      '/clima/resumen': new Error('sin señal'),
      '/analisis-suelo': new Error('sin señal'),
    });
    await setup();
    const datos = screen.getByTestId('campo-datos').textContent ?? '';
    expect(datos).not.toContain('Última lluvia fuerte');
    expect(datos).not.toContain('Análisis de suelo');
    expect(screen.queryByTestId('primeros-pasos')).toBeNull();
  });

  it('sin conexión muestra la última copia guardada', async () => {
    handler = router([item('1', 'La Esperanza', 'responsable', null)]);
    await setup();
    cleanup();
    failAll = true;
    await setup();
    expect(screen.getByTestId('aviso-offline')).toBeTruthy();
    expect(screen.getByTestId('mis-campos').textContent).toContain('La Esperanza');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('muestra error si no hay red ni copia guardada', async () => {
    failAll = true;
    await setup();
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar');
  });
});
