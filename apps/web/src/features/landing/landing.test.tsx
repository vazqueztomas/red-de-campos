// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderEs } from '@/features/test-render';
import { HomeGate } from './home-gate';
import { Landing } from './landing';

const auth = { status: 'loading' as string };
vi.mock('@/features/auth/auth-provider', () => ({ useAuth: () => auth }));
vi.mock('@/features/home/home-screen', () => ({ HomeScreen: () => <p>inicio</p> }));

afterEach(cleanup);

describe('Landing', () => {
  it('tiene un h1, llamados a registrarse e ingresar, y los pasos', () => {
    renderEs(<Landing />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const registro = screen.getAllByRole('link', { name: /Crear cuenta/ });
    expect(registro.every((a) => a.getAttribute('href') === '/registro')).toBe(true);
    expect(
      screen.getAllByRole('link', { name: /Ingresar|Ingresá|Ya tengo cuenta/ })[0],
    ).toHaveProperty('pathname', '/login');
    expect(screen.getByRole('heading', { name: 'Si sos responsable del campo' })).toBeTruthy();
    expect(screen.getAllByRole('img').length).toBeGreaterThan(3);
  });

  it('muestra la planificación de recorridos como función disponible, no como próximamente', () => {
    renderEs(<Landing />);
    expect(screen.getByRole('heading', { name: /Planificá el viaje/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: /Ejemplo de recorrido de muestreo/ })).toBeTruthy();
  });
});

describe('Landing: avisos', () => {
  it('muestra los avisos en el celular como función disponible', () => {
    renderEs(<Landing />);
    expect(screen.getByRole('heading', { name: 'Avisos en el celular' })).toBeTruthy();
    expect(screen.getByRole('img', { name: /Ejemplo de aviso en el celular/ })).toBeTruthy();
  });
});

describe('Landing: comparar campañas', () => {
  it('presenta la comparación de campañas como función disponible', () => {
    renderEs(<Landing />);
    expect(screen.getByRole('heading', { name: /Compará campañas, lotes y campos/ })).toBeTruthy();
  });
});

describe('Landing: informe', () => {
  it('muestra el informe del campo como función disponible', () => {
    renderEs(<Landing />);
    expect(screen.getByRole('heading', { name: /Informe para el banco/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: /Ejemplo de informe del campo/ })).toBeTruthy();
  });
});

describe('bitácora de visitas', () => {
  it('se muestra como función disponible, con su ejemplo', () => {
    renderEs(<Landing />);
    expect(screen.getByRole('heading', { name: /registro de cada visita/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: /Ejemplo de la bitácora de visitas/ })).toBeTruthy();
  });
});

describe('directorio de profesionales', () => {
  it('se muestra como función disponible, con su ejemplo', () => {
    renderEs(<Landing />);
    expect(
      screen.getByRole('heading', { name: /Encontrá a un muestreador o agrónomo/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole('img', { name: /Ejemplo del directorio de profesionales/ }),
    ).toBeTruthy();
  });
});

describe('calendario de labores', () => {
  it('se muestra como función disponible, con su ejemplo', () => {
    renderEs(<Landing />);
    expect(screen.getByRole('heading', { name: /cuaderno de campo de cada lote/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: /Ejemplo del calendario de labores/ })).toBeTruthy();
  });
});

describe('índice verde satelital', () => {
  it('se muestra como función disponible, con su ejemplo', () => {
    renderEs(<Landing />);
    expect(
      screen.getByRole('heading', { name: /cómo viene cada lote desde el satélite/ }),
    ).toBeTruthy();
    expect(screen.getByRole('img', { name: /Ejemplo del índice verde de un lote/ })).toBeTruthy();
  });
});

describe('semáforo para pulverizar', () => {
  it('se muestra como función disponible, orientativa, con su ejemplo', () => {
    renderEs(<Landing />);
    expect(screen.getByRole('heading', { name: /Es buen momento para pulverizar/ })).toBeTruthy();
    expect(screen.getByText(/guía orientativa según el pronóstico/)).toBeTruthy();
    expect(screen.getByRole('img', { name: /Ejemplo del semáforo para pulverizar/ })).toBeTruthy();
  });
});

describe('stock de insumos', () => {
  it('se muestra como función disponible, con su ejemplo', () => {
    renderEs(<Landing />);
    expect(screen.getByRole('heading', { name: /gasoil, semilla y químico/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: /Ejemplo de la pestaña Stock/ })).toBeTruthy();
  });
});

describe('HomeGate', () => {
  it('muestra la landing sin sesión, el inicio con sesión y "Cargando" mientras tanto', () => {
    const ver = (status: string) => {
      cleanup();
      auth.status = status;
      renderEs(<HomeGate landing={<p>landing</p>} />);
    };
    ver('loading');
    expect(screen.getByRole('status')).toBeTruthy();
    ver('anonymous');
    expect(screen.getByText('landing')).toBeTruthy();
    ver('authenticated');
    expect(screen.getByText('inicio')).toBeTruthy();
  });
});

describe('Landing: resumen semanal', () => {
  it('muestra el resumen semanal en PDF como función disponible', () => {
    renderEs(<Landing />);
    expect(screen.getByRole('heading', { name: /Resumen semanal en PDF/ })).toBeTruthy();
  });
});
