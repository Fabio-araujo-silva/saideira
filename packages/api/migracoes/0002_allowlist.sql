CREATE TABLE "allowlist" (
	"telefone" text PRIMARY KEY NOT NULL,
	"nome" text,
	"convidado_por" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"telefone" text NOT NULL,
	"token_hash" text NOT NULL,
	"user_agent" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"ultimo_uso_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contas_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "tentativas_conta" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ip" text NOT NULL,
	"sucesso" boolean NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "contas_telefone_idx" ON "contas" USING btree ("telefone");--> statement-breakpoint
CREATE INDEX "tentativas_conta_ip_idx" ON "tentativas_conta" USING btree ("ip","criado_em");