// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditarCampo } from './editar-campo';
import { A1, A2, GEO_FIXTURES, renderEs } from './test-utils';

const push = vi.fn();
const apiMock = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/map', () => ({
  Mapa: () => <div data-testid="mapa" />,
}));
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: (...a: unknown[]) => apiMock(...a) };
});

const CAMPO = {
  id: 'c1',
  name: 'La Esperanza',
  localidad: 'Pergamino',
  countryCode: 'AR',
  area1: { id: A1, name: 'Buenos Aires' },
  area2: { id: A2, name: 'Pergamino' },
  location: { lat: -33.89, lng: -60.57 },
  ubicacionAprox: { lat: -33.9, lng: -60.5 },
  superficieHa: 350,
  superficieRango: '100–500',
  fotoKey: null,
  comoLlegar: null,
  contactoNombre: null,
  contactoTelefono: null,
  showResponsableName: false,
  hidden: false,
  modoLotes: false,
  createdBy: 'u1',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function routeApi(access: string) {
  apiMock.mockImplementation(
    async (path: string, opts?: { method?: string; query?: { level: number } }) => {
      if (path === '/countries') return GEO_FIXTURES.countries;
      if (path === '/admin-areas')
        return opts?.query?.level === 1 ? GEO_FIXTURES.level1 : GEO_FIXTURES.level2;
      if (path === '/campos/c1' && !opts?.method) return { ...CAMPO, access };
      if (path === '/campos/c1' && opts?.method === 'PATCH') return CAMPO;
      throw new Error(`sin mock para ${path}`);
    },
  );
}

beforeEach(() => {
  apiMock.mockReset();
  push.mockReset();
});
afterEach(cleanup);

describe('<EditarCampo>', () => {
  it('el responsable edita y se manda solo lo cambiado (sin ubicación)', async () => {
    routeApi('responsable');
    renderEs(<EditarCampo id="c1" />);
    const nombre = (await screen.findByLabelText('Nombre del campo')) as HTMLInputElement;
    expect(nombre.value).toBe('La Esperanza');
    expect((screen.getByLabelText(/^País/) as HTMLSelectElement).disabled).toBe(true);
    fireEvent.change(nombre, { target: { value: 'La Esperanza II' } });
    fireEvent.click(screen.getByLabelText(/Ocultar el campo en la búsqueda/));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/campos/c1/completa'));
    const call = apiMock.mock.calls.find((c) => c[1]?.method === 'PATCH')!;
    expect(call[1].body).toEqual({ name: 'La Esperanza II', hidden: true });
  });

  it.each(['editor', 'lector', 'none'])('con rol %s no deja editar', async (access) => {
    routeApi(access);
    renderEs(<EditarCampo id="c1" />);
    await screen.findByTestId('editar-prohibido');
    expect(screen.queryByTestId('editar-campo')).toBeNull();
  });

  it('valida antes de enviar', async () => {
    routeApi('responsable');
    renderEs(<EditarCampo id="c1" />);
    const nombre = await screen.findByLabelText('Nombre del campo');
    fireEvent.change(nombre, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await screen.findByText('Ingresá un nombre de al menos 2 letras.');
    expect(apiMock.mock.calls.some((c) => c[1]?.method === 'PATCH')).toBe(false);
  });
});
