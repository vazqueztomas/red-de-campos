import {
  type FactorPulverizar,
  type HoraPulverizarDto,
  type MotivoPulverizar,
  type NivelSemaforo,
  UMBRALES_PULVERIZAR as U,
} from '@campos/shared/pulverizar';

/** Una hora de pronóstico: viento en km/h, humedad en %, temperatura en °C, lluvia de esa hora en mm. */
export interface HoraPronostico {
  t: string;
  vientoKmh: number;
  humedad: number;
  temp: number;
  mm: number;
}

const ORDEN: Record<NivelSemaforo, number> = { verde: 0, amarillo: 1, rojo: 2 };
export const peor = (a: NivelSemaforo, b: NivelSemaforo): NivelSemaforo =>
  ORDEN[a] >= ORDEN[b] ? a : b;

const r1 = (v: number) => Math.round(v * 10) / 10;

function motivo(
  factor: FactorPulverizar,
  nivel: NivelSemaforo,
  valor: number,
  m: MotivoPulverizar['motivo'],
): MotivoPulverizar {
  return { factor, nivel, valor: r1(valor), motivo: m };
}

/**
 * Semáforo de una hora. `lluviaMm` es la lluvia prevista en esa hora y las siguientes
 * (`horasLluvia`): un producto recién aplicado se lava si llueve enseguida.
 */
export function evaluarHora(h: HoraPronostico, lluviaMm: number): HoraPulverizarDto {
  const viento =
    h.vientoKmh > U.ventoMax
      ? motivo('viento', 'rojo', h.vientoKmh, 'viento_muy_alto')
      : h.vientoKmh > U.ventoOk
        ? motivo('viento', 'amarillo', h.vientoKmh, 'viento_alto')
        : h.vientoKmh < U.calmaMin
          ? motivo('viento', 'amarillo', h.vientoKmh, 'calma')
          : motivo('viento', 'verde', h.vientoKmh, 'ok');
  const lluvia =
    lluviaMm >= U.lluviaMax
      ? motivo('lluvia', 'rojo', lluviaMm, 'lluvia_prevista')
      : lluviaMm >= U.lluviaOk
        ? motivo('lluvia', 'amarillo', lluviaMm, 'lluvia_posible')
        : motivo('lluvia', 'verde', lluviaMm, 'ok');
  const humedad =
    h.humedad < U.humedadMin
      ? motivo('humedad', 'rojo', h.humedad, 'humedad_muy_baja')
      : h.humedad < U.humedadOk
        ? motivo('humedad', 'amarillo', h.humedad, 'humedad_baja')
        : motivo('humedad', 'verde', h.humedad, 'ok');
  const temperatura =
    h.temp > U.tempMax
      ? motivo('temperatura', 'rojo', h.temp, 'calor_extremo')
      : h.temp > U.tempOk
        ? motivo('temperatura', 'amarillo', h.temp, 'calor')
        : h.temp < U.tempFriaMin
          ? motivo('temperatura', 'rojo', h.temp, 'frio_extremo')
          : h.temp < U.tempFriaOk
            ? motivo('temperatura', 'amarillo', h.temp, 'frio')
            : motivo('temperatura', 'verde', h.temp, 'ok');
  const motivos = [viento, lluvia, humedad, temperatura];
  return {
    t: h.t,
    nivel: motivos.reduce<NivelSemaforo>((acc, m) => peor(acc, m.nivel), 'verde'),
    motivos,
  };
}

/**
 * Evalúa las horas desde la que está en curso hasta `max` horas más. La lluvia de cada hora
 * suma esa hora y las `horasLluvia - 1` siguientes (si el pronóstico las tiene).
 */
export function evaluarHoras(horas: HoraPronostico[], now: Date, max = 48): HoraPulverizarDto[] {
  const ini = now.getTime() - 3_600_000;
  const futuras = horas.filter((h) => new Date(h.t).getTime() > ini).slice(0, max);
  return futuras.map((h, i) => {
    const mm = futuras.slice(i, i + U.horasLluvia).reduce((a, x) => a + x.mm, 0);
    return evaluarHora(h, mm);
  });
}

/** Primer tramo de al menos `minHoras` horas seguidas en verde. */
export function proximaVentana(
  horas: HoraPulverizarDto[],
  minHoras = 2,
): { desde: string; hasta: string } | null {
  let inicio = -1;
  for (let i = 0; i <= horas.length; i++) {
    const verde = i < horas.length && horas[i]!.nivel === 'verde';
    if (verde && inicio < 0) inicio = i;
    if (!verde && inicio >= 0) {
      if (i - inicio >= minHoras) {
        return {
          desde: horas[inicio]!.t,
          hasta: new Date(new Date(horas[i - 1]!.t).getTime() + 3_600_000).toISOString(),
        };
      }
      inicio = -1;
    }
  }
  return null;
}
