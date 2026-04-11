// Script para testar conexão com banco de dados
import { Pool } from 'pg';

const DATABASE_URL = 'postgresql://postgres:a622e0d57488ec94@srv-captain--postgres:5432/santosfinance';

console.log('🔍 Testando conexão com banco de dados...');
console.log('📡 DATABASE_URL:', DATABASE_URL.replace(/:[^:@]+@/, ':***@')); // Mascarar senha

try {
  const pool = new Pool({ 
    connectionString: DATABASE_URL,
    ssl: false // Desabilitar SSL para teste
  });

  console.log('⏳ Tentando conectar...');
  
  const client = await pool.connect();
  console.log('✅ Conexão estabelecida com sucesso!');
  
  // Testar query simples
  const result = await client.query('SELECT NOW() as current_time, version() as postgres_version');
  console.log('📊 Resultado da query:');
  console.log('   - Hora atual:', result.rows[0].current_time);
  console.log('   - Versão PostgreSQL:', result.rows[0].postgres_version.split(' ')[0]);
  
  client.release();
  await pool.end();
  
  console.log('🎉 Teste de conexão concluído com sucesso!');
  process.exit(0);
  
} catch (error) {
  console.error('❌ Erro na conexão:');
  console.error('   - Tipo:', error.constructor.name);
  console.error('   - Mensagem:', error.message);
  console.error('   - Código:', error.code);
  console.error('   - Detalhes:', error.detail);
  
  process.exit(1);
}
