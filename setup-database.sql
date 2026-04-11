-- Script para criar as tabelas básicas do SantosFinance
-- Execute este script no Adminer

-- Tabela de usuários
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(255) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabela de configurações
CREATE TABLE IF NOT EXISTS settings (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    key VARCHAR(255) NOT NULL,
    value TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, key)
);

-- Tabela de transações
CREATE TABLE IF NOT EXISTS transactions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    description VARCHAR(500) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    type VARCHAR(20) NOT NULL CHECK (type IN ('income', 'expense')),
    category VARCHAR(100),
    date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabela de categorias
CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    type VARCHAR(20) NOT NULL CHECK (type IN ('income', 'expense')),
    color VARCHAR(7) DEFAULT '#3B82F6',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, name, type)
);

-- Inserir usuário padrão para teste
INSERT INTO users (username, email, password_hash) 
VALUES ('admin', 'admin@santosfinance.com', '$2b$10$example_hash_here')
ON CONFLICT (username) DO NOTHING;

-- Inserir categorias padrão
INSERT INTO categories (user_id, name, type, color) VALUES
(1, 'Salário', 'income', '#10B981'),
(1, 'Freelance', 'income', '#10B981'),
(1, 'Investimentos', 'income', '#10B981'),
(1, 'Alimentação', 'expense', '#EF4444'),
(1, 'Transporte', 'expense', '#F59E0B'),
(1, 'Moradia', 'expense', '#8B5CF6'),
(1, 'Saúde', 'expense', '#EC4899'),
(1, 'Educação', 'expense', '#06B6D4'),
(1, 'Lazer', 'expense', '#84CC16'),
(1, 'Outros', 'expense', '#6B7280')
ON CONFLICT (user_id, name, type) DO NOTHING;
