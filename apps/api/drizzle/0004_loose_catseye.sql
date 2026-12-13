CREATE TABLE "clima_celdas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fuente" text NOT NULL,
	"lat" numeric(8, 4) NOT NULL,
	"lng" numeric(8, 4) NOT NULL,
	"desde" date,
	"hasta" date,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clima_diario" (
	"celda_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"lluvia_mm" numeric(6, 1),
	"tmax" numeric(4, 1),
	"tmin" numeric(4, 1),
	"humedad_superficial" numeric(4, 3),
	"humedad_raices" numeric(4, 3),
	CONSTRAINT "clima_diario_celda_id_fecha_pk" PRIMARY KEY("celda_id","fecha")
);
--> statement-breakpoint
ALTER TABLE "clima_diario" ADD CONSTRAINT "clima_diario_celda_id_clima_celdas_id_fk" FOREIGN KEY ("celda_id") REFERENCES "public"."clima_celdas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clima_celdas_unq" ON "clima_celdas" USING btree ("fuente","lat","lng");