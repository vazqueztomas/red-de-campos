// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { Wrapper } from './test-utils';

const replace = vi.fn();
let search = new URLSearchParams();
const refresh = vi.fn(async () => {});
let authState: { status: string; user: Record<string, unknown> | null } = {
  status: 'anonymous',
  user: null,
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => search,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...p}>
      {children}
    </a>
  ),
}));
vi.mock('./auth-provider', () => ({
  useAuth: () => ({ ...authState, refresh, clear: vi.fn() }),
}));
let emailEnabled = true;
vi.mock('@/lib/app-config', () => ({ useEmailEnabled: () => emailEnabled }));
const api = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => api(...a),
}));

import { safeNext } from './auth-api';
import { EmailVerificationBanner } from './email-verification-banner';
import { ForgotForm } from './forgot-form';
import { LoginForm } from './login-form';
import { RegisterForm } from './register-form';
import { ResetForm } from './reset-form';
import { VerifyEmailView } from './verify-email-view';

const r = (ui: React.ReactElement) => render(ui, { wrapper: Wrapper });
const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  api.mockReset();
  emailEnabled = true;
  replace.mockReset();
  refresh.mockClear();
  search = new URLSearchParams();
  authState = { status: 'anonymous', user: null };
});
afterEach(cleanup);

describe('safeNext', () => {
  it('solo acepta rutas internas', () => {
    expect(safeNext('/campos/1')).toBe('/campos/1');
    expect(safeNext('//evil.com')).toBe('/');
    expect(safeNext('https://evil.com')).toBe('/');
    expect(safeNext(null)).toBe('/');
  });
});

describe('RegisterForm', () => {
  function fill() {
    type('Nombre y apellido', 'Ana Pérez');
    type('Email', 'ana@example.com');
    type(/^Contraseña/, 'una-clave-larga-1');
    type('¿A qué te dedicás?', 'agronomo');
  }

  it('no envía sin aceptar los términos y muestra el error', async () => {
    r(<RegisterForm />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByText(/Tenés que aceptar/)).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });

  it('la casilla de datos agregados es opcional y separada; envía acceptTerms y la versión se muestra', async () => {
    api.mockResolvedValue({ user: {} });
    r(<RegisterForm />);
    expect(screen.getByText(/versión 2026-12/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Términos y Condiciones' }).getAttribute('href')).toBe(
      '/terminos',
    );
    expect(screen.getByRole('link', { name: 'Política de Privacidad' }).getAttribute('href')).toBe(
      '/privacidad',
    );
    fill();
    fireEvent.click(screen.getByLabelText(/Acepto los/));
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(api).toHaveBeenCalledWith('/auth/register', {
      method: 'POST',
      body: {
        nombre: 'Ana Pérez',
        email: 'ana@example.com',
        password: 'una-clave-larga-1',
        actividad: 'agronomo',
        acceptTerms: true,
        aggregateDataOk: false,
      },
    });
    expect(refresh).toHaveBeenCalled();
  });

  it('envía aggregateDataOk=true si se tilda la casilla opcional', async () => {
    api.mockResolvedValue({ user: {} });
    r(<RegisterForm />);
    fill();
    fireEvent.click(screen.getByLabelText(/Acepto los/));
    fireEvent.click(screen.getByLabelText(/datos de forma agregada/));
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(
      (api.mock.calls[0]![1] as { body: { aggregateDataOk: boolean } }).body.aggregateDataOk,
    ).toBe(true);
  });

  it('muestra el error de email repetido', async () => {
    api.mockRejectedValue(new ApiError(409, 'email_taken', 'x'));
    r(<RegisterForm />);
    fill();
    fireEvent.click(screen.getByLabelText(/Acepto los/));
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByText('Ya existe una cuenta con ese email.')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('valida la contraseña corta', async () => {
    r(<RegisterForm />);
    fill();
    type(/^Contraseña/, 'corta');
    fireEvent.click(screen.getByLabelText(/Acepto los/));
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByText(/al menos 10 caracteres/)).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });
});

describe('LoginForm', () => {
  it('inicia sesión y vuelve a `next`', async () => {
    api.mockResolvedValue({ user: {} });
    search = new URLSearchParams('next=/campos/abc');
    r(<LoginForm />);
    type('Email', 'a@b.com');
    type('Contraseña', 'secreta');
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/campos/abc'));
    expect(api).toHaveBeenCalledWith('/auth/login', {
      method: 'POST',
      body: { email: 'a@b.com', password: 'secreta' },
    });
  });

  it('ignora un `next` externo', async () => {
    api.mockResolvedValue({ user: {} });
    search = new URLSearchParams('next=//evil.com');
    r(<LoginForm />);
    type('Email', 'a@b.com');
    type('Contraseña', 'x');
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });

  it('muestra credenciales incorrectas', async () => {
    api.mockRejectedValue(new ApiError(401, 'invalid_credentials', 'x'));
    r(<LoginForm />);
    type('Email', 'a@b.com');
    type('Contraseña', 'mala');
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByText('Email o contraseña incorrectos.')).toBeTruthy();
  });
});

describe('ForgotForm', () => {
  it('muestra siempre el mismo mensaje genérico', async () => {
    api.mockResolvedValue({ ok: true });
    r(<ForgotForm />);
    type('Email', 'nadie@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));
    expect(await screen.findByTestId('forgot-sent')).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/auth/forgot-password', {
      method: 'POST',
      body: { email: 'nadie@example.com' },
    });
  });
});

