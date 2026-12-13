CREATE TABLE "suelo_unidades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fuente" text NOT NULL,
	"fuente_id" integer NOT NULL,
	"simbolo" text NOT NULL,
	"nombre" text,
	"tipo" text,
	"capacidad_uso" text,
	"paisaje" text,
	"componentes" jsonb NOT NULL,
	"geom" geometry(MultiPolygon,4326) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "suelo_unidades_fuente_unq" ON "suelo_unidades" USING btree ("fuente","fuente_id");--> statement-breakpoint
CREATE INDEX "suelo_unidades_geom_gix" ON "suelo_unidades" USING gist ("geom");