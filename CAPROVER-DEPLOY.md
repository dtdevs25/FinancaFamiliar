# Deploy no CapRover - SantosFinance

## Passos para Deploy

### 1. Configurar Variáveis de Ambiente no CapRover

No painel do CapRover, vá em **App Configs** > **Environment Variables** e adicione:

```
DATABASE_URL=postgresql://postgres:a622e0d57488ec94@srv-captain--postgres:5432/santosfinance
SESSION_SECRET=GERE_UMA_CHAVE_SECRETA_DE_64_CARACTERES_AQUI
NODE_ENV=production
PORT=5000
```

**Para gerar SESSION_SECRET:**
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### 2. Configurar Deploy

1. Vá em **Deployment** > **Method 3: Deploy from GitHub**
2. Configure:
   - **Repository**: `https://github.com/dtdevs25/FinancaFamiliar`
   - **Branch**: `main`
   - **Username**: `dtdevs25`
   - **Password**: [Sua senha do GitHub ou token de acesso pessoal]

### 3. Configurar Webhook (Opcional)

Para deploy automático, copie o webhook URL e configure no GitHub:
- Vá no seu repositório GitHub
- Settings > Webhooks > Add webhook
- Cole o URL do webhook
- Content type: `application/json`
- Events: `Just the push event`

### 4. Fazer Deploy

1. Clique em **Save & Restart** no CapRover
2. Ou use **Force Build** para forçar um novo build

### 5. Verificar Logs

Se houver problemas, verifique os logs:
- **App Logs** no CapRover
- Procure por erros de conexão com banco ou variáveis de ambiente

## Troubleshooting

### Erro 502 - Bad Gateway
- Verifique se todas as variáveis de ambiente estão configuradas
- Verifique se o SESSION_SECRET tem pelo menos 32 caracteres
- Verifique os logs da aplicação

### Erro de Conexão com Banco
- Verifique se o DATABASE_URL está correto
- Verifique se o banco PostgreSQL está rodando
- Verifique se o usuário tem permissões no banco

### Build Falha
- Verifique se todas as dependências estão no package.json
- Verifique se o Dockerfile está correto
- Verifique os logs de build

## Estrutura do Projeto

- **Frontend**: React + Vite (servido pelo Express)
- **Backend**: Express + TypeScript
- **Banco**: PostgreSQL com Drizzle ORM
- **Deploy**: Docker no CapRover
