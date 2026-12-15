// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderEs } from '@/features/test-render';
import { Directorio } from './directorio';
import { PerfilForm } from './perfil-form';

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

const ANA = '11111111-1111-4111-8111-111111111111';
const CAMPO = '22222222-2222-4222-8222-222222222222';
const profesional = {
  id: ANA,
  nombre: 'Ana Muestreo',
  empresa: null,
  tipo: 'muestreador',
  especialidades: ['Suelos'],
  bio: 'Muestreo de suelo',
  zonas: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Buenos Aires', level: 1 }],
  camposVisitados: 3,
  partidosVisitados: ['Pergamino'],
};

beforeEach(() => apiMock.mockReset());
afterEach(cleanup);

describe('directorio de profesionales', () => {
  it('lista perfiles con zona, campos visitados y partidos', async () => {
    apiMock.mockImplementation(async (p: string) => {
      if (p === '/profesionales') return { profesionales: [profesional], nextCursor: null };
      return { items: [] };
    });
    renderEs(<Directorio />);
    expect(await screen.findByText('Ana Muestreo')).toBeTruthy();
    expect(screen.getByText('Zona: Buenos Aires')).toBeTruthy();
    expect(screen.getByText('3 campos visitados')).toBeTruthy();
    expect(screen.getByText('Partidos: Pergamino')).toBeTruthy();
  });

  it('invita a un campo propio', async () => {
    apiMock.mockImplementation(async (p: string, o?: { method?: string }) => {
      if (p === '/profesionales') return { profesionales: [profesional], nextCursor: null };
      if (p === '/me/campos')
        return { items: [{ id: CAMPO, name: 'La Esperanza', role: 'responsable' }] };
      if (o?.method === 'POST') return { status: 'member_added' };
      return { items: [] };
    });
    renderEs(<Directorio />);
    fireEvent.click(await screen.findByText('Invitar a mi campo'));
    const select = (await screen.findAllByRole('combobox')).find((s) =>
      s.textContent?.includes('La Esperanza'),
    ) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: CAMPO } });
    fireEvent.click(screen.getByText('Dar acceso'));
    expect(await screen.findByTestId('invitar-ok')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith(
      `/profesionales/${ANA}/invitar`,
      expect.objectContaining({
        method: 'POST',
        body: { campoId: CAMPO, role: 'lector', accessDays: 30 },
      }),
    );
  });
});

describe('perfil propio', () => {
  it('nace oculto y se guarda con la zona elegida', async () => {
    const base = {
      visible: false,
      moderado: false,
      tipo: 'muestreador',
      especialidades: [],
      bio: '',
      countryCode: null,
      area1Id: null,
      area2Ids: [],
      camposVisitados: 0,
    };
    apiMock.mockImplementation(async (p: string, o?: { method?: string; body?: object }) => {
      if (p === '/me/perfil-profesional' && o?.method === 'PUT') return { ...base, ...o.body };
      if (p === '/me/perfil-profesional') return base;
      return { items: [] };
    });
    renderEs(<PerfilForm />);
    const check = (await screen.findByTestId('perfil-visible')) as HTMLInputElement;
    expect(check.checked).toBe(false);
    fireEvent.click(check);
    fireEvent.change(screen.getByTestId('perfil-especialidades'), {
      target: { value: 'suelos, plagas' },
    });
    fireEvent.click(screen.getByText('Guardar perfil'));
    await waitFor(() => expect(screen.getByText('Perfil guardado.')).toBeTruthy());
    const put = apiMock.mock.calls.find((c) => c[1]?.method === 'PUT');
    expect(put?.[1].body).toMatchObject({ visible: true, especialidades: ['suelos', 'plagas'] });
  });
});
