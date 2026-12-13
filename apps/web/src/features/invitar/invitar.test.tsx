// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { renderEs } from '../test-render';
import { invitarApi } from './client';
import { InvitacionScreen } from './invitacion-screen';
import { InvitarPanel } from './invitar-panel';

let authStatus: 'loading' | 'authenticated' | 'anonymous' = 'anonymous';
let search = '';
const replace = vi.fn();
vi.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({
    status: authStatus,
    user: authStatus === 'authenticated' ? { id: 'u1', nombre: 'Rosa', isAdmin: false } : null,
  }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn().mockResolvedValue({ name: 'El Ombú' }),
}));
vi.mock('./client', () => ({
  invitarApi: {
    list: vi.fn(),
    create: vi.fn(),
    renew: vi.fn(),
    revoke: vi.fn(),
    preview: vi.fn(),
    accept: vi.fn(),
  },
}));
const api = vi.mocked(invitarApi);

const preview = {
  status: 'valid' as const,
  campo: {
    name: 'El Ombú',
    localidad: 'Pergamino',
    area1Name: 'Buenos Aires',
    area2Name: 'Pergamino',
  },
  invitadoPorNombre: 'Rosa Responsable',
  role: 'editor' as const,
  accessDays: null,
  alreadyMember: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  authStatus = 'anonymous';
  search = '';
  api.list.mockResolvedValue({ links: [] });
});
afterEach(cleanup);

