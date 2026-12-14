CREATE TABLE "pronostico_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ruta_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"km" double precision NOT NULL,
	"minutos" double precision NOT NULL,
	"fuente" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
