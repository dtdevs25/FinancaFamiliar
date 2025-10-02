-- Script para criar as tabelas faltantes no banco de dados
-- Execute este script no Adminer do CapRover ANTES de inserir os dados

-- Criar tabela bills (contas)
CREATE TABLE IF NOT EXISTS bills (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    category_id VARCHAR REFERENCES categories(id),
    name TEXT NOT NULL,
    description TEXT,
    amount DECIMAL(10,2) NOT NULL,
    due_day INTEGER NOT NULL,
    is_paid BOOLEAN DEFAULT false,
    is_recurring BOOLEAN DEFAULT true,
    is_installment BOOLEAN DEFAULT false,
    total_installments INTEGER,
    current_installment INTEGER,
    original_amount DECIMAL(10,2),
    payment_date DATE,
    payment_method TEXT,
    payment_source TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Criar tabela incomes (receitas)
CREATE TABLE IF NOT EXISTS incomes (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    source TEXT NOT NULL,
    description TEXT NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    receipt_day INTEGER,
    is_recurring BOOLEAN DEFAULT true,
    date DATE,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Criar tabela goals (metas)
CREATE TABLE IF NOT EXISTS goals (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    category_id VARCHAR REFERENCES categories(id),
    name TEXT NOT NULL,
    description TEXT,
    type TEXT NOT NULL,
    target_amount DECIMAL(10,2) NOT NULL,
    current_amount DECIMAL(10,2) DEFAULT 0,
    period TEXT NOT NULL,
    target_date DATE,
    is_active BOOLEAN DEFAULT true,
    color TEXT DEFAULT '#3B82F6',
    icon TEXT DEFAULT 'fas fa-bullseye',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Criar tabela notifications (notificações)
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

-- Criar tabela user_settings (configurações do usuário)
CREATE TABLE IF NOT EXISTS user_settings (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id),
    notifications JSONB DEFAULT '{"emailReminders": true, "pushNotifications": true, "weeklyReports": false, "billReminders": true, "overdueAlerts": true}',
    privacy JSONB DEFAULT '{"dataSharing": false, "analytics": true, "cookieConsent": true}',
    integrations JSONB DEFAULT '{"openaiApiKey": "", "sendgridApiKey": "", "webhookUrl": ""}',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Criar tabela activity_logs (logs de atividade)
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

-- Verificar se todas as tabelas foram criadas
SELECT 'Tabelas criadas com sucesso:' as info;
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;
