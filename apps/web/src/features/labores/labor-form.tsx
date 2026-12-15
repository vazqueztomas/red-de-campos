'use client';

import {
  LABOR_ESTADOS,
  LABOR_TIPOS,
  type LaborDetalle,
  LaborInput,
  type LaborTipo,
} from '@campos/shared/labores';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { flushTodo } from '@/features/outbox/flush-all';
import { enqueueLabor } from '@/lib/offline/labores';
import { hoyLocal } from './util';

export interface LoteOpcion {
  id: string;
  name: string;
}

type Num = 'densidad' | 'dosis' | 'rindeKgHa' | 'humedadPct';
type Txt = 'variedad' | 'producto' | 'unidad' | 'objetivo';
const CAMPOS: Record<LaborTipo, { txt: Txt[]; num: Num[] }> = {
  siembra: { txt: ['variedad'], num: ['densidad'] },
  aplicacion: { txt: ['producto', 'unidad', 'objetivo'], num: ['dosis'] },
  fertilizacion: { txt: ['producto', 'unidad'], num: ['dosis'] },
  labranza: { txt: [], num: [] },
  cosecha: { txt: [], num: ['rindeKgHa', 'humedadPct'] },
  otro: { txt: [], num: [] },
};

/** Alta de una labor en uno o varios lotes a la vez. Siempre pasa por la cola: anda sin conexión. */
export function LaborForm({
  campoId,
  lotes,
  fechaInicial,
  onListo,
  onCancelar,
}: {
  campoId: string;
  lotes: LoteOpcion[];
  fechaInicial?: string;
  onListo: () => void;
  onCancelar: () => void;
}) {
  const t = useTranslations('labores');
  const [tipo, setTipo] = useState<LaborTipo>('siembra');
  const [estado, setEstado] = useState<(typeof LABOR_ESTADOS)[number]>('planificada');
  const [elegidos, setElegidos] = useState<string[]>(lotes.length === 1 ? [lotes[0]!.id] : []);
  const [fecha, setFecha] = useState(fechaInicial ?? hoyLocal());
  const [fechaFin, setFechaFin] = useState('');
  const [cultivo, setCultivo] = useState('');
  const [nota, setNota] = useState('');
  const [detalle, setDetalle] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function alternar(id: string) {
    setElegidos((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (elegidos.length === 0) return setError(t('form.errorLote'));
    const det: Record<string, string | number> = {};
    for (const k of CAMPOS[tipo].txt) if (detalle[k]?.trim()) det[k] = detalle[k]!.trim();
    for (const k of CAMPOS[tipo].num) {
      const raw = detalle[k]?.trim().replace(',', '.');
      if (raw) det[k] = Number(raw);
    }
    const base = {
      tipo,
      estado,
      fecha,
      fechaFin: fechaFin || null,
      cultivo: cultivo.trim() || null,
      nota,
      detalle: det as LaborDetalle,
    };
    const parsed = elegidos.map((loteId) => LaborInput.safeParse({ ...base, loteId }));
    const mala = parsed.find((p) => !p.success);
    if (mala && !mala.success) return setError(mala.error.issues[0]?.message ?? t('form.error'));
    setBusy(true);
    try {
      for (const p of parsed) {
        if (p.success) await enqueueLabor(crypto.randomUUID(), campoId, p.data);
      }
      void flushTodo();
      onListo();
    } catch {
      setError(t('form.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={enviar}
      className="space-y-3 rounded border border-linea p-3"
      data-testid="labor-form"
    >
      <h3 className="font-semibold">{t('form.titulo')}</h3>
      <label className="block text-sm">
        {t('form.tipo')}
        <select
          className={inputCls}
          value={tipo}
          onChange={(e) => setTipo(e.target.value as LaborTipo)}
          data-testid="labor-tipo"
        >
          {LABOR_TIPOS.map((x) => (
            <option key={x} value={x}>
              {t(`tipos.${x}`)}
            </option>
          ))}
        </select>
      </label>
      {lotes.length > 1 && (
        <fieldset className="space-y-1">
          <legend className="text-sm">{t('form.lotes')}</legend>
          <div className="flex flex-wrap gap-2">
            {lotes.map((l) => (
              <label
                key={l.id}
                className={`inline-flex min-h-12 items-center gap-2 rounded-full border-[1.5px] px-4 text-sm ${
                  elegidos.includes(l.id)
                    ? 'border-cultivo bg-cultivo text-white'
                    : 'border-linea-fuerte'
                }`}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={elegidos.includes(l.id)}
                  onChange={() => alternar(l.id)}
                />
                {l.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          {t('form.fecha')}
          <input
            type="date"
            required
            className={inputCls}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            data-testid="labor-fecha"
          />
        </label>
        <label className="block text-sm">
          {t('form.fechaFin')}
          <input
            type="date"
            className={inputCls}
            value={fechaFin}
            min={fecha}
            onChange={(e) => setFechaFin(e.target.value)}
          />
        </label>
      </div>
      <label className="block text-sm">
        {t('form.estado')}
        <select
          className={inputCls}
          value={estado}
          onChange={(e) => setEstado(e.target.value as typeof estado)}
        >
          {LABOR_ESTADOS.map((x) => (
            <option key={x} value={x}>
              {t(`estados.${x}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        {t('form.cultivo')}
        <input
          className={inputCls}
          value={cultivo}
          maxLength={120}
          onChange={(e) => setCultivo(e.target.value)}
        />
      </label>
      {[...CAMPOS[tipo].txt, ...CAMPOS[tipo].num].map((k) => (
        <label key={k} className="block text-sm">
          {t(`detalle.${k}`)}
          <input
            className={inputCls}
            inputMode={CAMPOS[tipo].num.includes(k as Num) ? 'decimal' : 'text'}
            value={detalle[k] ?? ''}
            onChange={(e) => setDetalle((p) => ({ ...p, [k]: e.target.value }))}
          />
        </label>
      ))}
      <label className="block text-sm">
        {t('form.nota')}
        <textarea
          className={inputCls}
          rows={2}
          maxLength={2000}
          value={nota}
          onChange={(e) => setNota(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={btnPrimary} data-testid="labor-guardar">
          {t('form.guardar')}
        </button>
        <button type="button" className={btnSecondary} onClick={onCancelar}>
          {t('form.cancelar')}
        </button>
      </div>
    </form>
  );
}
