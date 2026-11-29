# Variáveis de Ambiente para CapRover

Configure as seguintes variáveis de ambiente no CapRover:

## Obrigatórias:
- `DATABASE_URL`: postgresql://USER:PASSWORD@HOST:5432/DATABASE
- `SESSION_SECRET`: [Gere uma chave secreta de pelo menos 32 caracteres]
- `NODE_ENV`: production
- `PORT`: 5000

## Opcionais:
- `APP_URL`: https://financeiro.ehspro.com.br
- `GEMINI_API_KEY`: [Sua chave do Google AI Studio]
- `GROQ_API_KEY`: [Sua chave da Groq para fallback automático da IA]
- `GOOGLE_CLIENT_ID`: [Seu Client ID do Google OAuth]
- `GOOGLE_CLIENT_SECRET`: [Seu Client Secret do Google OAuth]
- `GOOGLE_REDIRECT_URI`: https://financeiro.ehspro.com.br/api/auth/google/callback
- `SMTP_HOST`: mail.ehspro.com.br
- `SMTP_PORT`: 587
- `SMTP_USER`: [Seu e-mail SMTP]
- `SMTP_PASS`: [Sua senha SMTP]
- `S3_ENDPOINT`: [URL do MinIO/S3]
- `S3_KEY`: [Access Key do MinIO/S3]
- `S3_SECRET`: [Secret Key do MinIO/S3]
- `S3_REGION`: eu-east-1
- `S3_BUCKET_FOTO`: [Nome do bucket MinIO]
- `CORS_ORIGINS`: https://financeiro.ehspro.com.br

## Como gerar SESSION_SECRET:
Use um gerador online ou execute no terminal:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```
