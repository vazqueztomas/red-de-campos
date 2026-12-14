CREATE TABLE "opiniones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"user_id" uuid,
	"puntaje" integer NOT NULL,
	"tipo" text NOT NULL,
	"mensaje" text,
	"contacto_ok" boolean DEFAULT false NOT NULL,
	"contacto" text,
	"pantalla" text,
	"version" text,
	"leida_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opiniones_client_id_unique" UNIQUE("client_id"),
	CONSTRAINT "opiniones_puntaje_check" CHECK ("opiniones"."puntaje" BETWEEN 1 AND 5)
);
--> statement-breakpoint
ALTER TABLE "opiniones" ADD CONSTRAINT "opiniones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "opiniones_created_idx" ON "opiniones" USING btree ("created_at");