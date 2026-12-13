// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { renderEs } from '../test-render';
import { AccesosScreen } from './accesos-screen';
import { accesosApi } from './client';

vi.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({ user: { id: 'u-self', isAdmin: false } }),
}));
vi.mock('@/features/invitar/invitar-panel', () => ({
  InvitarPanel: () => <div data-testid="invitar-panel" />,
}));
vi.mock('@/lib/app-config', () => ({ useEmailEnabled: () => true }));
vi.mock('./client', () => ({
  accesosApi: {
    requests: vi.fn(),
    decide: vi.fn(),
    members: vi.fn(),
    updateMember: vi.fn(),
    revokeMember: vi.fn(),
    invitations: vi.fn(),
    invite: vi.fn(),
    acceptInvitation: vi.fn(),
  },
}));

const api = vi.mocked(accesosApi);

const request = {
  id: 'r1',
  campoId: 'c1',
  userId: 'u2',
  message: 'Soy el agrónomo',
  status: 'pending',
  decidedAt: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  solicitante: { id: 'u2', nombre: 'Ana Pérez', actividad: 'asesor', empresa: null },
};
const member = (over: Record<string, unknown> = {}) => ({
  userId: 'u-self',
  nombre: 'Yo Mismo',
  email: 'yo@x.com',
  actividad: null,
  role: 'responsable' as const,
  expiresAt: null,
  grantedBy: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  expired: false,
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  api.requests.mockResolvedValue({ items: [request] });
  api.members.mockResolvedValue({
    members: [member(), member({ userId: 'u3', nombre: 'Beto Lector', role: 'lector' })],
  });
  api.invitations.mockResolvedValue({
    invitations: [
      {
        id: 'i1',
        email: 'pendiente@x.com',
        role: 'editor',
        expiresAtAccess: null,
        tokenExpiresAt: '2026-12-20T10:00:00.000Z',
        createdAt: '2026-12-10T10:00:00.000Z',
      },
    ],
  });
});
afterEach(cleanup);

