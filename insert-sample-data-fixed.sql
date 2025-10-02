-- Script corrigido para inserir dados de exemplo no banco de dados
-- Execute este script no Adminer do CapRover para popular o dashboard

-- PRIMEIRO: Execute o check-database.sql para verificar tabelas e ID do usuário
-- Depois execute este script com o ID correto

-- Substitua 'USER_ID_AQUI' pelo ID real do usuário Daniel (obtido do check-database.sql)
-- Exemplo: se o ID for '550e8400-e29b-41d4-a716-446655440000', use esse valor

-- Inserir categorias para o usuário Daniel
INSERT INTO categories (id, user_id, name, color, icon) VALUES
(gen_random_uuid(), 'USER_ID_AQUI', 'Alimentação', '#EF4444', '🍽️'),
(gen_random_uuid(), 'USER_ID_AQUI', 'Transporte', '#3B82F6', '🚗'),
(gen_random_uuid(), 'USER_ID_AQUI', 'Moradia', '#10B981', '🏠'),
(gen_random_uuid(), 'USER_ID_AQUI', 'Saúde', '#F59E0B', '🏥'),
(gen_random_uuid(), 'USER_ID_AQUI', 'Educação', '#8B5CF6', '📚'),
(gen_random_uuid(), 'USER_ID_AQUI', 'Lazer', '#EC4899', '🎮'),
(gen_random_uuid(), 'USER_ID_AQUI', 'Salário', '#10B981', '💰'),
(gen_random_uuid(), 'USER_ID_AQUI', 'Freelance', '#06B6D4', '💼');

-- Obter IDs das categorias criadas para usar nas contas
-- Execute este SELECT para obter os IDs das categorias:
SELECT 'IDs das categorias criadas:' as info;
SELECT id, name FROM categories WHERE user_id = 'USER_ID_AQUI' ORDER BY name;

-- Inserir contas (bills) para o usuário Daniel
-- NOTA: Substitua 'CATEGORY_ID_AQUI' pelos IDs reais das categorias obtidos acima
INSERT INTO bills (id, user_id, category_id, name, description, amount, due_day, is_recurring) VALUES
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Supermercado', 'Compras do mês', 450.00, 15, true),
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Combustível', 'Gasolina do carro', 200.00, 10, true),
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Aluguel', 'Aluguel do apartamento', 1200.00, 5, true),
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Plano de Saúde', 'Unimed', 180.00, 20, true),
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Curso Online', 'Curso de programação', 150.00, 25, false),
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Netflix', 'Streaming', 25.90, 12, true),
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Restaurante', 'Jantar com família', 80.00, 8, false),
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Uber', 'Corridas do mês', 120.00, 30, true);

-- Inserir receitas (incomes) para o usuário Daniel
INSERT INTO incomes (id, user_id, source, description, amount, receipt_day, is_recurring) VALUES
(gen_random_uuid(), 'USER_ID_AQUI', 'Salário', 'Salário mensal', 5000.00, 5, true),
(gen_random_uuid(), 'USER_ID_AQUI', 'Freelance', 'Projeto de desenvolvimento', 1200.00, 15, false),
(gen_random_uuid(), 'USER_ID_AQUI', 'Investimentos', 'Dividendos', 150.00, 10, true),
(gen_random_uuid(), 'USER_ID_AQUI', 'Freelance', 'Consultoria', 800.00, 20, false);

-- Inserir metas (goals) para o usuário Daniel
INSERT INTO goals (id, user_id, category_id, name, description, type, target_amount, period, target_date, color, icon) VALUES
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Reserva de Emergência', 'Criar reserva de 6 meses de gastos', 'savings', 15000.00, 'monthly', '2025-12-31', '#10B981', '💰'),
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Curso de Especialização', 'Investir em curso de especialização', 'expense', 2000.00, 'monthly', '2025-06-30', '#8B5CF6', '📚'),
(gen_random_uuid(), 'USER_ID_AQUI', 'CATEGORY_ID_AQUI', 'Viagem de Férias', 'Economizar para viagem', 'savings', 5000.00, 'monthly', '2025-07-31', '#EC4899', '✈️');

-- Inserir notificações para o usuário Daniel
INSERT INTO notifications (id, user_id, title, message, type) VALUES
(gen_random_uuid(), 'USER_ID_AQUI', 'Conta Próxima do Vencimento', 'Supermercado vence em 3 dias', 'warning'),
(gen_random_uuid(), 'USER_ID_AQUI', 'Meta Atingida!', 'Você atingiu 50% da sua meta de reserva de emergência', 'success'),
(gen_random_uuid(), 'USER_ID_AQUI', 'Receita Recebida', 'Freelance de R$ 1.200,00 foi creditado', 'info');

-- Inserir configurações do usuário
INSERT INTO user_settings (id, user_id, notifications, privacy, integrations) VALUES
(gen_random_uuid(), 'USER_ID_AQUI', 
 '{"emailReminders": true, "pushNotifications": true, "weeklyReports": false, "billReminders": true, "overdueAlerts": true}'::jsonb,
 '{"dataSharing": false, "analytics": true, "cookieConsent": true}'::jsonb,
 '{"openaiApiKey": "", "sendgridApiKey": "", "webhookUrl": ""}'::jsonb
);

-- Verificar os dados inseridos
SELECT 'Categories' as table_name, COUNT(*) as count FROM categories WHERE user_id = 'USER_ID_AQUI'
UNION ALL
SELECT 'Bills', COUNT(*) FROM bills WHERE user_id = 'USER_ID_AQUI'
UNION ALL
SELECT 'Incomes', COUNT(*) FROM incomes WHERE user_id = 'USER_ID_AQUI'
UNION ALL
SELECT 'Goals', COUNT(*) FROM goals WHERE user_id = 'USER_ID_AQUI'
UNION ALL
SELECT 'Notifications', COUNT(*) FROM notifications WHERE user_id = 'USER_ID_AQUI'
UNION ALL
SELECT 'User Settings', COUNT(*) FROM user_settings WHERE user_id = 'USER_ID_AQUI';
