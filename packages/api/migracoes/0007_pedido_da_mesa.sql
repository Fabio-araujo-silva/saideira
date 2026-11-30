CREATE TABLE "cardapios" (
	"role_id" uuid PRIMARY KEY NOT NULL,
	"itens" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"modelo" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rodadas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"status" text DEFAULT 'aberta' NOT NULL,
	"escolhas" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pedido" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"fechada_em" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "cardapios" ADD CONSTRAINT "cardapios_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rodadas" ADD CONSTRAINT "rodadas_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rodadas_role_numero_uq" ON "rodadas" USING btree ("role_id","numero");