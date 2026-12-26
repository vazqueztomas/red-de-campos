CREATE TABLE "stock_insumos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campo_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"categoria" text DEFAULT 'otro' NOT NULL,
	"unidad" text NOT NULL,
	"minimo" numeric(14, 3),
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_movimientos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campo_id" uuid NOT NULL,
	"insumo_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"cantidad" numeric(14, 3) NOT NULL,
	"fecha" date NOT NULL,
	"lote_id" uuid,
	"nota" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stock_insumos" ADD CONSTRAINT "stock_insumos_campo_id_campos_id_fk" FOREIGN KEY ("campo_id") REFERENCES "public"."campos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_insumos" ADD CONSTRAINT "stock_insumos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movimientos" ADD CONSTRAINT "stock_movimientos_campo_id_campos_id_fk" FOREIGN KEY ("campo_id") REFERENCES "public"."campos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movimientos" ADD CONSTRAINT "stock_movimientos_insumo_id_stock_insumos_id_fk" FOREIGN KEY ("insumo_id") REFERENCES "public"."stock_insumos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movimientos" ADD CONSTRAINT "stock_movimientos_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movimientos" ADD CONSTRAINT "stock_movimientos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_insumos_campo_idx" ON "stock_insumos" USING btree ("campo_id");--> statement-breakpoint
CREATE INDEX "stock_mov_insumo_fecha_idx" ON "stock_movimientos" USING btree ("insumo_id","fecha");--> statement-breakpoint
CREATE INDEX "stock_mov_campo_idx" ON "stock_movimientos" USING btree ("campo_id");