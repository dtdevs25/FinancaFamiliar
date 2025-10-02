-- Script simples para executar no Adminer do CapRover
-- Execute este script no Adminer: adminer.manager.ehspro.com.br

-- 1. Primeiro, vamos adicionar a coluna password se não existir
ALTER TABLE users ADD COLUMN IF NOT EXISTS password VARCHAR;

-- 2. Se existir password_hash, copiar os dados para password
UPDATE users SET password = password_hash WHERE password IS NULL AND password_hash IS NOT NULL;

-- 3. Remover a coluna password_hash se existir
ALTER TABLE users DROP COLUMN IF EXISTS password_hash;

-- 4. Adicionar outras colunas necessárias
ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name VARCHAR;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name VARCHAR;
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image_url VARCHAR;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_email_verified BOOLEAN DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_token VARCHAR;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_expires TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

-- 5. Verificar se o usuário padrão existe, se não, criar
-- Usando ID numérico temporário (o Drizzle vai gerar UUIDs automaticamente)
INSERT INTO users (id, email, password, first_name, last_name, is_email_verified) 
VALUES (999, 'teste@finanfamily.com', '$2b$10$example_hash_here', 'Usuário', 'Teste', true)
ON CONFLICT (email) DO NOTHING;
