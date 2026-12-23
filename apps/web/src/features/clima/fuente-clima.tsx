import type { ClimaFuente, LluviaEstimacion } from '@campos/shared/clima';
import { useTranslations } from 'next-intl';

/** Desde esta distancia a la estación se avisa que la estimación es menos precisa. */
const KM_LEJANA = 45;

/**
 * Pie de las pantallas de clima: de dónde sale la lluvia estimada (estaciones de INTA con su
 * distancia, o satélite) y de dónde la temperatura y la humedad.
 */
export function FuenteClima({
  fuente,
  lluvia,
}: {
  fuente: ClimaFuente;
  lluvia: LluviaEstimacion | undefined;
}) {
  const t = useTranslations('clima');
  const resto = {
    nombre: fuente.nombre,
    resolucion: fuente.resolucion,
    licencia: fuente.licencia,
  };
  if (lluvia?.origen === 'estaciones' && lluvia.distanciaMinKm != null) {
    const min = lluvia.distanciaMinKm;
    const max = lluvia.distanciaMaxKm ?? min;
    return (
      <>
        {t('fuenteEstaciones', {
          n: lluvia.estaciones ?? 1,
          distancia: min === max ? `${min}` : `${min}–${max}`,
          ...resto,
        })}
        {max > KM_LEJANA && <> {t('fuenteLejana')}</>}
      </>
    );
  }
  if (lluvia?.origen === 'satelite') return <>{t('fuenteSatelite', resto)}</>;
  return <>{t('fuente', resto)}</>;
}
