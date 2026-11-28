CREATE TABLE "atividades" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"grupo_id" uuid NOT NULL,
	"membro_id" uuid,
	"tipo" text NOT NULL,
	"dados" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cobrancas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grupo_id" uuid NOT NULL,
	"devedor_id" uuid NOT NULL,
	"credor_id" uuid NOT NULL,
	"valor_centavos" integer NOT NULL,
	"pago_centavos" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL,
	"metodo" text NOT NULL,
	"role_id" uuid,
	"composicao" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mp_payment_id" text,
	"mp_ticket_url" text,
	"pix_copia_e_cola" text,
	"pix_qr_base64" text,
	"idempotencia" text NOT NULL,
	"expira_em" timestamp with time zone,
	"substituida_por" uuid,
	"desatualizada" boolean DEFAULT false NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"paga_em" timestamp with time zone,
	"encerrada_em" timestamp with time zone,
	"ultimo_lembrete_em" timestamp with time zone,
	CONSTRAINT "cobrancas_idempotencia_unique" UNIQUE("idempotencia"),
	CONSTRAINT "cobrancas_valor_ck" CHECK ("cobrancas"."valor_centavos" > 0),
	CONSTRAINT "cobrancas_partes_ck" CHECK ("cobrancas"."devedor_id" <> "cobrancas"."credor_id"),
	CONSTRAINT "cobrancas_status_ck" CHECK ("cobrancas"."status" in ('pendente','paga','cancelada','substituida','expirada'))
);
--> statement-breakpoint
CREATE TABLE "comandas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role_id" uuid NOT NULL,
	"imagem" "bytea" NOT NULL,
	"tipo_midia" text NOT NULL,
	"status" text DEFAULT 'processando' NOT NULL,
	"leitura" jsonb,
	"erro" text,
	"modelo" text,
	"uso" jsonb,
	"enviada_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"lida_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "contas_mercado_pago" (
	"membro_id" uuid PRIMARY KEY NOT NULL,
	"mp_user_id" text,
	"access_token_cifrado" text NOT NULL,
	"refresh_token_cifrado" text,
	"expira_em" timestamp with time zone,
	"origem" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "envios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grupo_id" uuid NOT NULL,
	"role_id" uuid,
	"membro_id" uuid NOT NULL,
	"cobranca_id" uuid,
	"tipo" text NOT NULL,
	"texto" text NOT NULL,
	"detalhe" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"token_publico" text NOT NULL,
	"enviado_em" timestamp with time zone,
	"visto_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "envios_token_publico_unique" UNIQUE("token_publico")
);
--> statement-breakpoint
CREATE TABLE "estados_oauth" (
	"estado" text PRIMARY KEY NOT NULL,
	"membro_id" uuid NOT NULL,
	"verificador" text NOT NULL,
	"voltar_para" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eventos_mercado_pago" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tipo" text,
	"data_id" text,
	"corpo" jsonb NOT NULL,
	"assinatura_ok" boolean NOT NULL,
	"processado_em" timestamp with time zone,
	"erro" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "grupos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"nome" text NOT NULL,
	"pin_hash" text NOT NULL,
	"config" jsonb NOT NULL,
	"travado_ate" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grupos_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "itens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role_id" uuid NOT NULL,
	"comanda_id" uuid,
	"descricao" text NOT NULL,
	"quantidade" numeric(12, 3) DEFAULT 1 NOT NULL,
	"valor_unitario_centavos" integer,
	"total_centavos" integer NOT NULL,
	"tipo" text DEFAULT 'consumo' NOT NULL,
	"incide_servico" boolean,
	"porcoes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sugerido_por_ia" boolean DEFAULT false NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "itens_tipo_ck" CHECK ("itens"."tipo" in ('consumo','couvert','desconto')),
	CONSTRAINT "itens_quantidade_ck" CHECK ("itens"."quantidade" > 0)
);
--> statement-breakpoint
CREATE TABLE "lancamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grupo_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"devedor_id" uuid NOT NULL,
	"credor_id" uuid NOT NULL,
	"valor_centavos" integer NOT NULL,
	"role_id" uuid,
	"cobranca_id" uuid,
	"estorna_id" uuid,
	"meio" text,
	"descricao" text,
	"operacao_id" uuid,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lancamentos_partes_ck" CHECK ("lancamentos"."devedor_id" <> "lancamentos"."credor_id"),
	CONSTRAINT "lancamentos_valor_ck" CHECK ("lancamentos"."valor_centavos" <> 0),
	CONSTRAINT "lancamentos_sinal_ck" CHECK ("lancamentos"."tipo" in ('ajuste','simplificacao') or "lancamentos"."valor_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "membros" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grupo_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"telefone" text,
	"chave_pix" text,
	"tipo_chave_pix" text,
	"nome_pix" text,
	"email" text,
	"cor" integer DEFAULT 30 NOT NULL,
	"emoji" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"removido_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "role_participantes" (
	"role_id" uuid NOT NULL,
	"membro_id" uuid NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"pagou_direto" boolean DEFAULT false NOT NULL,
	"adicionado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_participantes_role_id_membro_id_pk" PRIMARY KEY("role_id","membro_id")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grupo_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"local" text,
	"data" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'aberto' NOT NULL,
	"modo_pagamento" text DEFAULT 'um_paga' NOT NULL,
	"pagador_id" uuid,
	"metodo_cobranca" text DEFAULT 'mercadopago' NOT NULL,
	"config_divisao" jsonb NOT NULL,
	"impresso" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"fechado_em" timestamp with time zone,
	"fechado_por" uuid,
	CONSTRAINT "roles_status_ck" CHECK ("roles"."status" in ('aberto','fechado','cancelado'))
);
--> statement-breakpoint
CREATE TABLE "sessoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grupo_id" uuid NOT NULL,
	"membro_id" uuid,
	"token_hash" text NOT NULL,
	"user_agent" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"ultimo_uso_em" timestamp with time zone DEFAULT now() NOT NULL,
	"revogada_em" timestamp with time zone,
	CONSTRAINT "sessoes_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "tentativas_pin" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"grupo_id" uuid NOT NULL,
	"ip" text,
	"sucesso" boolean NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "atividades" ADD CONSTRAINT "atividades_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atividades" ADD CONSTRAINT "atividades_membro_id_membros_id_fk" FOREIGN KEY ("membro_id") REFERENCES "public"."membros"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobrancas" ADD CONSTRAINT "cobrancas_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobrancas" ADD CONSTRAINT "cobrancas_devedor_id_membros_id_fk" FOREIGN KEY ("devedor_id") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobrancas" ADD CONSTRAINT "cobrancas_credor_id_membros_id_fk" FOREIGN KEY ("credor_id") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobrancas" ADD CONSTRAINT "cobrancas_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobrancas" ADD CONSTRAINT "cobrancas_criado_por_membros_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comandas" ADD CONSTRAINT "comandas_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comandas" ADD CONSTRAINT "comandas_enviada_por_membros_id_fk" FOREIGN KEY ("enviada_por") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contas_mercado_pago" ADD CONSTRAINT "contas_mercado_pago_membro_id_membros_id_fk" FOREIGN KEY ("membro_id") REFERENCES "public"."membros"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "envios" ADD CONSTRAINT "envios_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "envios" ADD CONSTRAINT "envios_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "envios" ADD CONSTRAINT "envios_membro_id_membros_id_fk" FOREIGN KEY ("membro_id") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "envios" ADD CONSTRAINT "envios_cobranca_id_cobrancas_id_fk" FOREIGN KEY ("cobranca_id") REFERENCES "public"."cobrancas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estados_oauth" ADD CONSTRAINT "estados_oauth_membro_id_membros_id_fk" FOREIGN KEY ("membro_id") REFERENCES "public"."membros"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "itens" ADD CONSTRAINT "itens_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "itens" ADD CONSTRAINT "itens_comanda_id_comandas_id_fk" FOREIGN KEY ("comanda_id") REFERENCES "public"."comandas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamentos" ADD CONSTRAINT "lancamentos_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamentos" ADD CONSTRAINT "lancamentos_devedor_id_membros_id_fk" FOREIGN KEY ("devedor_id") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamentos" ADD CONSTRAINT "lancamentos_credor_id_membros_id_fk" FOREIGN KEY ("credor_id") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamentos" ADD CONSTRAINT "lancamentos_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamentos" ADD CONSTRAINT "lancamentos_criado_por_membros_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membros" ADD CONSTRAINT "membros_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_participantes" ADD CONSTRAINT "role_participantes_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_participantes" ADD CONSTRAINT "role_participantes_membro_id_membros_id_fk" FOREIGN KEY ("membro_id") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_pagador_id_membros_id_fk" FOREIGN KEY ("pagador_id") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_criado_por_membros_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_fechado_por_membros_id_fk" FOREIGN KEY ("fechado_por") REFERENCES "public"."membros"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_membro_id_membros_id_fk" FOREIGN KEY ("membro_id") REFERENCES "public"."membros"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tentativas_pin" ADD CONSTRAINT "tentativas_pin_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "atividades_grupo_idx" ON "atividades" USING btree ("grupo_id","criado_em");--> statement-breakpoint