describe('InvitarPanel (quien invita)', () => {
  it('elige qué puede hacer, crea el link y ofrece WhatsApp, copiar y QR', async () => {
    authStatus = 'authenticated';
    api.create.mockResolvedValue({
      id: 'l1',
      url: 'https://tranquera.test/i/abcabcabcabcabcabcabcabc',
      expiresAt: '2026-12-20T12:00:00.000Z',
    });
    renderEs(<InvitarPanel campoId="c1" />);
    fireEvent.click(screen.getByRole('button', { name: /Invitar/ }));
    expect(screen.getByText('Solo ver')).toBeTruthy();
    expect(screen.getByText('Responsable')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Ver y cargar datos/ }));
    fireEvent.change(screen.getByLabelText(/¿Para quién es\?/), {
      target: { value: 'Juan, el muestreador' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear link de invitación' }));
    await screen.findByText('¡Listo! Ahora mandale el link');
    expect(api.create).toHaveBeenCalledWith('c1', {
      role: 'editor',
      accessDays: null,
      maxUses: 1,
      validDays: 7,
      label: 'Juan, el muestreador',
    });
    const wa = screen.getByRole('link', { name: /Enviar por WhatsApp/ }).getAttribute('href')!;
    expect(wa.startsWith('https://wa.me/?text=')).toBe(true);
    const text = decodeURIComponent(wa.split('text=')[1]!);
    expect(text).toContain('¡Hola Juan!');
    expect(text).toContain('*El Ombú*');
    expect(text).toContain('https://tranquera.test/i/abcabcabcabcabcabcabcabc');
    expect(text).toContain('— Rosa');
    expect(screen.getByRole('button', { name: /Copiar link/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Mostrar código QR/ })).toBeTruthy();
  });

  it('un link de responsable no puede ser para varias personas', async () => {
    renderEs(<InvitarPanel campoId="c1" startOpen />);
    fireEvent.click(screen.getByRole('radio', { name: /Responsable/ }));
    expect(
      (screen.getByRole('radio', { name: /Para varias personas/ }) as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it('lista invitaciones con quién entró, y deja volver a enviar o anular', async () => {
    api.list.mockResolvedValue({
      links: [
        {
          id: 'l1',
          role: 'lector',
          accessDays: null,
          label: 'Pedro',
          expiresAt: '2026-12-20T12:00:00.000Z',
          maxUses: 1,
          usesCount: 0,
          revokedAt: null,
          createdAt: '2026-12-13T12:00:00.000Z',
          state: 'active',
          uses: [],
        },
        {
          id: 'l2',
          role: 'editor',
          accessDays: 30,
          label: 'Juan',
          expiresAt: '2026-12-20T12:00:00.000Z',
          maxUses: 1,
          usesCount: 1,
          revokedAt: null,
          createdAt: '2026-12-12T12:00:00.000Z',
          state: 'used',
          uses: [
            {
              userId: 'u9',
              nombre: 'Juan Pérez',
              role: 'editor',
              createdAt: '2026-12-13T09:00:00.000Z',
            },
          ],
        },
      ],
    });
    api.renew.mockResolvedValue({
      id: 'l1',
      url: 'https://t/i/nuevo',
      expiresAt: '2026-12-21T12:00:00.000Z',
    });
    api.revoke.mockResolvedValue(undefined);
    renderEs(<InvitarPanel campoId="c1" />);
    expect(await screen.findByText('Pedro')).toBeTruthy();
    expect(screen.getByText('Esperando que entre')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ver invitaciones viejas/ }));
    expect(screen.getByText(/Juan Pérez entró/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Volver a enviar' }));
    await screen.findByText('¡Listo! Ahora mandale el link');
    expect(api.renew).toHaveBeenCalledWith('c1', 'l1');

    fireEvent.click(screen.getByRole('button', { name: 'Anular' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, anular' }));
    await waitFor(() => expect(api.revoke).toHaveBeenCalledWith('c1', 'l1'));
  });
});

describe('InvitacionScreen (quien recibe el link)', () => {
  it('sin sesión: dice quién invita, a qué campo y qué va a poder hacer', async () => {
    api.preview.mockResolvedValue(preview);
    renderEs(<InvitacionScreen token="tok123tok123tok123tok12" />);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
      'Rosa Responsable te invita al campo El Ombú',
    );
    expect(screen.getByText('Queda en Pergamino, Buenos Aires.')).toBeTruthy();
    expect(screen.getByText('Ver y cargar datos')).toBeTruthy();
    const reg = screen
      .getByRole('link', { name: 'Crear mi cuenta y entrar' })
      .getAttribute('href')!;
    expect(decodeURIComponent(reg)).toBe('/registro?next=/i/tok123tok123tok123tok12?entrar=1');
    expect(screen.getByRole('link', { name: 'Ya tengo cuenta' })).toBeTruthy();
  });

  it('al volver de crear la cuenta entra solo y va al campo con la bienvenida', async () => {
    authStatus = 'authenticated';
    search = 'entrar=1';
    api.preview.mockResolvedValue(preview);
    api.accept.mockResolvedValue({
      campoId: 'c1',
      campoName: 'El Ombú',
      role: 'editor',
      joined: true,
    });
    renderEs(<InvitacionScreen token="tok123tok123tok123tok12" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/campos/c1/completa?bienvenida=1'));
    expect(api.accept).toHaveBeenCalledTimes(1);
  });

  it('con sesión: un toque para entrar', async () => {
    authStatus = 'authenticated';
    api.preview.mockResolvedValue(preview);
    api.accept.mockResolvedValue({
      campoId: 'c1',
      campoName: 'El Ombú',
      role: 'editor',
      joined: true,
    });
    renderEs(<InvitacionScreen token="tok123tok123tok123tok12" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar al campo' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/campos/c1/completa?bienvenida=1'));
  });

  it('link vencido: mensaje claro con el nombre de quien invitó', async () => {
    api.preview.mockResolvedValue({ ...preview, status: 'expired' });
    renderEs(<InvitacionScreen token="tok123tok123tok123tok12" />);
    expect((await screen.findByRole('heading')).textContent).toBe('Este link venció');
    expect(screen.getByRole('alert').textContent).toContain('Pedile a Rosa Responsable');
  });

  it('si al entrar el link ya se usó, lo dice', async () => {
    authStatus = 'authenticated';
    api.preview.mockResolvedValue(preview);
    api.accept.mockRejectedValue(new ApiError(410, 'invite_link_used', 'usado'));
    renderEs(<InvitacionScreen token="tok123tok123tok123tok12" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar al campo' }));
    expect(await screen.findByText('Este link ya se usó')).toBeTruthy();
  });
});