describe('ResetForm', () => {
  it('sin token ofrece pedir un enlace nuevo', () => {
    r(<ResetForm />);
    expect(screen.getByText(/enlace no es válido/)).toBeTruthy();
  });

  it('cambia la contraseña con el token del link', async () => {
    api.mockResolvedValue({ ok: true });
    search = new URLSearchParams(`token=${'t'.repeat(30)}`);
    r(<ResetForm />);
    type('Nueva contraseña', 'otra-clave-larga');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByTestId('reset-done')).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/auth/reset-password', {
      method: 'POST',
      body: { token: 't'.repeat(30), password: 'otra-clave-larga' },
    });
  });

  it('token vencido muestra el error', async () => {
    api.mockRejectedValue(new ApiError(400, 'invalid_token', 'x'));
    search = new URLSearchParams(`token=${'t'.repeat(30)}`);
    r(<ResetForm />);
    type('Nueva contraseña', 'otra-clave-larga');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByText('El enlace es inválido o venció.')).toBeTruthy();
  });
});

describe('VerifyEmailView', () => {
  it('consume el token una sola vez y refresca la sesión', async () => {
    api.mockResolvedValue({ ok: true });
    search = new URLSearchParams(`token=${'v'.repeat(30)}`);
    r(<VerifyEmailView />);
    expect(await screen.findByTestId('verify-done')).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith('/auth/verify-email', {
      method: 'POST',
      body: { token: 'v'.repeat(30) },
    });
    expect(refresh).toHaveBeenCalled();
  });

  it('token inválido: error y reenvío si hay sesión', async () => {
    api.mockRejectedValueOnce(new ApiError(400, 'invalid_token', 'x'));
    authState = { status: 'authenticated', user: { emailVerified: false } };
    search = new URLSearchParams(`token=${'v'.repeat(30)}`);
    r(<VerifyEmailView />);
    expect(await screen.findByTestId('verify-error')).toBeTruthy();
    api.mockResolvedValueOnce({ ok: true });
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar email de verificación' }));
    expect(await screen.findByText('Te enviamos un nuevo email de verificación.')).toBeTruthy();
    expect(api).toHaveBeenLastCalledWith('/auth/resend-verification', { method: 'POST' });
  });
});

describe('EmailVerificationBanner', () => {
  it('se muestra si el email no está verificado y permite reenviar', async () => {
    authState = { status: 'authenticated', user: { emailVerified: false } };
    api.mockResolvedValue({ ok: true });
    r(<EmailVerificationBanner />);
    expect(screen.getByTestId('verify-banner')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar email' }));
    expect(await screen.findByText('Email enviado.')).toBeTruthy();
  });

  it('no se muestra si está verificado o sin sesión', () => {
    authState = { status: 'authenticated', user: { emailVerified: true } };
    const { container, rerender } = r(<EmailVerificationBanner />);
    expect(container.textContent).toBe('');
    authState = { status: 'anonymous', user: null };
    rerender(<EmailVerificationBanner />);
    expect(container.textContent).toBe('');
  });
});

describe('sin email (MAIL_DRIVER=off)', () => {
  it('el login no ofrece recuperar contraseña y el banner de verificación no aparece', () => {
    emailEnabled = false;
    authState = { status: 'authenticated', user: { id: 'u', emailVerified: false } };
    render(
      <Wrapper>
        <LoginForm />
        <EmailVerificationBanner />
      </Wrapper>,
    );
    expect(screen.queryByText('Olvidé mi contraseña')).toBeNull();
    expect(screen.queryByTestId('verify-banner')).toBeNull();
  });

  it('recuperar contraseña avisa que no está disponible y no llama a la API', () => {
    emailEnabled = false;
    render(
      <Wrapper>
        <ForgotForm />
      </Wrapper>,
    );
    expect(screen.getByTestId('forgot-disabled')).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });
});
