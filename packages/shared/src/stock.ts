import { z } from 'zod';
import { UuidSchema } from './ids';

export const STOCK_CATEGORIAS = [
  'gasoil',
  'semillas',
  'quimicos',
  'fertilizantes',
  'alambre',
  'otro',
] as const;
export const StockCategoriaSchema = z.enum(STOCK_CATEGORIAS);
export type StockCategoria = z.infer<typeof StockCategoriaSchema>;

export const STOCK_TIPOS = ['entrada', 'salida'] as const;
export const StockTipoSchema = z.enum(STOCK_TIPOS);
export type StockTipo = z.infer<typeof StockTipoSchema>;

const Fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (AAAA-MM-DD)');
const Cantidad = z.number().finite().max(1_000_000_000);

/** Cuerpo de `PUT /campos/:id/stock/insumos/:insumoId`. */
export const InsumoInput = z.object({
  nombre: z.string().trim().min(1).max(80),
  categoria: StockCategoriaSchema.default('otro'),
  unidad: z.string().trim().min(1).max(20),
  minimo: Cantidad.min(0).nullish(),
});
export type InsumoInput = z.infer<typeof InsumoInput>;

/** Cuerpo de `PUT /campos/:id/stock/movimientos/:movId`. */
export const MovimientoInput = z.object({
  insumoId: UuidSchema,
  tipo: StockTipoSchema,
  cantidad: Cantidad.gt(0),
  fecha: Fecha,
  loteId: UuidSchema.nullish(),
  nota: z.string().trim().max(500).default(''),
});
export type MovimientoInput = z.infer<typeof MovimientoInput>;

export type Insumo = {
  id: string;
  nombre: string;
  categoria: StockCategoria;
  unidad: string;
  minimo: number | null;
  saldo: number;
  bajo: boolean;
  ultimoMovimiento: string | null;
};

export type Movimiento = {
  id: string;
  insumoId: string;
  insumoNombre: string;
  unidad: string;
  tipo: StockTipo;
  cantidad: number;
  fecha: string;
  loteId: string | null;
  loteNombre: string | null;
  nota: string;
};

export type StockResponse = { insumos: Insumo[]; movimientos: Movimiento[] };
