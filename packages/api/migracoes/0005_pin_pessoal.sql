ALTER TABLE "allowlist" ADD COLUMN "pin_hash" text;--> statement-breakpoint
ALTER TABLE "allowlist" ADD COLUMN "pin_travado_ate" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tentativas_conta" ADD COLUMN "telefone" text;--> statement-breakpoint
CREATE INDEX "tentativas_conta_telefone_idx" ON "tentativas_conta" USING btree ("telefone","criado_em");