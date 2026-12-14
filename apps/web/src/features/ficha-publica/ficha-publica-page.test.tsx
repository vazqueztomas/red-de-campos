// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { ApiError } from '@/lib/api';
import { FichaPublicaPage } from './ficha-publica-page';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...p}>
      {children}
    </a>
  ),
}));
vi.mock('./ubicacion-mapa', () => ({
  UbicacionMapa: ({ lat, lng }: { lat: number; lng: number }) => (
    <div data-testid="mapa-aprox">{`${lat},${lng}`}</div>
  ),
}));
vi.mock('@/features/suelo-referencia/suelo-referencia', () => ({
  SueloReferenciaBloque: () => <div data-testid="suelo-referencia" />,
}));
vi.mock('@/features/clima/condiciones-previas', () => ({
  CondicionesPrevias: () => <div data-testid="condiciones-previas" />,
}));
vi.mock('@/features/clima/clima-tab', () => ({
  ClimaTab: () => <div data-testid="tab-clima" />,
}));
const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const PUB = {
  id: 'c1',
  name: 'La Unión',
  localidad: 'Pergamino',
  countryCode: 'AR',
  area1: { id: 'a1', name: 'Buenos Aires' },
  area2: { id: 'a2', name: 'Pergamino' },
  ubicacionAprox: { lat: -33.9, lng: -60.5 },
  superficieRango: '500–1000',
};

beforeEach(() => {
  apiMock.mockReset();
  replace.mockReset();
  window.localStorage.clear();
});
afterEach(cleanup);

