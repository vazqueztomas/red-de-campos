// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPO_ID, campoFixture, LOTE_ID, renderEs } from '@/features/carga/test-utils';
import { ApiError } from '@/lib/api';
import { clearOfflineData } from '@/lib/offline';
import { listVisitasPendientes } from '@/lib/offline/visitas';
import { VisitaNueva } from './visita-form';

const apiMock = vi.fn();
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: (...a: unknown[]) => apiMock(...a) };
});
vi.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({ status: 'authenticated', user: { id: 'u' } }),
}));

let online = false;
beforeEach(async () => {
  online = false;
  apiMock.mockReset();
  apiMock.mockImplementation(async (p: string, o?: { method?: string }) => {
    if (p === `/campos/${CAMPO_ID}`) return campoFixture('lector');
    if (p.endsWith('/lotes')) return { lotes: [{ id: LOTE_ID, name: 'Lote Norte' }] };
    if (o?.method === 'PUT') {
      if (!online) throw new ApiError(0, 'network_error', 'sin red');
      return {};
    }
    return {};
  });
  await clearOfflineData();
});
afterEach(cleanup);

describe('registrar visita (muestreador)', () => {
  it('sin conexión queda guardada en el celular y se muestra como pendiente', async () => {
    renderEs(<VisitaNueva campoId={CAMPO_ID} />);
    fireEvent.change(await screen.findByLabelText('Nota'), { target: { value: 'Lote húmedo' } });
    fireEvent.change(await screen.findByLabelText('Lote'), { target: { value: LOTE_ID } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar visita' }));
    expect(await screen.findByTestId('visita-pendiente')).toBeTruthy();
    const [v] = await listVisitasPendientes(CAMPO_ID);
    expect(v).toMatchObject({ nota: 'Lote húmedo', loteId: LOTE_ID, ubicacion: null });
  });

  it('con conexión se envía y no queda nada pendiente', async () => {
    online = true;
    renderEs(<VisitaNueva campoId={CAMPO_ID} />);
    fireEvent.change(await screen.findByLabelText('Nota'), { target: { value: 'Todo bien' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar visita' }));
    expect(await screen.findByTestId('visita-enviada')).toBeTruthy();
    await waitFor(async () => expect(await listVisitasPendientes()).toHaveLength(0));
  });

  it('exige una nota o una foto', async () => {
    renderEs(<VisitaNueva campoId={CAMPO_ID} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar visita' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/nota o al menos una foto/);
  });
});
