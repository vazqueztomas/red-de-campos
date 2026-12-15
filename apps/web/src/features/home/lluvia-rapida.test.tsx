// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALE, messages } from '@/i18n/messages';
import { LluviaRapida } from './lluvia-rapida';
import type { CampoResumen, MiCampo } from './types';

const submit = vi.fn();
const enqueue = vi.fn();
const descartar = vi.fn();
const apiMock = vi.fn();
vi.mock('@/features/carga/lluvia-submit', () => ({ submitLluvia: (i: unknown) => submit(i) }));
vi.mock('@/lib/offline/outbox', () => ({
  enqueueLluvia: (i: unknown) => enqueue(i),
  descartar: (id: string) => descartar(id),
}));
vi.mock('@/lib/offline/fichas', () => ({ leerFicha: async () => null }));
vi.mock('@/lib/api', () => ({ api: (...a: unknown[]) => apiMock(...a) }));

const NOW = new Date('2026-12-13T15:00:00Z'); // hoy AR = 2026-12-13
const campo = (id: string, name: string) =>
  ({ id, name, role: 'responsable' }) as unknown as MiCampo;
const CAMPOS = [campo('c1', 'La Esperanza'), campo('c2', 'El Ombú')];

function setup(
  campos = CAMPOS,
  resumenes: Record<string, CampoResumen> = {},
  onGuardado?: () => void,
) {
  render(
    <NextIntlClientProvider locale={LOCALE} messages={messages}>
      <LluviaRapida campos={campos} resumenes={resumenes} now={NOW} onGuardado={onGuardado} />
    </NextIntlClientProvider>,
  );
  return act(async () => {});
}

beforeEach(() => {
  submit.mockReset();
  enqueue.mockReset();
  descartar.mockReset();
  apiMock.mockReset();
  apiMock.mockImplementation(async (path: string) =>
    path.endsWith('/pluviometros') ? { pluviometros: [] } : undefined,
  );
  localStorage.clear();
});
afterEach(cleanup);

describe('LluviaRapida', () => {
  it('un chip guarda directo la lluvia de hoy y avisa', async () => {
    submit.mockResolvedValue({ ok: true, lluvia: { id: 'x', fecha: '2026-12-13', mm: 10 } });
    const onGuardado = vi.fn();
    await setup(CAMPOS, {}, onGuardado);
    await act(async () => fireEvent.click(screen.getByTestId('rapida-chip-10')));
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ campoId: 'c1', fecha: '2026-12-13', mm: 10, pluviometroId: null }),
    );
    expect(screen.getByTestId('rapida-guardada').textContent).toContain('10 mm en La Esperanza');
    expect(onGuardado).toHaveBeenCalled();
  });

  it('"Sin lluvia" guarda 0 mm y el campo elegido se recuerda', async () => {
    submit.mockResolvedValue({ ok: true, lluvia: { id: 'x', fecha: '2026-12-13', mm: 0 } });
    await setup();
    fireEvent.change(screen.getByTestId('rapida-campo'), { target: { value: 'c2' } });
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByTestId('rapida-cero')));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ campoId: 'c2', mm: 0 }));
    expect(localStorage.getItem('lluvia-rapida:campo')).toBe('c2');
  });

  it('valida el valor escrito y acepta coma decimal', async () => {
    submit.mockResolvedValue({ ok: true, lluvia: { id: 'x', fecha: '2026-12-13', mm: 12.5 } });
    await setup([CAMPOS[0] as MiCampo]);
    fireEvent.change(screen.getByTestId('rapida-mm'), { target: { value: '900' } });
    await act(async () => fireEvent.click(screen.getByTestId('rapida-guardar')));
    expect(screen.getByRole('alert').textContent).toContain('entre 0 y 500');
    expect(submit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('rapida-mm'), { target: { value: '12,5' } });
    await act(async () => fireEvent.click(screen.getByTestId('rapida-guardar')));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ mm: 12.5 }));
  });

  it('usa el primer pluviómetro del campo', async () => {
    apiMock.mockImplementation(async () => ({ pluviometros: [{ id: 'p1', name: 'Norte' }] }));
    submit.mockResolvedValue({ ok: true, lluvia: { id: 'x', fecha: '2026-12-13', mm: 5 } });
    await setup();
    await act(async () => fireEvent.click(screen.getByTestId('rapida-chip-5')));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ pluviometroId: 'p1' }));
  });

  it('sin conexión encola con el mismo id y deshacer lo descarta', async () => {
    submit.mockResolvedValue({ ok: false, kind: 'network', error: new Error('net') });
    enqueue.mockResolvedValue({});
    await setup();
    await act(async () => fireEvent.click(screen.getByTestId('rapida-chip-20')));
    const enviado = enqueue.mock.calls[0]?.[0] as { lluviaId: string; mm: number };
    expect(enviado.mm).toBe(20);
    expect(screen.getByTestId('rapida-en-cola').textContent).toContain('Pendiente');
    await act(async () => fireEvent.click(screen.getByTestId('rapida-deshacer')));
    expect(descartar).toHaveBeenCalledWith(enviado.lluviaId);
    expect(screen.getByTestId('rapida-aviso').textContent).toContain('deshizo');
  });

  it('deshacer una carga enviada la borra en el servidor', async () => {
    submit.mockResolvedValue({ ok: true, lluvia: { id: 'x', fecha: '2026-12-13', mm: 5 } });
    await setup();
    await act(async () => fireEvent.click(screen.getByTestId('rapida-chip-5')));
    const id = (submit.mock.calls[0]![0] as { lluviaId: string }).lluviaId;
    await act(async () => fireEvent.click(screen.getByTestId('rapida-deshacer')));
    expect(apiMock).toHaveBeenCalledWith(`/campos/c1/lluvias/${id}`, { method: 'DELETE' });
    expect(screen.queryByTestId('rapida-guardada')).toBeNull();
  });

  it('si ya hay lluvia hoy pregunta y al reemplazar, deshacer restaura el valor anterior', async () => {
    submit
      .mockResolvedValueOnce({ ok: false, kind: 'duplicada', existente: { id: 'old', mm: 8 } })
      .mockResolvedValue({ ok: true, lluvia: { id: 'old', fecha: '2026-12-13', mm: 20 } });
    await setup();
    await act(async () => fireEvent.click(screen.getByTestId('rapida-chip-20')));
    expect(screen.getByTestId('rapida-duplicada').textContent).toContain('8 mm');
    await act(async () => fireEvent.click(screen.getByText('Reemplazar')));
    expect(submit).toHaveBeenLastCalledWith(expect.objectContaining({ lluviaId: 'old', mm: 20 }));
    await act(async () => fireEvent.click(screen.getByTestId('rapida-deshacer')));
    expect(submit).toHaveBeenLastCalledWith(expect.objectContaining({ lluviaId: 'old', mm: 8 }));
  });

  it('avisa si hoy ya hay una lluvia cargada', async () => {
    await setup(CAMPOS, {
      c1: { ultimaLluvia: { fecha: '2026-12-13', mm: 12 } } as CampoResumen,
    });
    expect(screen.getByTestId('rapida-ya').textContent).toContain('12 mm');
  });
});
