-- Script para inserir dados de exemplo no banco de dados
-- Execute APÓS criar as tabelas com create-missing-tables.sql
-- Usuário Daniel tem ID = 1 (não é UUID)

-- Inserir categorias para o usuário Daniel (ID = 1)
INSERT INTO categories (id, user_id, name, color, icon) VALUES
(gen_random_uuid(), '1', 'Alimentação', '#EF4444', '🍽️'),
(gen_random_uuid(), '1', 'Transporte', '#3B82F6', '🚗'),
(gen_random_uuid(), '1', 'Moradia', '#10B981', '🏠'),
(gen_random_uuid(), '1', 'Saúde', '#F59E0B', '🏥'),
(gen_random_uuid(), '1', 'Educação', '#8B5CF6', '📚'),
(gen_random_uuid(), '1', 'Lazer', '#EC4899', '🎮'),
(gen_random_uuid(), '1', 'Salário', '#10B981', '💰'),
(gen_random_uuid(), '1', 'Freelance', '#06B6D4', '💼');

-- Obter IDs das categorias criadas para usar nas contas
SELECT 'IDs das categorias criadas:' as info;
SELECT id, name FROM categories WHERE user_id = '1' ORDER BY name;

-- Inserir contas (bills) para o usuário Daniel
-- NOTA: Substitua os IDs das categorias pelos valores reais obtidos acima
INSERT INTO bills (id, user_id, category_id, name, description, amount, due_day, is_recurring) VALUES
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Alimentação'), 'Supermercado', 'Compras do mês', 450.00, 15, true),
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Transporte'), 'Combustível', 'Gasolina do carro', 200.00, 10, true),
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Moradia'), 'Aluguel', 'Aluguel do apartamento', 1200.00, 5, true),
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Saúde'), 'Plano de Saúde', 'Unimed', 180.00, 20, true),
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Educação'), 'Curso Online', 'Curso de programação', 150.00, 25, false),
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Lazer'), 'Netflix', 'Streaming', 25.90, 12, true),
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Alimentação'), 'Restaurante', 'Jantar com família', 80.00, 8, false),
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Transporte'), 'Uber', 'Corridas do mês', 120.00, 30, true);

-- Inserir receitas (incomes) para o usuário Daniel
INSERT INTO incomes (id, user_id, source, description, amount, receipt_day, is_recurring) VALUES
(gen_random_uuid(), '1', 'Salário', 'Salário mensal', 5000.00, 5, true),
(gen_random_uuid(), '1', 'Freelance', 'Projeto de desenvolvimento', 1200.00, 15, false),
(gen_random_uuid(), '1', 'Investimentos', 'Dividendos', 150.00, 10, true),
(gen_random_uuid(), '1', 'Freelance', 'Consultoria', 800.00, 20, false);

-- Inserir metas (goals) para o usuário Daniel
INSERT INTO goals (id, user_id, category_id, name, description, type, target_amount, period, target_date, color, icon) VALUES
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Moradia'), 'Reserva de Emergência', 'Criar reserva de 6 meses de gastos', 'savings', 15000.00, 'monthly', '2025-12-31', '#10B981', '💰'),
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Educação'), 'Curso de Especialização', 'Investir em curso de especialização', 'expense', 2000.00, 'monthly', '2025-06-30', '#8B5CF6', '📚'),
(gen_random_uuid(), '1', (SELECT id FROM categories WHERE user_id = '1' AND name = 'Lazer'), 'Viagem de Férias', 'Economizar para viagem', 'savings', 5000.00, 'monthly', '2025-07-31', '#EC4899', '✈️');

-- Inserir notificações para o usuário Daniel
INSERT INTO notifications (id, user_id, title, message, type) VALUES
(gen_random_uuid(), '1', 'Conta Próxima do Vencimento', 'Supermercado vence em 3 dias', 'warning'),
(gen_random_uuid(), '1', 'Meta Atingida!', 'Você atingiu 50% da sua meta de reserva de emergência', 'success'),
(gen_random_uuid(), '1', 'Receita Recebida', 'Freelance de R$ 1.200,00 foi creditado', 'info');

-- Inserir configurações do usuário
INSERT INTO user_settings (id, user_id, notifications, privacy, integrations) VALUES
(gen_random_uuid(), '1', 
 '{"emailReminders": true, "pushNotifications": true, "weeklyReports": false, "billReminders": true, "overdueAlerts": true}'::jsonb,
 '{"dataSharing": false, "analytics": true, "cookieConsent": true}'::jsonb,
 '{"openaiApiKey": "", "sendgridApiKey": "", "webhookUrl": ""}'::jsonb
);

-- Verificar os dados inseridos
SELECT 'Categories' as table_name, COUNT(*) as count FROM categories WHERE user_id = '1'
UNION ALL
SELECT 'Bills', COUNT(*) FROM bills WHERE user_id = '1'
UNION ALL
SELECT 'Incomes', COUNT(*) FROM incomes WHERE user_id = '1'
UNION ALL
SELECT 'Goals', COUNT(*) FROM goals WHERE user_id = '1'
UNION ALL
SELECT 'Notifications', COUNT(*) FROM notifications WHERE user_id = '1'
UNION ALL
SELECT 'User Settings', COUNT(*) FROM user_settings WHERE user_id = '1';
