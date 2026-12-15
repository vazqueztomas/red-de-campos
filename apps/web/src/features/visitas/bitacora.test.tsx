// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPO_ID, campoFixture, LOTE_ID, renderEs } from '@/features/carga/test-utils';
import { Bitacora } from './bitacora';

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
vi.mock('./visitas-mapa-lazy', () => ({ VisitasMapaLazy: () => <div data-testid="mapa-stub" /> }));

const visita = (id: string, autor: string, over: Record<string, unknown> = {}) => ({
  id,
  campoId: CAMPO_ID,
  campoNombre: 'La Esperanza',
  loteId: LOTE_ID,
  loteNombre: 'Lote Norte',
  authorId: `a-${autor}`,
  authorNombre: autor,
  visitadaAt: '2026-12-01T13:30:00.000Z',
  nota: `Nota de ${autor}`,
  ubicacion: { lat: -33.9, lng: -60.5 },
  precisionM: 10,
  fotos: [],
  editable: false,
  createdAt: '2026-12-01T13:31:00.000Z',
  ...over,
});

function route(rol: string, visitas: unknown[]) {
  apiMock.mockImplementation(async (p: string, o?: { method?: string }) => {
    if (p === `/campos/${CAMPO_ID}`) return campoFixture(rol);
    if (p.endsWith('/lotes')) return { lotes: [{ id: LOTE_ID, name: 'Lote Norte' }] };
    if (o?.method === 'DELETE') return undefined;
    if (p.includes('/visitas?')) return { visitas, nextCursor: null };
    return {};
  });
}

beforeEach(() => {
  apiMock.mockReset();
});
afterEach(cleanup);

describe('bitácora del campo', () => {
  it('el responsable ve todas las visitas, el filtro de autor y el mapa', async () => {
    route('responsable', [visita('1', 'María'), visita('2', 'Pablo')]);
    renderEs(<Bitacora campoId={CAMPO_ID} />);
    expect(await screen.findByText('Nota de María')).toBeTruthy();
    expect(screen.getByText('Nota de Pablo')).toBeTruthy();
    expect(screen.getByLabelText('Quién visitó')).toBeTruthy();
    expect(screen.getByTestId('mapa-stub')).toBeTruthy();
  });

  it('el muestreador ve el aviso de "solo las tuyas", sin filtro de autor ni mapa', async () => {
    route('lector', [visita('1', 'María')]);
    renderEs(<Bitacora campoId={CAMPO_ID} />);
    expect(await screen.findByText('Nota de María')).toBeTruthy();
    expect(screen.getByText(/solo las visitas que registraste vos/)).toBeTruthy();
    expect(screen.queryByLabelText('Quién visitó')).toBeNull();
    expect(screen.queryByTestId('mapa-stub')).toBeNull();
  });

  it('borra una visita editable tras confirmar', async () => {
    route('lector', [visita('1', 'María', { editable: true })]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderEs(<Bitacora campoId={CAMPO_ID} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Borrar visita' }));
    await waitFor(() => expect(screen.queryByText('Nota de María')).toBeNull());
    expect(apiMock).toHaveBeenCalledWith(
      `/campos/${CAMPO_ID}/visitas/1`,
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
