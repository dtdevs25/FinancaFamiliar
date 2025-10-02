# Variáveis de Ambiente para CapRover

Configure as seguintes variáveis de ambiente no CapRover:

## Obrigatórias:
- `DATABASE_URL`: postgresql://postgres:a622e0d57488ec94@srv-captain--postgres:5432/santosfinance
- `SESSION_SECRET`: [Gere uma chave secreta de pelo menos 32 caracteres]
- `NODE_ENV`: production
- `PORT`: 5000

## Opcionais:
- `SENDGRID_API_KEY`: [Sua chave do SendGrid para emails]
- `OPENAI_API_KEY`: [Sua chave da OpenAI]
- `GOOGLE_AI_STUDIO_API_KEY`: [Sua chave do Google AI Studio]
- `CORS_ORIGINS`: https://financeiro.ehspro.com.br

## Como gerar SESSION_SECRET:
Use um gerador online ou execute no terminal:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```
