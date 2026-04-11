-- Script para corrigir a estrutura da tabela users
-- Execute este script no Adminer do CapRover

-- Primeiro, vamos verificar se a tabela users existe e sua estrutura atual
-- Se a tabela não existir, vamos criá-la com a estrutura correta
-- Se existir mas com estrutura incorreta, vamos corrigi-la

-- Verificar se a tabela users existe
DO $$
BEGIN
    -- Se a tabela users não existir, criar com a estrutura correta
    IF NOT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'users') THEN
        CREATE TABLE users (
            id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
            email VARCHAR UNIQUE NOT NULL,
            password VARCHAR, -- Para autenticação tradicional, null para Replit auth
            first_name VARCHAR,
            last_name VARCHAR,
            profile_image_url VARCHAR,
            is_email_verified BOOLEAN DEFAULT false,
            password_reset_token VARCHAR,
            password_reset_expires TIMESTAMP,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        );
    ELSE
        -- Se a tabela existe, vamos verificar e corrigir a estrutura
        -- Adicionar coluna password se não existir
        IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'password') THEN
            ALTER TABLE users ADD COLUMN password VARCHAR;
        END IF;
        
        -- Renomear password_hash para password se existir
        IF EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'password_hash') THEN
            -- Primeiro, copiar dados de password_hash para password
            UPDATE users SET password = password_hash WHERE password IS NULL;
            -- Depois, remover a coluna password_hash
            ALTER TABLE users DROP COLUMN password_hash;
        END IF;
        
        -- Adicionar outras colunas necessárias se não existirem
        IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'first_name') THEN
            ALTER TABLE users ADD COLUMN first_name VARCHAR;
        END IF;
        
        IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'last_name') THEN
            ALTER TABLE users ADD COLUMN last_name VARCHAR;
        END IF;
        
        IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'profile_image_url') THEN
            ALTER TABLE users ADD COLUMN profile_image_url VARCHAR;
        END IF;
        
        IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'is_email_verified') THEN
            ALTER TABLE users ADD COLUMN is_email_verified BOOLEAN DEFAULT false;
        END IF;
        
        IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'password_reset_token') THEN
            ALTER TABLE users ADD COLUMN password_reset_token VARCHAR;
        END IF;
        
        IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'password_reset_expires') THEN
            ALTER TABLE users ADD COLUMN password_reset_expires TIMESTAMP;
        END IF;
        
        IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'created_at') THEN
            ALTER TABLE users ADD COLUMN created_at TIMESTAMP DEFAULT NOW();
        END IF;
        
        IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'updated_at') THEN
            ALTER TABLE users ADD COLUMN updated_at TIMESTAMP DEFAULT NOW();
        END IF;
        
        -- Alterar o tipo da coluna id se necessário
        IF EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'id' AND data_type = 'integer') THEN
            -- Primeiro, criar uma nova coluna temporária
            ALTER TABLE users ADD COLUMN new_id VARCHAR DEFAULT gen_random_uuid();
            -- Atualizar a nova coluna com UUIDs
            UPDATE users SET new_id = gen_random_uuid();
            -- Remover a coluna antiga
            ALTER TABLE users DROP COLUMN id;
            -- Renomear a nova coluna
            ALTER TABLE users RENAME COLUMN new_id TO id;
            -- Definir como PRIMARY KEY
            ALTER TABLE users ADD PRIMARY KEY (id);
        END IF;
    END IF;
END $$;

-- Criar as outras tabelas necessárias se não existirem
CREATE TABLE IF NOT EXISTS categories (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#3B82F6',
    icon TEXT NOT NULL DEFAULT 'fas fa-tag'
);

CREATE TABLE IF NOT EXISTS bills (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    category_id VARCHAR REFERENCES categories(id),
    name TEXT NOT NULL,
    description TEXT,
    amount DECIMAL(10, 2) NOT NULL,
    due_day INTEGER NOT NULL,
    is_paid BOOLEAN DEFAULT false,
    is_recurring BOOLEAN DEFAULT true,
    is_installment BOOLEAN DEFAULT false,
    total_installments INTEGER,
    current_installment INTEGER,
    original_amount DECIMAL(10, 2),
    payment_date DATE,
    payment_method TEXT,
    payment_source TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS incomes (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    source TEXT NOT NULL,
    description TEXT NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    receipt_day INTEGER,
    is_recurring BOOLEAN DEFAULT true,
    date DATE,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    bill_id VARCHAR REFERENCES bills(id),
    income_id VARCHAR REFERENCES incomes(id),
    type TEXT NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    date DATE NOT NULL,
    month INTEGER NOT NULL,
    year INTEGER NOT NULL,
    is_paid BOOLEAN DEFAULT false,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL,
    is_read BOOLEAN DEFAULT false,
    related_id VARCHAR,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS goals (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    category_id VARCHAR REFERENCES categories(id),
    name TEXT NOT NULL,
    description TEXT,
    type TEXT NOT NULL,
    target_amount DECIMAL(10, 2) NOT NULL,
    current_amount DECIMAL(10, 2) DEFAULT 0,
    period TEXT NOT NULL,
    target_date DATE,
    is_active BOOLEAN DEFAULT true,
    color TEXT DEFAULT '#3B82F6',
    icon TEXT DEFAULT 'fas fa-bullseye',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS activity_logs (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id VARCHAR,
    message TEXT NOT NULL,
    metadata TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_settings (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    notifications JSONB DEFAULT '{
        "emailReminders": true,
        "pushNotifications": true,
        "weeklyReports": false,
        "billReminders": true,
        "overdueAlerts": true
    }',
    privacy JSONB DEFAULT '{
        "dataSharing": false,
        "analytics": true,
        "cookieConsent": true
    }',
    integrations JSONB DEFAULT '{
        "openaiApiKey": "",
        "sendgridApiKey": "",
        "webhookUrl": ""
    }',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Criar índices para melhor performance
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);
CREATE INDEX IF NOT EXISTS idx_bills_user_id ON bills(user_id);
CREATE INDEX IF NOT EXISTS idx_incomes_user_id ON incomes(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_goals_user_id ON goals(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user_id ON activity_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_user_settings_user_id ON user_settings(user_id);

-- Inserir usuário padrão para teste se não existir
INSERT INTO users (id, email, password, first_name, last_name, is_email_verified) 
VALUES ('default-user-id', 'teste@finanfamily.com', '$2b$10$example_hash_here', 'Usuário', 'Teste', true)
ON CONFLICT (email) DO NOTHING;