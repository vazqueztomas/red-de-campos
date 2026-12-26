import { z } from 'zod';
import { UuidSchema } from './ids';

/** Color del semáforo: verde = buen momento, amarillo = con cuidado, rojo = no conviene. */
export const NivelSemaforo = z.enum(['verde', 'amarillo', 'rojo']);
export type NivelSemaforo = z.infer<typeof NivelSemaforo>;

export const FactorPulverizar = z.enum(['viento', 'lluvia', 'humedad', 'temperatura']);
export type FactorPulverizar = z.infer<typeof FactorPulverizar>;

/**
 * Umbrales orientativos (criterio habitual de buenas prácticas de aplicación; la etiqueta del
 * producto y el asesor mandan). Se aplican a cada hora del pronóstico.
 */
export const UMBRALES_PULVERIZAR = {
  /** km/h: menos de `calmaMin` hay riesgo de inversión térmica; de `ventoOk` a `ventoMax`, deriva. */
  calmaMin: 3,
  ventoOk: 15,
  ventoMax: 20,
  /** % de humedad relativa. */
  humedadOk: 60,
  humedadMin: 40,
  /** °C. */
  tempOk: 28,
  tempMax: 32,
  tempFriaOk: 8,
  tempFriaMin: 5,
  /** mm en las próximas `horasLluvia` horas (la hora y las siguientes). */
  horasLluvia: 3,
  lluviaOk: 0.2,
  lluviaMax: 1,
} as const;

export const MotivoPulverizar = z.object({
  factor: FactorPulverizar,
  nivel: NivelSemaforo,
  /** Valor medido o previsto: km/h, %, °C o mm según el factor. */
  valor: z.number(),
  /** Clave corta para el texto: por qué quedó con ese color. */
  motivo: z.enum([
    'ok',
    'calma',
    'viento_alto',
    'viento_muy_alto',
    'humedad_baja',
    'humedad_muy_baja',
    'calor',
    'calor_extremo',
    'frio',
    'frio_extremo',
    'lluvia_posible',
    'lluvia_prevista',
  ]),
});
export type MotivoPulverizar = z.infer<typeof MotivoPulverizar>;

export const HoraPulverizarDto = z.object({
  /** Inicio de la hora, ISO UTC. */
  t: z.string(),
  nivel: NivelSemaforo,
  motivos: z.array(MotivoPulverizar),
});
export type HoraPulverizarDto = z.infer<typeof HoraPulverizarDto>;

export const PulverizarParams = z.object({ id: UuidSchema });

export const PulverizarDto = z.object({
  /** Hora del pronóstico que se muestra como "ahora" (la hora en curso). null si no hay pronóstico. */
  ahora: HoraPulverizarDto.nullable(),
  /** Las próximas horas (hasta 48), una por hora. */
  horas: z.array(HoraPulverizarDto),
  /** Primer tramo seguido de horas en verde (al menos 2 h), si lo hay. */
  proximaVentana: z.object({ desde: z.string(), hasta: z.string() }).nullable(),
  fuente: z.object({ nombre: z.string(), url: z.string(), licencia: z.string() }).nullable(),
});
export type PulverizarDto = z.infer<typeof PulverizarDto>;
