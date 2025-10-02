// Teste simples para verificar se o problema é no código
import express from 'express';
const app = express();

app.get('/', (req, res) => {
  res.json({ message: 'SantosFinance funcionando!', timestamp: new Date().toISOString() });
});

app.get('/health', (req, res) => {
  res.json({ status: 'OK', uptime: process.uptime() });
});

app.get('/test', (req, res) => {
  res.json({ 
    message: 'Teste de conectividade funcionando!',
    timestamp: new Date().toISOString(),
    port: process.env.PORT || 5000,
    host: '0.0.0.0'
  });
});

const port = process.env.PORT || 80;
app.listen(port, '0.0.0.0', () => {
  console.log(`🚀 Servidor rodando na porta ${port}`);
  console.log(`⏰ Iniciado em: ${new Date().toISOString()}`);
});

// Manter o processo vivo
process.on('SIGTERM', () => {
  console.log('⚠️ SIGTERM recebido, mas continuando...');
});

process.on('SIGINT', () => {
  console.log('⚠️ SIGINT recebido, mas continuando...');
});
