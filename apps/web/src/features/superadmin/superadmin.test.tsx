// @vitest-environment jsdom
import { STATS_METRICAS, type StatsResponse } from '@campos/shared/superadmin';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { renderEs } from '../test-render';
import { reloadAs, superAdminApi } from './client';
import { SuperAdminDashboard } from './dashboard';
import { ImpersonationBanner } from './impersonation-banner';
import { SuperAdminShell } from './shell';

let user: Record<string, unknown> | null = null;
vi.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({ status: user ? 'authenticated' : 'anonymous', user }),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/admin' }));
vi.mock('./client', () => ({
  superAdminApi: {
    session: vi.fn(),
    unlock: vi.fn(),
    stats: vi.fn(),
    impersonation: vi.fn(),
    exitImpersonation: vi.fn(),
  },
  reloadAs: vi.fn(),
  exportUrl: (k: string) => `/api/superadmin/export/${k}.csv`,
}));
const api = vi.mocked(superAdminApi);

beforeEach(() => {
  vi.resetAllMocks();
  user = null;
});
afterEach(cleanup);

const stats = (): StatsResponse => {
  const punto = (bucket: string, n: number) => {
    const p = { bucket } as StatsResponse['serie'][number];
    for (const m of STATS_METRICAS) p[m] = n;
    return p;
  };
  const enRango = Object.fromEntries(STATS_METRICAS.map((m) => [m, 3])) as StatsResponse['enRango'];
  return {
    periodo: 'dia',
    desde: '2026-12-11T00:00:00Z',
    hasta: '2026-12-14T00:00:00Z',
    serie: [punto('2026-12-11', 0), punto('2026-12-12', 1), punto('2026-12-13', 2)],
    enRango,
    totales: {
      usuarios: 10,
      usuariosSuspendidos: 0,
      campos: 4,
      camposOcultos: 1,
      lluvias: 30,
      accesosVigentes: 5,
      solicitudesPendientes: 2,
      reportesAbiertos: 0,
    },
    embudo: { visitas: 100, registros: 10, conCampo: 4, conLluvia: 2 },
  };
};

describe('SuperAdminShell', () => {
  it('a un usuario normal o al admin de un campo (404) le dice que la página no existe', async () => {
    api.session.mockRejectedValue(new ApiError(404, 'not_found', 'No encontrado'));
    renderEs(
      <SuperAdminShell>
        <p>secreto</p>
      </SuperAdminShell>,
    );
    expect(await screen.findByTestId('superadmin-unavailable')).toBeTruthy();
    expect(screen.queryByText('secreto')).toBeNull();
  });

  it('pide la clave y, con la clave correcta, muestra el área', async () => {
    api.session.mockRejectedValue(new ApiError(403, 'superadmin_locked', 'Ingresá la clave'));
    api.unlock.mockResolvedValue({ email: 'tomas@example.com' });
    renderEs(
      <SuperAdminShell>
        <p>contenido admin</p>
      </SuperAdminShell>,
    );
    fireEvent.change(await screen.findByLabelText('Clave'), { target: { value: 'la-clave' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('contenido admin')).toBeTruthy();
    expect(api.unlock).toHaveBeenCalledWith('la-clave');
  });
});

describe('SuperAdminDashboard', () => {
  it('muestra totales, un gráfico por métrica y el embudo', async () => {
    api.stats.mockResolvedValue(stats());
    renderEs(<SuperAdminDashboard />);
    expect(await screen.findByTestId('superadmin-dashboard')).toBeTruthy();
    for (const m of STATS_METRICAS) expect(screen.getByTestId(`serie-${m}`)).toBeTruthy();
    expect(screen.getByText('Cuentas')).toBeTruthy();
    expect(screen.getByTestId('superadmin-funnel').textContent).toContain('10% del paso anterior');
    fireEvent.click(screen.getByText('Por mes (12 meses)'));
    await waitFor(() => expect(api.stats).toHaveBeenLastCalledWith('mes'));
  });
});

describe('ImpersonationBanner', () => {
  it('no aparece en una sesión normal', () => {
    user = { id: 'u1', nombre: 'Ana', email: 'a@b.c', isAdmin: false };
    renderEs(<ImpersonationBanner />);
    expect(screen.queryByTestId('impersonation-banner')).toBeNull();
  });

  it('en "ver como" avisa que es solo lectura y vuelve a la cuenta real', async () => {
    user = { id: 'u1', nombre: 'Ana', email: 'a@b.c', isAdmin: false, readOnly: true };
    api.impersonation.mockResolvedValue({ viendoComo: 'Ana', email: 'a@b.c', operador: 't@x' });
    api.exitImpersonation.mockResolvedValue(undefined);
    renderEs(<ImpersonationBanner />);
    const banner = await screen.findByTestId('impersonation-banner');
    expect(banner.textContent).toContain('Solo lectura');
    fireEvent.click(screen.getByRole('button', { name: 'Volver a mi cuenta' }));
    await waitFor(() => expect(reloadAs).toHaveBeenCalledWith('/admin/usuarios/u1'));
  });
});
