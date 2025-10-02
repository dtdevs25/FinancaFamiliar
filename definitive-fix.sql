-- SOLUÇÃO DEFINITIVA PARA O SCHEMA
-- Execute este script no Adminer do CapRover

-- 1. Primeiro, vamos verificar a estrutura atual
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'users' 
ORDER BY ordinal_position;

-- 2. Se a coluna password não existir, criar
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'password') THEN
        ALTER TABLE users ADD COLUMN password VARCHAR(255);
    END IF;
END $$;

-- 3. Se existir password_hash, migrar os dados
UPDATE users SET password = password_hash WHERE password IS NULL AND password_hash IS NOT NULL;

-- 4. Remover password_hash se existir
ALTER TABLE users DROP COLUMN IF EXISTS password_hash;

-- 5. Adicionar todas as colunas necessárias
ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image_url VARCHAR(500);
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_email_verified BOOLEAN DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_token VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_expires TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

-- 6. Tornar username opcional (se necessário)
ALTER TABLE users ALTER COLUMN username DROP NOT NULL;

-- 7. Inserir usuário padrão se não existir
INSERT INTO users (id, username, email, password, first_name, last_name, is_email_verified) 
VALUES (999, 'admin', 'teste@finanfamily.com', '$2b$10$example_hash_here', 'Usuário', 'Teste', true)
ON CONFLICT (email) DO NOTHING;

-- 8. Verificar se tudo está correto
SELECT id, username, email, password, first_name, last_name, is_email_verified 
FROM users 
WHERE id = 999;

