// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { renderEs } from '../test-render';
import { AceptarInvitacion } from './aceptar-invitacion';
import { accesosApi } from './client';

let search = 'token=abc123';
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));
vi.mock('./client', () => ({ accesosApi: { acceptInvitation: vi.fn() } }));

const accept = vi.mocked(accesosApi.acceptInvitation);

beforeEach(() => {
  vi.resetAllMocks();
  search = 'token=abc123';
});
afterEach(cleanup);

describe('AceptarInvitacion', () => {
  it('sin token avisa que el link está incompleto', () => {
    search = '';
    renderEs(<AceptarInvitacion />);
    expect(screen.getByRole('alert').textContent).toMatch(/incompleto/);
  });

  it('acepta y ofrece ir al campo', async () => {
    accept.mockResolvedValue({ campoId: 'c1', campoName: 'La Esperanza', role: 'editor' });
    renderEs(<AceptarInvitacion />);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar invitación' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      'Ya sos parte de La Esperanza (ver y cargar datos).',
    );
    expect(accept).toHaveBeenCalledWith('abc123');
    expect(screen.getByRole('link', { name: 'Ir al campo' }).getAttribute('href')).toBe(
      '/campos/c1',
    );
  });

  it('email distinto: ofrece ingresar con otra cuenta', async () => {
    accept.mockRejectedValue(new ApiError(403, 'invitation_email_mismatch', 'x'));
    renderEs(<AceptarInvitacion />);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar invitación' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/otro email/);
    const link = screen.getByRole('link', { name: 'Ingresar con otra cuenta' });
    expect(link.getAttribute('href')).toContain('/login?next=');
    expect(link.getAttribute('href')).toContain(encodeURIComponent('token=abc123'));
  });

  it('email sin verificar: ofrece verificar', async () => {
    accept.mockRejectedValue(new ApiError(403, 'email_not_verified', 'x'));
    renderEs(<AceptarInvitacion />);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar invitación' }));
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Ir a verificar mi email' })).toBeTruthy(),
    );
    expect(screen.getByRole('alert').textContent).toMatch(/verificar tu email/);
  });

  it('invitación inválida muestra el mensaje', async () => {
    accept.mockRejectedValue(new ApiError(400, 'invalid_invitation', 'x'));
    renderEs(<AceptarInvitacion />);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar invitación' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/ya venció/);
  });
});
