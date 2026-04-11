-- Execute este script no seu banco de dados para atualizar a tabela 'bills'
-- com as novas colunas de controle de recorrência.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'recurring_start_date') THEN
        ALTER TABLE bills ADD COLUMN recurring_start_date DATE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'recurring_end_date') THEN
        ALTER TABLE bills ADD COLUMN recurring_end_date DATE;
    END IF;
END $$;
