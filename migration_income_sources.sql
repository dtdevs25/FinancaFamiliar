-- Script de migração para adicionar Fontes de Renda
-- Execute este script no seu gerenciador de banco de dados (ex: Adminer, PgAdmin ou via CLI do CapRover)

-- 1. Criar a tabela income_sources se não existir
CREATE TABLE IF NOT EXISTS "income_sources" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
	"user_id" integer NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT '#10B981' NOT NULL,
	"is_active" boolean DEFAULT true,
	"created_at" timestamp DEFAULT now(),
    CONSTRAINT "income_sources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id")
);

-- 2. Adicionar coluna income_source_id na tabela incomes se não existir
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'incomes' AND column_name = 'income_source_id') THEN
        ALTER TABLE "incomes" ADD COLUMN "income_source_id" integer;
        ALTER TABLE "incomes" ADD CONSTRAINT "incomes_income_source_id_income_sources_id_fk" FOREIGN KEY ("income_source_id") REFERENCES "income_sources"("id");
    END IF;
END $$;
