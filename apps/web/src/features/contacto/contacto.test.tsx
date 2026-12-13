// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { ApiError } from '@/lib/api';
import { ContactoBotones } from './contacto-botones';
import { VerContacto } from './ver-contacto';

const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

beforeEach(() => apiMock.mockReset());
afterEach(cleanup);

describe('botones de contacto', () => {
  it('WhatsApp con mensaje que nombra el campo, y llamada', () => {
    renderIntl(
      <ContactoBotones
        nombre="Juan"
        telefono="02477 123456"
        countryCode="AR"
        campoNombre="La Unión"
      />,
    );
    const wa = screen.getByRole('link', { name: 'Escribir por WhatsApp a Juan' });
    const href = wa.getAttribute('href')!;
    expect(href.startsWith('https://wa.me/5492477123456?text=')).toBe(true);
    expect(decodeURIComponent(href.split('text=')[1]!)).toContain('La Unión');
    expect(wa.getAttribute('rel')).toContain('noopener');
    expect(wa.textContent).toBe('WhatsApp');
    expect(screen.getByRole('link', { name: 'Llamar a Juan' }).getAttribute('href')).toBe(
      'tel:+542477123456',
    );
  });

  it('con un teléfono que no se puede marcar, muestra el texto sin botones', () => {
    renderIntl(<ContactoBotones nombre={null} telefono="12" countryCode="AR" campoNombre="X" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText(/no tiene un formato/)).toBeTruthy();
  });
});

describe('ver contacto (ficha pública)', () => {
  it('pide el contacto recién al tocar el botón', async () => {
    apiMock.mockResolvedValueOnce({ nombre: 'Ana', telefono: '+54 9 11 5555 0000' });
    renderIntl(<VerContacto campoId="c1" campoNombre="La Unión" countryCode="AR" />);
    expect(apiMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ver contacto' }));
    expect(await screen.findByRole('link', { name: 'Escribir por WhatsApp a Ana' })).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/campos/c1/contacto');
  });

  it('avisa si se pasó del límite', async () => {
    apiMock.mockRejectedValueOnce(new ApiError(429, 'rate_limited', 'x'));
    renderIntl(<VerContacto campoId="c1" campoNombre="La Unión" countryCode="AR" />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver contacto' }));
    expect((await screen.findByRole('alert')).textContent).toContain('muchos contactos');
  });
});
