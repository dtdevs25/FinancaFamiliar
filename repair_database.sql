-- Script de Reparo do Banco de Dados (PostgreSQL)
-- Execute este script no Adminer do CapRover ou via psql

BEGIN;

-- 1. Corrigir tabela transactions
-- O erro "column income_id does not exist" e "column month does not exist" indica que faltam campos aqui.
DO $$ 
BEGIN 
    -- Adicionar income_id
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'income_id') THEN
        ALTER TABLE transactions ADD COLUMN income_id INTEGER REFERENCES incomes(id);
    END IF;

    -- Adicionar bill_id se não existir
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'bill_id') THEN
        ALTER TABLE transactions ADD COLUMN bill_id INTEGER REFERENCES bills(id);
    END IF;

    -- Adicionar month
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'month') THEN
        ALTER TABLE transactions ADD COLUMN month INTEGER DEFAULT EXTRACT(MONTH FROM CURRENT_DATE);
    END IF;

    -- Adicionar year
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'year') THEN
        ALTER TABLE transactions ADD COLUMN year INTEGER DEFAULT EXTRACT(YEAR FROM CURRENT_DATE);
    END IF;

    -- Adicionar is_paid
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'is_paid') THEN
        ALTER TABLE transactions ADD COLUMN is_paid BOOLEAN DEFAULT false;
    END IF;
END $$;

-- 2. Corrigir tabela bills
DO $$ 
BEGIN 
    -- Adicionar due_day
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'due_day') THEN
        ALTER TABLE bills ADD COLUMN due_day INTEGER DEFAULT 1;
    END IF;

    -- Adicionar is_paid
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'is_paid') THEN
        ALTER TABLE bills ADD COLUMN is_paid BOOLEAN DEFAULT false;
    END IF;

    -- Adicionar is_recurring
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'is_recurring') THEN
        ALTER TABLE bills ADD COLUMN is_recurring BOOLEAN DEFAULT true;
    END IF;

    -- Campos de parcelas
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'is_installment') THEN
        ALTER TABLE bills ADD COLUMN is_installment BOOLEAN DEFAULT false;
    END IF;

    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'total_installments') THEN
        ALTER TABLE bills ADD COLUMN total_installments INTEGER;
    END IF;

    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'current_installment') THEN
        ALTER TABLE bills ADD COLUMN current_installment INTEGER;
    END IF;

    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'original_amount') THEN
        ALTER TABLE bills ADD COLUMN original_amount DECIMAL(10, 2);
    END IF;

    -- Campos de pagamento
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'payment_date') THEN
        ALTER TABLE bills ADD COLUMN payment_date DATE;
    END IF;

    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'payment_method') THEN
        ALTER TABLE bills ADD COLUMN payment_method TEXT;
    END IF;

    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'bills' AND column_name = 'payment_source') THEN
        ALTER TABLE bills ADD COLUMN payment_source TEXT;
    END IF;
END $$;

-- 3. Corrigir tabela incomes
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'incomes' AND column_name = 'receipt_day') THEN
        ALTER TABLE incomes ADD COLUMN receipt_day INTEGER;
    END IF;

    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'incomes' AND column_name = 'is_recurring') THEN
        ALTER TABLE incomes ADD COLUMN is_recurring BOOLEAN DEFAULT true;
    END IF;

    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'incomes' AND column_name = 'date') THEN
        ALTER TABLE incomes ADD COLUMN date DATE;
    END IF;
END $$;

-- 4. Corrigir tabela users (Garantir campos de autenticação)
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'password') THEN
        ALTER TABLE users ADD COLUMN password VARCHAR;
    END IF;
    
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'is_email_verified') THEN
        ALTER TABLE users ADD COLUMN is_email_verified BOOLEAN DEFAULT false;
    END IF;
END $$;

-- 5. Garantir outras tabelas existam (Create IF NOT EXISTS já lida com isso, mas vamos garantir estrutura básica)
CREATE TABLE IF NOT EXISTS activity_logs (
  id INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER,
  message TEXT NOT NULL,
  metadata TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_settings (
  id INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  notifications JSONB DEFAULT '{"emailReminders": true, "pushNotifications": true, "weeklyReports": false, "billReminders": true, "overdueAlerts": true}',
  privacy JSONB DEFAULT '{"dataSharing": false, "analytics": true, "cookieConsent": true}',
  integrations JSONB DEFAULT '{"openaiApiKey": "", "sendgridApiKey": "", "webhookUrl": ""}',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

COMMIT;
