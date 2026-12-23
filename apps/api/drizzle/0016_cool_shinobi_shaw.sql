CREATE TABLE "chirps_celdas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lat" numeric(8, 3) NOT NULL,
	"lng" numeric(8, 3) NOT NULL,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chirps_diario" (
	"celda_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"mm" numeric(6, 1) NOT NULL,
	CONSTRAINT "chirps_diario_celda_id_fecha_pk" PRIMARY KEY("celda_id","fecha")
);
--> statement-breakpoint
CREATE TABLE "estaciones_lluvia" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fuente" text NOT NULL,
	"externo_id" text NOT NULL,
	"nombre" text NOT NULL,
	"provincia" text,
	"lat" numeric(8, 4) NOT NULL,
	"lng" numeric(8, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estaciones_lluvia_diario" (
	"estacion_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"mm" numeric(6, 1) NOT NULL,
	CONSTRAINT "estaciones_lluvia_diario_estacion_id_fecha_pk" PRIMARY KEY("estacion_id","fecha")
);
--> statement-breakpoint
ALTER TABLE "chirps_diario" ADD CONSTRAINT "chirps_diario_celda_id_chirps_celdas_id_fk" FOREIGN KEY ("celda_id") REFERENCES "public"."chirps_celdas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estaciones_lluvia_diario" ADD CONSTRAINT "estaciones_lluvia_diario_estacion_id_estaciones_lluvia_id_fk" FOREIGN KEY ("estacion_id") REFERENCES "public"."estaciones_lluvia"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chirps_celdas_unq" ON "chirps_celdas" USING btree ("lat","lng");--> statement-breakpoint
CREATE UNIQUE INDEX "estaciones_lluvia_unq" ON "estaciones_lluvia" USING btree ("fuente","externo_id");--> statement-breakpoint
CREATE INDEX "estaciones_lluvia_diario_fecha" ON "estaciones_lluvia_diario" USING btree ("fecha");