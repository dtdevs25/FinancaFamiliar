# FinanFamily - Guia de Deploy para VPS

Este documento contém todas as instruções necessárias para fazer o deploy da aplicação FinanFamily em uma VPS.

## Pré-requisitos

- VPS com Ubuntu 20.04+ ou CentOS 8+
- Node.js 18+ instalado
- PostgreSQL 13+ instalado
- Nginx para proxy reverso
- SSL certificado (Let's Encrypt recomendado)

## 1. Preparação do Ambiente

### Instalação das dependências do sistema:
```bash
# Ubuntu/Debian
sudo apt update
sudo apt install nodejs npm postgresql postgresql-contrib nginx

# CentOS/RHEL
sudo dnf install nodejs postgresql-server postgresql-contrib nginx
```

### Configuração do PostgreSQL:
```bash
# Iniciar serviço
sudo systemctl start postgresql
sudo systemctl enable postgresql

# Criar usuário e banco
sudo -u postgres createuser --interactive finanfamily
sudo -u postgres createdb finanfamily_production
sudo -u postgres psql
```

No PostgreSQL:
```sql
ALTER USER finanfamily PASSWORD 'sua_senha_segura';
GRANT ALL PRIVILEGES ON DATABASE finanfamily_production TO finanfamily;
\q
```

## 2. Configuração da Aplicação

### Clone e preparação:
```bash
git clone [seu-repositorio] /var/www/finanfamily
cd /var/www/finanfamily
npm install
npm run build
```

### Variáveis de ambiente necessárias:
Crie o arquivo `.env.production`:
```env
# Database
DATABASE_URL=postgresql://finanfamily:sua_senha_segura@localhost:5432/finanfamily_production
PGHOST=localhost
PGPORT=5432
PGUSER=finanfamily
PGPASSWORD=sua_senha_segura
PGDATABASE=finanfamily_production

# Session
SESSION_SECRET=sua_chave_secreta_super_longa_e_aleatoria

# Email (SendGrid)
SENDGRID_API_KEY=sua_chave_sendgrid

# AI Services
OPENAI_API_KEY=sua_chave_openai
GOOGLE_AI_STUDIO_API_KEY=sua_chave_gemini

# App
NODE_ENV=production
PORT=3000
```

### Migração do banco de dados:
```bash
# Aplicar schema no banco de produção
npm run db:push --force
```

## 3. Configuração do Nginx

Crie o arquivo `/etc/nginx/sites-available/finanfamily`:
```nginx
server {
    listen 80;
    server_name seu-dominio.com www.seu-dominio.com;
    
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Ativar o site:
```bash
sudo ln -s /etc/nginx/sites-available/finanfamily /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

## 4. Configuração do SSL (Let's Encrypt)

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d seu-dominio.com -d www.seu-dominio.com
```

## 5. Configuração do PM2 (Process Manager)

```bash
# Instalar PM2 globalmente
sudo npm install -g pm2

# Criar arquivo de configuração
cat > ecosystem.config.js << 'EOF'
module.exports = {
  apps: [{
    name: 'finanfamily',
    script: 'server/index.js',
    cwd: '/var/www/finanfamily',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    instances: 'max',
    exec_mode: 'cluster',
    max_memory_restart: '1G',
    error_file: '/var/log/finanfamily/error.log',
    out_file: '/var/log/finanfamily/out.log',
    log_file: '/var/log/finanfamily/combined.log'
  }]
}
EOF

# Criar diretório de logs
sudo mkdir -p /var/log/finanfamily
sudo chown -R $USER:$USER /var/log/finanfamily

# Iniciar aplicação
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

## 6. Scripts de Manutenção

### Backup do banco de dados:
```bash
#!/bin/bash
# /usr/local/bin/backup-finanfamily.sh
DATE=$(date +%Y%m%d_%H%M%S)
pg_dump -h localhost -U finanfamily finanfamily_production > /backups/finanfamily_$DATE.sql
find /backups -name "finanfamily_*.sql" -mtime +7 -delete
```

### Atualização da aplicação:
```bash
#!/bin/bash
# /usr/local/bin/update-finanfamily.sh
cd /var/www/finanfamily
git pull origin main
npm install
npm run build
pm2 restart finanfamily
```

## 7. Monitoramento

### Logs da aplicação:
```bash
# Ver logs em tempo real
pm2 logs finanfamily

# Ver status
pm2 status

# Monitor de recursos
pm2 monit
```

### Logs do Nginx:
```bash
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log
```

## 8. Segurança

### Firewall básico:
```bash
sudo ufw allow 22     # SSH
sudo ufw allow 80     # HTTP
sudo ufw allow 443    # HTTPS
sudo ufw enable
```

### Backup automático (crontab):
```bash
# Editar crontab
crontab -e

# Adicionar linha para backup diário às 2h
0 2 * * * /usr/local/bin/backup-finanfamily.sh
```

## 9. Verificação Pós-Deploy

### Checklist:
- [ ] Aplicação responde em https://seu-dominio.com
- [ ] Login funciona corretamente
- [ ] Dashboard carrega sem erros
- [ ] Configurações salvam e carregam
- [ ] Exportação/importação de dados funciona
- [ ] Emails são enviados (teste de lembrete)
- [ ] Logs não apresentam erros críticos

### URLs de teste:
- `https://seu-dominio.com` - Página inicial
- `https://seu-dominio.com/api/health` - Health check
- `https://seu-dominio.com/configuracoes` - Página de configurações

## 10. Troubleshooting

### Problemas comuns:

**Erro de conexão com banco:**
```bash
# Verificar status do PostgreSQL
sudo systemctl status postgresql

# Verificar logs
sudo tail -f /var/log/postgresql/postgresql-*.log
```

**Aplicação não inicia:**
```bash
# Verificar logs
pm2 logs finanfamily --lines 50

# Reiniciar
pm2 restart finanfamily
```

**Nginx não proxy:**
```bash
# Verificar configuração
sudo nginx -t

# Verificar logs
sudo tail -f /var/log/nginx/error.log
```

## Contato de Suporte

Para suporte técnico, consulte os logs da aplicação e do sistema antes de solicitar ajuda.