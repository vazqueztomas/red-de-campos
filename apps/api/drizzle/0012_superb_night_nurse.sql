CREATE TYPE "public"."visita_estado" AS ENUM('activa', 'oculta');--> statement-breakpoint
CREATE TABLE "visitas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campo_id" uuid NOT NULL,
	"lote_id" uuid,
	"author_id" uuid NOT NULL,
	"visitada_at" timestamp with time zone NOT NULL,
	"nota" text DEFAULT '' NOT NULL,
	"ubicacion" geography(Point,4326),
	"precision_m" integer,
	"foto_keys" text[] DEFAULT '{}' NOT NULL,
	"estado" "visita_estado" DEFAULT 'activa' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visitas" ADD CONSTRAINT "visitas_campo_id_campos_id_fk" FOREIGN KEY ("campo_id") REFERENCES "public"."campos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visitas" ADD CONSTRAINT "visitas_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visitas" ADD CONSTRAINT "visitas_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visitas_campo_visitada_idx" ON "visitas" USING btree ("campo_id","visitada_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "visitas_author_visitada_idx" ON "visitas" USING btree ("author_id","visitada_at" DESC NULLS LAST);