CREATE TABLE "perfiles_profesionales" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"visible" boolean DEFAULT false NOT NULL,
	"tipo" text DEFAULT 'muestreador' NOT NULL,
	"especialidades" text[] DEFAULT '{}' NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"area1_id" uuid,
	"area2_ids" uuid[] DEFAULT '{}' NOT NULL,
	"moderated_hidden_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "perfiles_profesionales" ADD CONSTRAINT "perfiles_profesionales_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perfiles_profesionales" ADD CONSTRAINT "perfiles_profesionales_area1_id_admin_areas_id_fk" FOREIGN KEY ("area1_id") REFERENCES "public"."admin_areas"("id") ON DELETE set null ON UPDATE no action;