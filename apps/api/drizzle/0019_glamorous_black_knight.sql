CREATE TABLE "lote_ndvi" (
	"lote_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"ndvi" numeric(5, 4),
	"valido_pct" numeric(5, 2) NOT NULL,
	"escena" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lote_ndvi_lote_id_fecha_pk" PRIMARY KEY("lote_id","fecha")
);
--> statement-breakpoint
CREATE TABLE "lote_ndvi_estado" (
	"lote_id" uuid PRIMARY KEY NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	"geom_hash" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lote_ndvi" ADD CONSTRAINT "lote_ndvi_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lote_ndvi_estado" ADD CONSTRAINT "lote_ndvi_estado_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lote_ndvi_lote_idx" ON "lote_ndvi" USING btree ("lote_id");