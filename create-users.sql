-- Script para criar usuários diretamente no banco
-- Execute este script no Adminer do CapRover

-- Primeiro, vamos limpar a tabela users (CUIDADO: isso apaga todos os usuários existentes)
DELETE FROM users;

-- Resetar a sequência do ID se necessário
-- ALTER SEQUENCE users_id_seq RESTART WITH 1;

-- Criar usuário Daniel
INSERT INTO users (
    id, 
    username, 
    email, 
    password, 
    first_name, 
    last_name, 
    is_email_verified,
    created_at,
    updated_at
) VALUES (
    1,
    'daniel',
    'daniel-ehs@outlook.com',
    '$2b$10$YtCWefzMGfxfD9rMgNsy6.apNeBGaOSrGmzwGjbgeU.1YFxF2PSS2', -- Hash da senha D@nkelS2
    'Daniel',
    'Santos',
    true,
    NOW(),
    NOW()
);

-- Criar usuário Kelly
INSERT INTO users (
    id, 
    username, 
    email, 
    password, 
    first_name, 
    last_name, 
    is_email_verified,
    created_at,
    updated_at
) VALUES (
    2,
    'kelly',
    'kellycorreia_rh@hotmail.com',
    '$2b$10$YtCWefzMGfxfD9rMgNsy6.apNeBGaOSrGmzwGjbgeU.1YFxF2PSS2', -- Hash da senha D@nkelS2
    'Kelly',
    'Correia',
    true,
    NOW(),
    NOW()
);

-- Verificar se os usuários foram criados
SELECT id, username, email, first_name, last_name, is_email_verified 
FROM users 
ORDER BY id;
