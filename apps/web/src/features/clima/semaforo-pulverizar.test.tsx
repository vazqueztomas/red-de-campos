// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { ApiError } from '@/lib/api';
import { SemaforoPulverizar } from './semaforo-pulverizar';

const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const motivos = [
  { factor: 'viento', nivel: 'amarillo', valor: 17, motivo: 'viento_alto' },
  { factor: 'lluvia', nivel: 'verde', valor: 0, motivo: 'ok' },
  { factor: 'humedad', nivel: 'verde', valor: 70, motivo: 'ok' },
  { factor: 'temperatura', nivel: 'verde', valor: 22, motivo: 'ok' },
];

beforeEach(() => apiMock.mockReset());
afterEach(cleanup);

describe('semáforo para pulverizar', () => {
  it('muestra el color, el motivo de cada factor, la ventana, la fuente y que es orientativo', async () => {
    apiMock.mockResolvedValue({
      ahora: { t: '2026-12-13T18:00:00.000Z', nivel: 'amarillo', motivos },
      horas: [
        { t: '2026-12-13T18:00:00.000Z', nivel: 'amarillo', motivos },
        { t: '2026-12-13T19:00:00.000Z', nivel: 'verde', motivos: [] },
      ],
      proximaVentana: { desde: '2026-12-13T21:00:00.000Z', hasta: '2026-12-14T00:00:00.000Z' },
      fuente: { nombre: 'MET Noruega', url: 'https://api.met.no/', licencia: 'CC BY 4.0' },
    });
    renderIntl(<SemaforoPulverizar campoId="c1" />);
    expect((await screen.findByTestId('pulverizar-nivel')).textContent).toBe('Con cuidado');
    expect(apiMock.mock.calls[0][0]).toBe('/campos/c1/pulverizar');
    expect(screen.getByTestId('motivo-viento').textContent).toContain('17 km/h');
    expect(screen.getByTestId('motivo-viento').textContent).toContain('Viento fuerte');
    expect(screen.getByTestId('motivo-humedad').textContent).toContain('Dentro de lo recomendable');
    expect(screen.getByTestId('pulverizar-ventana').textContent).toContain('18 a 21 h');
    expect(screen.getByTestId('pulverizar-aviso').textContent).toContain('orientativa');
    expect(screen.getByTestId('pulverizar-horas').children).toHaveLength(2);
    expect(screen.getByText(/MET Noruega/)).toBeTruthy();
  });

  it('sin pronóstico lo dice', async () => {
    apiMock.mockResolvedValue({ ahora: null, horas: [], proximaVentana: null, fuente: null });
    renderIntl(<SemaforoPulverizar campoId="c1" />);
    expect(await screen.findByText(/No hay pronóstico/)).toBeTruthy();
  });

  it('sin conexión avisa', async () => {
    apiMock.mockRejectedValueOnce(new ApiError(0, 'network_error', 'sin red'));
    renderIntl(<SemaforoPulverizar campoId="c1" />);
    expect(await screen.findByText(/Sin conexión/)).toBeTruthy();
  });
});
