ALTER TABLE "allowlist" ADD COLUMN "acesso" text DEFAULT 'autorizado' NOT NULL;--> statement-breakpoint
ALTER TABLE "allowlist" ADD COLUMN "usos_ia" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "allowlist" ADD COLUMN "ip_cadastro" text;