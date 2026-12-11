ALTER TABLE "itens" DROP CONSTRAINT "itens_tipo_ck";--> statement-breakpoint
ALTER TABLE "itens" ADD CONSTRAINT "itens_tipo_ck" CHECK ("itens"."tipo" in ('consumo','couvert','desconto','taxa'));