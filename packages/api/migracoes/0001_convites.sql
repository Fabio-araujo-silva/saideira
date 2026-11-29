ALTER TABLE "grupos" ADD COLUMN "pin_cifrado" text;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "codigo" text;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "pin_hash" text;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "pin_cifrado" text;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "convidados_marcam" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "travado_ate" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "role_id" uuid;--> statement-breakpoint
ALTER TABLE "tentativas_pin" ADD COLUMN "role_id" uuid;--> statement-breakpoint
CREATE INDEX "tentativas_role_idx" ON "tentativas_pin" USING btree ("role_id","criado_em");--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_codigo_unique" UNIQUE("codigo");