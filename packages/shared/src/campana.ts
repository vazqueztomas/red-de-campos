/**
 * Campaña agrícola de una fecha.
 *
 * `campaignStartMonth` va de 1 a 12 (AR = 7). Con inicio en julio, 2026-06-30 → "2025/26" y
 * 2026-07-01 → "2026/27". Con inicio en enero la campaña es el año calendario ("2026").
 * Usa la fecha UTC: pasar fechas `YYYY-MM-DD` (o `Date` en UTC) para no depender de la zona horaria.
 */
export function campanaDe(fecha: Date | string, campaignStartMonth: number): string {
  if (!Number.isInteger(campaignStartMonth) || campaignStartMonth < 1 || campaignStartMonth > 12) {
    throw new RangeError(`campaignStartMonth inválido: ${campaignStartMonth}`);
  }
  const date = typeof fecha === 'string' ? new Date(`${fecha.slice(0, 10)}T00:00:00Z`) : fecha;
  if (Number.isNaN(date.getTime())) throw new RangeError('Fecha inválida');

  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  if (campaignStartMonth === 1) return String(year);

  const startYear = month >= campaignStartMonth ? year : year - 1;
  return `${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`;
}