CREATE INDEX "cobrancas_grupo_status_idx" ON "cobrancas" USING btree ("grupo_id","status");--> statement-breakpoint
CREATE INDEX "cobrancas_par_idx" ON "cobrancas" USING btree ("grupo_id","devedor_id","credor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cobrancas_mp_uq" ON "cobrancas" USING btree ("mp_payment_id") WHERE "cobrancas"."mp_payment_id" is not null;--> statement-breakpoint
CREATE INDEX "comandas_role_idx" ON "comandas" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX "envios_role_idx" ON "envios" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX "envios_membro_idx" ON "envios" USING btree ("membro_id");--> statement-breakpoint
CREATE INDEX "eventos_mp_data_idx" ON "eventos_mercado_pago" USING btree ("data_id");--> statement-breakpoint
CREATE INDEX "itens_role_idx" ON "itens" USING btree ("role_id","ordem");--> statement-breakpoint
CREATE INDEX "lancamentos_grupo_idx" ON "lancamentos" USING btree ("grupo_id","criado_em");--> statement-breakpoint
CREATE INDEX "lancamentos_par_idx" ON "lancamentos" USING btree ("grupo_id","devedor_id","credor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lancamentos_estorno_uq" ON "lancamentos" USING btree ("estorna_id") WHERE "lancamentos"."estorna_id" is not null;--> statement-breakpoint
CREATE INDEX "membros_grupo_idx" ON "membros" USING btree ("grupo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "membros_grupo_telefone_uq" ON "membros" USING btree ("grupo_id","telefone") WHERE "membros"."telefone" is not null and "membros"."ativo";--> statement-breakpoint
CREATE INDEX "roles_grupo_data_idx" ON "roles" USING btree ("grupo_id","data");--> statement-breakpoint
CREATE INDEX "sessoes_grupo_idx" ON "sessoes" USING btree ("grupo_id");--> statement-breakpoint
CREATE INDEX "tentativas_grupo_idx" ON "tentativas_pin" USING btree ("grupo_id","criado_em");