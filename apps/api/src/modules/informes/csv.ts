import type { InformeSeccion } from '@campos/shared/informes';
import { toCsv } from '../superadmin/export';
import type { InformeData } from './data';

export interface ArchivoCsv {
  nombre: string;
  contenido: string;
}

/** Un CSV por sección pedida (con BOM y fórmulas neutralizadas, vía `toCsv`). */
export function informeCsv(d: InformeData): Record<InformeSeccion, ArchivoCsv | undefined> {
  return {
    lluvias: d.lluvias && {
      nombre: 'lluvias.csv',
      contenido: toCsv(
        ['fecha', 'pluviometro', 'mm', 'nota'],
        d.lluvias.filas.map((r) => [r.fecha, r.pluviometro, r.mm, r.nota]),
      ),
    },
    cultivos: d.cultivos && {
      nombre: 'cultivos.csv',
      contenido: toCsv(
        ['campana', 'lote', 'cultivo', 'fecha_siembra', 'fecha_cosecha', 'rinde_kg_ha'],
        d.cultivos.filas.map((r) => [
          r.campana,
          r.lote,
          r.cultivo,
          r.siembra,
          r.cosecha,
          r.rindeKgHa,
        ]),
      ),
    },
    suelo: d.suelo && {
      nombre: 'suelo.csv',
      contenido: toCsv(
        [
          'fecha',
          'lote',
          'profundidad',
          'laboratorio',
          'ph',
          'mo_pct',
          'p_ppm',
          'n_nitratos_ppm',
          'otros',
        ],
        d.suelo.filas.map((r) => [
          r.fecha,
          r.lote,
          r.profundidad,
          r.laboratorio,
          r.ph,
          r.moPct,
          r.pPpm,
          r.nNitratosPpm,
          r.otros,
        ]),
      ),
    },
    novedades: d.novedades && {
      nombre: 'novedades.csv',
      contenido: toCsv(
        ['fecha', 'lote', 'autor', 'texto'],
        d.novedades.filas.map((r) => [r.fecha, r.lote, r.autor, r.texto]),
      ),
    },
  };
}
