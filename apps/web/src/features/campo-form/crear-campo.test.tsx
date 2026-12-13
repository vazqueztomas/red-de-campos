// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { CrearCampo } from './crear-campo';
import { A1, A2, GEO_FIXTURES, renderEs } from './test-utils';

const push = vi.fn();
const apiMock = vi.fn();
let me: { emailVerifiedAt?: string | null } = { emailVerifiedAt: '2026-01-01T00:00:00Z' };

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/features/auth/auth-provider', () => ({ useAuth: () => ({ user: me }) }));
vi.mock('@/components/map', () => ({
  Mapa: ({ onClick }: { onClick?: (l: { lat: number; lng: number }) => void }) => (
    <button
      type="button"
      data-testid="mapa"
      onClick={() => onClick?.({ lat: -33.89, lng: -60.57 })}
    >
      mapa
    </button>
  ),
}));
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: (...a: unknown[]) => apiMock(...a) };
});

const DUP = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'La Esperanza',
  localidad: 'Pergamino',
  countryCode: 'AR',
  area1: { id: A1, name: 'Buenos Aires' },
  area2: null,
  ubicacionAprox: { lat: -33.9, lng: -60.5 },
  superficieRango: '100–500',
};

function routeApi(overrides: Record<string, (opts: unknown) => unknown> = {}) {
  apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
    const key = `${opts?.method ?? 'GET'} ${path}`;
    if (overrides[key]) return overrides[key](opts);
    if (key === 'GET /countries') return GEO_FIXTURES.countries;
    if (key === 'GET /admin-areas') {
      return (opts as { query: { level: number } }).query.level === 1
        ? GEO_FIXTURES.level1
        : GEO_FIXTURES.level2;
    }
    if (key === 'POST /campos/check-duplicates') return { duplicates: [] };
    if (key === 'POST /campos') return { id: 'nuevo-id' };
    throw new Error(`sin mock para ${key}`);
  });
}

const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function pasoMapaYDatos() {
  fireEvent.click(screen.getByTestId('mapa'));
  click('Continuar');
  await screen.findByText('Datos del campo');
  type('Nombre del campo', 'La Esperanza');
  await screen.findByRole('option', { name: 'Buenos Aires' });
  type(/^Provincia/, A1);
  await screen.findByRole('option', { name: 'Pergamino' });
  type('Partido o departamento', A2);
  type('Localidad más cercana', 'Pergamino');
  type(/^Superficie/, '350');
  click('Continuar');
}

beforeEach(() => {
  apiMock.mockReset();
  push.mockReset();
  me = { emailVerifiedAt: '2026-01-01T00:00:00Z' };
});
afterEach(cleanup);

describe('<CrearCampo>', () => {
  it('exige marcar el punto antes de avanzar', () => {
    routeApi();
    renderEs(<CrearCampo />);
    click('Continuar');
    expect(screen.getByRole('alert').textContent).toContain('Marcá el punto');
  });

  it('flujo completo en modo lotes y oculto: arma el body de POST /campos y redirige', async () => {
    routeApi();
    renderEs(<CrearCampo />);
    await pasoMapaYDatos();
    await screen.findByText('Cómo querés cargar los datos');
    fireEvent.click(screen.getByLabelText(/Modo lotes/));
    fireEvent.click(screen.getByLabelText(/Ocultar el campo en la búsqueda/));
    click('Crear campo');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/campos/nuevo-id'));
    const call = apiMock.mock.calls.find((c) => c[0] === '/campos')!;
    expect(call[1].body).toMatchObject({
      name: 'La Esperanza',
      countryCode: 'AR',
      area1Id: A1,
      area2Id: A2,
      localidad: 'Pergamino',
      superficieHa: 350,
      location: { lat: -33.89, lng: -60.57 },
      hidden: true,
      modoLotes: true,
    });
    const dupCall = apiMock.mock.calls.find((c) => c[0] === '/campos/check-duplicates')!;
    expect(dupCall[1].body).toEqual({
      name: 'La Esperanza',
      location: { lat: -33.89, lng: -60.57 },
    });
  });

  it('con duplicados: "Es este" lleva al campo y "Es mío" crea un reporte es_mio', async () => {
    routeApi({
      'POST /campos/check-duplicates': () => ({ duplicates: [DUP] }),
      [`POST /campos/${DUP.id}/reportes`]: () => ({ id: 'r1' }),
    });
    renderEs(<CrearCampo />);
    await pasoMapaYDatos();
    await screen.findByText('¿Es alguno de estos campos?');
    expect(screen.getByRole('link', { name: 'Es este, pedir acceso' }).getAttribute('href')).toBe(
      `/campos/${DUP.id}`,
    );
    click('Es mío, reportar');
    await screen.findByText(/Reporte enviado/);
    const call = apiMock.mock.calls.find((c) => c[0] === `/campos/${DUP.id}/reportes`)!;
    expect(call[1]).toMatchObject({ method: 'POST', body: { tipo: 'es_mio' } });
    // y puede seguir creando el suyo
    click('No es ninguno, crear el mío');
    await screen.findByText('Cómo querés cargar los datos');
  });

  it('403 email_not_verified muestra el aviso con link a verificar', async () => {
    routeApi({
      'POST /campos': () => {
        throw new ApiError(403, 'email_not_verified', 'x');
      },
    });
    renderEs(<CrearCampo />);
    await pasoMapaYDatos();
    await screen.findByText('Cómo querés cargar los datos');
    click('Crear campo');
    const box = await screen.findByTestId('email-no-verificado');
    expect(box.textContent).toContain('Verificá tu email');
    expect(screen.getByRole('link', { name: 'Ir a verificar mi email' }).getAttribute('href')).toBe(
      '/verificar-email',
    );
    expect(push).not.toHaveBeenCalled();
  });

  it('muestra el aviso de entrada si el usuario ya sabe que no verificó', () => {
    me = { emailVerifiedAt: null };
    routeApi();
    renderEs(<CrearCampo />);
    expect(screen.getByTestId('email-no-verificado')).toBeTruthy();
  });

  it('errores de dominio del API se muestran en español', async () => {
    routeApi({
      'POST /campos': () => {
        throw new ApiError(400, 'location_out_of_country', 'x');
      },
    });
    renderEs(<CrearCampo />);
    await pasoMapaYDatos();
    await screen.findByText('Cómo querés cargar los datos');
    click('Crear campo');
    await screen.findByText('El punto marcado está fuera del país elegido.');
  });
});
