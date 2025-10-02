-- Script para inserir dados de exemplo no banco de dados
-- Execute este script no Adminer do CapRover para popular o dashboard

-- Primeiro, vamos verificar se o usuário Daniel existe
-- Se não existir, vamos usar o ID 1 (que foi criado no create-users.sql)

-- Inserir categorias para o usuário Daniel (ID = 1)
INSERT INTO categories (id, user_id, name, color, icon, created_at, updated_at) VALUES
('cat-1', '1', 'Alimentação', '#EF4444', '🍽️', NOW(), NOW()),
('cat-2', '1', 'Transporte', '#3B82F6', '🚗', NOW(), NOW()),
('cat-3', '1', 'Moradia', '#10B981', '🏠', NOW(), NOW()),
('cat-4', '1', 'Saúde', '#F59E0B', '🏥', NOW(), NOW()),
('cat-5', '1', 'Educação', '#8B5CF6', '📚', NOW(), NOW()),
('cat-6', '1', 'Lazer', '#EC4899', '🎮', NOW(), NOW()),
('cat-7', '1', 'Salário', '#10B981', '💰', NOW(), NOW()),
('cat-8', '1', 'Freelance', '#06B6D4', '💼', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- Inserir contas (bills) para o usuário Daniel
INSERT INTO bills (id, user_id, category_id, name, description, amount, due_day, is_recurring, created_at, updated_at) VALUES
('bill-1', '1', 'cat-1', 'Supermercado', 'Compras do mês', 450.00, 15, true, NOW(), NOW()),
('bill-2', '1', 'cat-2', 'Combustível', 'Gasolina do carro', 200.00, 10, true, NOW(), NOW()),
('bill-3', '1', 'cat-3', 'Aluguel', 'Aluguel do apartamento', 1200.00, 5, true, NOW(), NOW()),
('bill-4', '1', 'cat-4', 'Plano de Saúde', 'Unimed', 180.00, 20, true, NOW(), NOW()),
('bill-5', '1', 'cat-5', 'Curso Online', 'Curso de programação', 150.00, 25, false, NOW(), NOW()),
('bill-6', '1', 'cat-6', 'Netflix', 'Streaming', 25.90, 12, true, NOW(), NOW()),
('bill-7', '1', 'cat-1', 'Restaurante', 'Jantar com família', 80.00, 8, false, NOW(), NOW()),
('bill-8', '1', 'cat-2', 'Uber', 'Corridas do mês', 120.00, 30, true, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- Inserir receitas (incomes) para o usuário Daniel
INSERT INTO incomes (id, user_id, source, description, amount, receipt_day, is_recurring, date, created_at, updated_at) VALUES
('inc-1', '1', 'Salário', 'Salário mensal', 5000.00, 5, true, NOW(), NOW(), NOW()),
('inc-2', '1', 'Freelance', 'Projeto de desenvolvimento', 1200.00, 15, false, NOW(), NOW(), NOW()),
('inc-3', '1', 'Investimentos', 'Dividendos', 150.00, 10, true, NOW(), NOW(), NOW()),
('inc-4', '1', 'Freelance', 'Consultoria', 800.00, 20, false, NOW(), NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- Inserir transações para o usuário Daniel
INSERT INTO transactions (id, user_id, description, amount, type, category, date, created_at, updated_at) VALUES
('trans-1', '1', 'Supermercado Extra', 450.00, 'expense', 'Alimentação', CURRENT_DATE - INTERVAL '5 days', NOW(), NOW()),
('trans-2', '1', 'Salário Janeiro', 5000.00, 'income', 'Salário', CURRENT_DATE - INTERVAL '3 days', NOW(), NOW()),
('trans-3', '1', 'Posto Shell', 200.00, 'expense', 'Transporte', CURRENT_DATE - INTERVAL '2 days', NOW(), NOW()),
('trans-4', '1', 'Aluguel', 1200.00, 'expense', 'Moradia', CURRENT_DATE - INTERVAL '1 day', NOW(), NOW()),
('trans-5', '1', 'Freelance Projeto', 1200.00, 'income', 'Freelance', CURRENT_DATE, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- Inserir metas (goals) para o usuário Daniel
INSERT INTO goals (id, user_id, category_id, name, description, type, target_amount, period, target_date, color, icon, created_at, updated_at) VALUES
('goal-1', '1', 'cat-3', 'Reserva de Emergência', 'Criar reserva de 6 meses de gastos', 'savings', 15000.00, 'monthly', '2025-12-31', '#10B981', '💰', NOW(), NOW()),
('goal-2', '1', 'cat-5', 'Curso de Especialização', 'Investir em curso de especialização', 'expense', 2000.00, 'monthly', '2025-06-30', '#8B5CF6', '📚', NOW(), NOW()),
('goal-3', '1', 'cat-6', 'Viagem de Férias', 'Economizar para viagem', 'savings', 5000.00, 'monthly', '2025-07-31', '#EC4899', '✈️', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- Inserir notificações para o usuário Daniel
INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at, updated_at) VALUES
('notif-1', '1', 'Conta Próxima do Vencimento', 'Supermercado vence em 3 dias', 'bill_reminder', false, NOW(), NOW()),
('notif-2', '1', 'Meta Atingida!', 'Você atingiu 50% da sua meta de reserva de emergência', 'goal_achievement', false, NOW(), NOW()),
('notif-3', '1', 'Receita Recebida', 'Freelance de R$ 1.200,00 foi creditado', 'income_received', true, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- Inserir configurações do usuário
INSERT INTO user_settings (id, user_id, currency, language, notifications_enabled, theme, created_at, updated_at) VALUES
('settings-1', '1', 'BRL', 'pt-BR', true, 'light', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- Verificar os dados inseridos
SELECT 'Categories' as table_name, COUNT(*) as count FROM categories WHERE user_id = '1'
UNION ALL
SELECT 'Bills', COUNT(*) FROM bills WHERE user_id = '1'
UNION ALL
SELECT 'Incomes', COUNT(*) FROM incomes WHERE user_id = '1'
UNION ALL
SELECT 'Transactions', COUNT(*) FROM transactions WHERE user_id = '1'
UNION ALL
SELECT 'Goals', COUNT(*) FROM goals WHERE user_id = '1'
UNION ALL
SELECT 'Notifications', COUNT(*) FROM notifications WHERE user_id = '1'
UNION ALL
SELECT 'User Settings', COUNT(*) FROM user_settings WHERE user_id = '1';