describe('AccesosScreen', () => {
  it('muestra solicitudes, miembros e invitaciones pendientes', async () => {
    renderEs(<AccesosScreen campoId="c1" />);
    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    expect(screen.getByText('Mensaje: Soy el agrónomo')).toBeTruthy();
    expect(screen.getByText('Beto Lector')).toBeTruthy();
    expect(screen.getByText('pendiente@x.com')).toBeTruthy();
    expect(api.requests).toHaveBeenCalledWith('c1');
  });

  it('un no responsable ve el aviso de permiso', async () => {
    api.requests.mockRejectedValue(new ApiError(403, 'forbidden', 'x'));
    renderEs(<AccesosScreen campoId="c1" />);
    expect(await screen.findByText(/Solo los responsables/)).toBeTruthy();
  });

  it('aprueba con rol y vencimiento elegidos', async () => {
    api.decide.mockResolvedValue({});
    renderEs(<AccesosScreen campoId="c1" />);
    const row = within(await screen.findByTestId('request-r1'));
    fireEvent.change(row.getByLabelText('Rol'), { target: { value: 'editor' } });
    fireEvent.change(row.getByLabelText('Vencimiento'), { target: { value: '90' } });
    fireEvent.click(row.getByRole('button', { name: 'Aprobar' }));
    await waitFor(() =>
      expect(api.decide).toHaveBeenCalledWith('r1', {
        decision: 'approve',
        role: 'editor',
        expiresInDays: 90,
      }),
    );
    expect(await screen.findByText('Solicitud aprobada.')).toBeTruthy();
  });

  it('"sin vencimiento" manda null y el default manda undefined', async () => {
    api.decide.mockResolvedValue({});
    renderEs(<AccesosScreen campoId="c1" />);
    const row = within(await screen.findByTestId('request-r1'));
    fireEvent.change(row.getByLabelText('Vencimiento'), { target: { value: 'none' } });
    fireEvent.click(row.getByRole('button', { name: 'Aprobar' }));
    await waitFor(() =>
      expect(api.decide).toHaveBeenCalledWith('r1', {
        decision: 'approve',
        role: 'lector',
        expiresInDays: null,
      }),
    );
  });

  it('rechaza una solicitud', async () => {
    api.decide.mockResolvedValue({});
    renderEs(<AccesosScreen campoId="c1" />);
    const row = within(await screen.findByTestId('request-r1'));
    fireEvent.click(row.getByRole('button', { name: 'Rechazar' }));
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith('r1', { decision: 'reject' }));
  });

  it('cambia el rol de un miembro (solo manda lo que cambió)', async () => {
    api.updateMember.mockResolvedValue({});
    renderEs(<AccesosScreen campoId="c1" />);
    const row = within(await screen.findByTestId('member-u3'));
    fireEvent.change(row.getByLabelText('Rol de Beto Lector'), { target: { value: 'editor' } });
    fireEvent.click(row.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(api.updateMember).toHaveBeenCalledWith('c1', 'u3', { role: 'editor' }),
    );
  });

  it('cambia el vencimiento de un miembro', async () => {
    api.updateMember.mockResolvedValue({});
    renderEs(<AccesosScreen campoId="c1" />);
    const row = within(await screen.findByTestId('member-u3'));
    fireEvent.change(row.getByLabelText('Vencimiento de Beto Lector'), {
      target: { value: '2027-06-30' },
    });
    fireEvent.click(row.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.updateMember).toHaveBeenCalled());
    const body = api.updateMember.mock.calls[0]![2];
    expect(body.role).toBeUndefined();
    expect(new Date(body.expiresAt as string).getFullYear()).toBe(2027);
  });

  it('al único responsable no le ofrece revocar ni cambiar de rol', async () => {
    renderEs(<AccesosScreen campoId="c1" />);
    const row = within(await screen.findByTestId('member-u-self'));
    expect(row.queryByRole('button', { name: 'Revocar acceso' })).toBeNull();
    expect(row.queryByRole('combobox')).toBeNull();
  });

  it('revoca con confirmación y muestra last_responsable', async () => {
    api.revokeMember.mockRejectedValue(new ApiError(409, 'last_responsable', 'x'));
    api.members.mockResolvedValue({
      members: [member(), member({ userId: 'u9', nombre: 'Otra Dueña', role: 'responsable' })],
    });
    renderEs(<AccesosScreen campoId="c1" />);
    const row = within(await screen.findByTestId('member-u-self'));
    fireEvent.click(row.getByRole('button', { name: 'Revocar acceso' }));
    expect(api.revokeMember).not.toHaveBeenCalled();
    fireEvent.click(row.getByRole('button', { name: 'Sí, revocar' }));
    await waitFor(() => expect(api.revokeMember).toHaveBeenCalledWith('c1', 'u-self'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/al menos un responsable/);
  });

  it('invita por email con rol y vencimiento', async () => {
    api.invite.mockResolvedValue({ status: 'invited' });
    renderEs(<AccesosScreen campoId="c1" />);
    await screen.findByText('Ana Pérez');
    const form = within(screen.getByRole('region', { name: 'Invitar a alguien' }));
    fireEvent.change(form.getByLabelText('Email'), { target: { value: 'nuevo@x.com' } });
    fireEvent.change(form.getByLabelText('Rol'), { target: { value: 'editor' } });
    fireEvent.click(form.getByRole('button', { name: 'Enviar invitación' }));
    await waitFor(() =>
      expect(api.invite).toHaveBeenCalledWith('c1', {
        email: 'nuevo@x.com',
        role: 'editor',
        expiresAt: null,
      }),
    );
    expect(await screen.findByText('Invitación enviada a nuevo@x.com.')).toBeTruthy();
  });

  it('sin email: muestra el link de la invitación para compartir', async () => {
    const url = 'http://localhost:3000/invitaciones/aceptar?token=abc';
    api.invite.mockResolvedValue({ status: 'invited', inviteUrl: url });
    renderEs(<AccesosScreen campoId="c1" />);
    await screen.findByText('Ana Pérez');
    const form = within(screen.getByRole('region', { name: 'Invitar a alguien' }));
    fireEvent.change(form.getByLabelText('Email'), { target: { value: 'nuevo@x.com' } });
    fireEvent.click(form.getByRole('button', { name: 'Enviar invitación' }));
    const box = within(await screen.findByTestId('invite-link'));
    expect((box.getByRole('textbox') as HTMLInputElement).value).toBe(url);
    expect(await screen.findByText(/copiá el link y compartíselo/)).toBeTruthy();
  });
});
