CREATE TABLE "labores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campo_id" uuid NOT NULL,
	"lote_id" uuid NOT NULL,
	"campana" text NOT NULL,
	"tipo" text NOT NULL,
	"estado" text DEFAULT 'planificada' NOT NULL,
	"fecha" date NOT NULL,
	"fecha_fin" date,
	"cultivo" text,
	"nota" text DEFAULT '' NOT NULL,
	"detalle" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "labores" ADD CONSTRAINT "labores_campo_id_campos_id_fk" FOREIGN KEY ("campo_id") REFERENCES "public"."campos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "labores" ADD CONSTRAINT "labores_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "labores" ADD CONSTRAINT "labores_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "labores_campo_fecha_idx" ON "labores" USING btree ("campo_id","fecha");--> statement-breakpoint
CREATE INDEX "labores_lote_campana_idx" ON "labores" USING btree ("lote_id","campana");