describe('ficha pública', () => {
  it('sin acceso: muestra rango de superficie, mapa aproximado y no datos privados', async () => {
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'none' });
    renderIntl(<FichaPublicaPage id="c1" />);
    expect(await screen.findByRole('heading', { name: 'La Unión' })).toBeTruthy();
    expect(screen.getByText('500–1000 ha')).toBeTruthy();
    expect(screen.getByTestId('mapa-aprox').textContent).toBe('-33.9,-60.5');
    expect(screen.queryByTestId('responsable')).toBeNull();
    expect(screen.getByRole('button', { name: 'Solicitar acceso' })).toBeTruthy();
  });

  it('muestra lluvias y cultivos solo si el responsable los comparte', async () => {
    const mes = (periodo: string, mmTotal: number) => ({ periodo, mmTotal, diasConLluvia: 1 });
    const serie = (campana: string, mm: number) => ({
      campana,
      total: { mmTotal: mm, diasConLluvia: 3 },
      meses: [mes('2026-07', mm)],
    });
    apiMock.mockImplementation(async (path: string) =>
      path.endsWith('/publico')
        ? {
            nivel: 'basicos',
            lluvias: {
              actual: serie('2026/27', 55.5),
              anterior: serie('2025/26', 700),
              ultimas: [{ fecha: '2026-12-05', mm: 35.5 }],
            },
            cultivos: ['maíz', 'soja'],
          }
        : { ...PUB, access: 'none', datosPublicos: 'basicos' },
    );
    renderIntl(<FichaPublicaPage id="c1" />);
    const bloque = await screen.findByTestId('datos-publicos');
    expect(await within(bloque).findByText('55,5 mm en 3 días con lluvia')).toBeTruthy();
    expect(within(bloque).getByText('soja')).toBeTruthy();
    expect(within(bloque).getByText('35,5 mm')).toBeTruthy();
    // La fecha es un día de calendario: no se corre por la zona horaria.
    expect(within(bloque).getByText(/5 dic 2026/)).toBeTruthy();
    expect(within(bloque).queryByText(/sin pluviómetro/)).toBeNull();
    cleanup();
    apiMock.mockReset();
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'none', datosPublicos: 'nada' });
    renderIntl(<FichaPublicaPage id="c1" />);
    await screen.findByRole('heading', { name: 'La Unión' });
    expect(screen.queryByTestId('datos-publicos')).toBeNull();
    expect(apiMock).toHaveBeenCalledTimes(1);
  });

  it('"Ver contacto" solo si el responsable lo comparte con cualquier cuenta', async () => {
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'none', contactoDisponible: true });
    renderIntl(<FichaPublicaPage id="c1" />);
    expect(await screen.findByRole('button', { name: 'Ver contacto' })).toBeTruthy();
    cleanup();
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'none' });
    renderIntl(<FichaPublicaPage id="c1" />);
    await screen.findByRole('heading', { name: 'La Unión' });
    expect(screen.queryByRole('button', { name: 'Ver contacto' })).toBeNull();
  });

  it('muestra el nombre del responsable solo si la API lo manda', async () => {
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'none', responsableNombre: 'Juan Pérez' });
    renderIntl(<FichaPublicaPage id="c1" />);
    expect((await screen.findByTestId('responsable')).textContent).toContain('Juan Pérez');
  });

  it('solicitar acceso: modal con mensaje → POST → estado pendiente → cancelar → DELETE', async () => {
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'none' });
    renderIntl(<FichaPublicaPage id="c1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Solicitar acceso' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Mensaje (opcional)'), {
      target: { value: 'Soy asesor de la zona' },
    });
    apiMock.mockResolvedValueOnce({ id: 'r1', campoId: 'c1', status: 'pending' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enviar solicitud' }));

    expect(await screen.findByTestId('solicitud-pendiente')).toBeTruthy();
    expect(apiMock).toHaveBeenLastCalledWith('/campos/c1/access-requests', {
      method: 'POST',
      body: { message: 'Soy asesor de la zona' },
    });
    expect(screen.queryByRole('button', { name: 'Solicitar acceso' })).toBeNull();

    apiMock.mockResolvedValueOnce({ id: 'r1', status: 'cancelled' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar solicitud' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Solicitar acceso' })).toBeTruthy(),
    );
    expect(apiMock).toHaveBeenLastCalledWith('/access-requests/r1', { method: 'DELETE' });
  });

  it('solicitud pendiente al recargar: usa el id guardado para cancelar', async () => {
    window.localStorage.setItem('campos:pendingRequest:c1', 'r9');
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'pending' });
    renderIntl(<FichaPublicaPage id="c1" />);
    await screen.findByTestId('solicitud-pendiente');
    apiMock.mockResolvedValueOnce({ id: 'r9', status: 'cancelled' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar solicitud' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/access-requests/r9', { method: 'DELETE' }),
    );
  });

  it('si la API informa pendingRequestId, lo usa', async () => {
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'pending', pendingRequestId: 'r7' });
    renderIntl(<FichaPublicaPage id="c1" />);
    await screen.findByTestId('solicitud-pendiente');
    apiMock.mockResolvedValueOnce({ id: 'r7', status: 'cancelled' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar solicitud' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith('/access-requests/r7', { method: 'DELETE' }),
    );
  });

  it('error de la API al solicitar (409 ya pendiente) se muestra en el modal', async () => {
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'none' });
    renderIntl(<FichaPublicaPage id="c1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Solicitar acceso' }));
    apiMock.mockRejectedValueOnce(new ApiError(409, 'request_pending', 'x'));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect((await screen.findByRole('alert')).textContent).toContain('solicitud pendiente');
  });

  it('reportar: ofrece los 4 tipos y hace POST /campos/:id/reportes', async () => {
    apiMock.mockResolvedValueOnce({ ...PUB, access: 'none' });
    renderIntl(<FichaPublicaPage id="c1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reportar' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('radio')).toHaveLength(4);
    fireEvent.click(within(dialog).getByLabelText('Este campo es mío'));
    fireEvent.change(within(dialog).getByLabelText('Detalle (opcional)'), {
      target: { value: 'Soy el dueño' },
    });
    apiMock.mockResolvedValueOnce({ id: 'rep1' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enviar reporte' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(apiMock).toHaveBeenLastCalledWith('/campos/c1/reportes', {
      method: 'POST',
      body: { tipo: 'es_mio', detalle: 'Soy el dueño' },
    });
    expect(screen.getByRole('status').textContent).toContain('Gracias');
  });

  it('con acceso vigente sin vencimiento cercano: redirige a la ficha completa', async () => {
    apiMock
      .mockResolvedValueOnce({ ...PUB, access: 'lector', location: { lat: 1, lng: 2 } })
      .mockResolvedValueOnce({ items: [{ id: 'c1', role: 'lector', expiresAt: null }] });
    renderIntl(<FichaPublicaPage id="c1" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/campos/c1/completa'));
    expect(screen.queryByTestId('ficha-publica')).toBeNull();
  });

  it('acceso que vence en ≤7 días: ofrece pedir extensión (POST access-requests)', async () => {
    const expiresAt = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
    apiMock
      .mockResolvedValueOnce({ ...PUB, access: 'lector' })
      .mockResolvedValueOnce({ items: [{ id: 'c1', role: 'lector', expiresAt }] });
    renderIntl(<FichaPublicaPage id="c1" />);
    expect(await screen.findByText(/Tu acceso vence el/)).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Solicitar acceso' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pedir extensión' }));
    apiMock.mockResolvedValueOnce({ id: 'r2', campoId: 'c1', status: 'pending' });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByTestId('solicitud-pendiente')).toBeTruthy();
    expect(apiMock).toHaveBeenLastCalledWith('/campos/c1/access-requests', {
      method: 'POST',
      body: {},
    });
  });

  it('404: campo no encontrado', async () => {
    apiMock.mockRejectedValueOnce(new ApiError(404, 'not_found', 'x'));
    renderIntl(<FichaPublicaPage id="c1" />);
    expect((await screen.findByRole('alert')).textContent).toContain('No encontramos');
  });
});
