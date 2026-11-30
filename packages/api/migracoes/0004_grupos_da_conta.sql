CREATE TABLE "grupos_da_conta" (
	"telefone" text NOT NULL,
	"grupo_id" uuid NOT NULL,
	"membro_id" uuid,
	"saiu_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grupos_da_conta_telefone_grupo_id_pk" PRIMARY KEY("telefone","grupo_id")
);
--> statement-breakpoint
ALTER TABLE "grupos_da_conta" ADD CONSTRAINT "grupos_da_conta_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grupos_da_conta" ADD CONSTRAINT "grupos_da_conta_membro_id_membros_id_fk" FOREIGN KEY ("membro_id") REFERENCES "public"."membros"("id") ON DELETE set null ON UPDATE no action;