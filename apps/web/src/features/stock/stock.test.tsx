// @vitest-environment jsdom
import type { StockResponse } from '@campos/shared/stock';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { StockTab } from './stock-tab';

const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const I1 = '11111111-1111-4111-8111-111111111111';
const I2 = '22222222-2222-4222-8222-222222222222';
const DATA: StockResponse = {
  insumos: [
    {
      id: I1,
      nombre: 'Gasoil',
      categoria: 'gasoil',
      unidad: 'l',
      minimo: 300,
      saldo: 250,
      bajo: true,
      ultimoMovimiento: '2026-12-10',
    },
    {
      id: I2,
      nombre: 'Glifosato',
      categoria: 'quimicos',
      unidad: 'l',
      minimo: null,
      saldo: 60,
      bajo: false,
      ultimoMovimiento: null,
    },
  ],
  movimientos: [
    {
      id: 'm1',
      insumoId: I1,
      insumoNombre: 'Gasoil',
      unidad: 'l',
      tipo: 'salida',
      cantidad: 750,
      fecha: '2026-12-10',
      loteId: null,
      loteNombre: null,
      nota: 'Siembra',
    },
  ],
};

beforeEach(() => {
  apiMock.mockReset();
  apiMock.mockResolvedValue(DATA);
});
afterEach(cleanup);

describe('StockTab', () => {
  it('muestra saldos, el aviso de stock bajo y los movimientos', async () => {
    renderIntl(<StockTab campoId="c1" lotes={[]} puedeEscribir />);
    await waitFor(() => expect(screen.getAllByTestId('insumo-item')).toHaveLength(2));
    expect(screen.getAllByTestId('insumo-saldo')[0]?.textContent).toBe('250 l');
    expect(screen.getAllByTestId('insumo-bajo')).toHaveLength(1);
    expect(screen.getAllByTestId('movimiento-item')).toHaveLength(1);
  });

  it('el lector no ve botones para cargar', async () => {
    renderIntl(<StockTab campoId="c1" lotes={[]} puedeEscribir={false} />);
    await waitFor(() => expect(screen.getAllByTestId('insumo-item')).toHaveLength(2));
    expect(screen.queryByTestId('insumo-nuevo')).toBeNull();
    expect(screen.queryByText('Entró')).toBeNull();
  });

  it('registra una entrada con PUT', async () => {
    renderIntl(<StockTab campoId="c1" lotes={[]} puedeEscribir />);
    await waitFor(() => expect(screen.getAllByTestId('insumo-item')).toHaveLength(2));
    fireEvent.click(screen.getAllByText('Entró')[0]!);
    fireEvent.change(screen.getByLabelText(/Cantidad/), { target: { value: '100,5' } });
    fireEvent.submit(screen.getByTestId('movimiento-form'));
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith(
        expect.stringMatching(/^\/campos\/c1\/stock\/movimientos\/.+/),
        expect.objectContaining({
          method: 'PUT',
          body: expect.objectContaining({ insumoId: I1, tipo: 'entrada', cantidad: 100.5 }),
        }),
      ),
    );
  });
});
