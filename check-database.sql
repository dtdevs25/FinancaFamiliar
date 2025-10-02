-- Script corrigido para inserir dados de exemplo no banco de dados
-- Execute este script no Adminer do CapRover para popular o dashboard

-- PRIMEIRO: Verificar se as tabelas existem e obter o ID correto do usuário Daniel
SELECT 'Verificando tabelas existentes:' as info;
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;

-- Verificar o ID correto do usuário Daniel
SELECT 'ID do usuário Daniel:' as info;
SELECT id, email, first_name, last_name FROM users WHERE email = 'daniel-ehs@outlook.com';

-- Se não encontrar, vamos usar o ID 1 (que foi criado no create-users.sql)
SELECT 'Usando ID 1 como fallback:' as info;
SELECT id, email, first_name, last_name FROM users WHERE id = '1';
