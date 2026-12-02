import nodemailer from 'nodemailer';
import { MailService } from '@sendgrid/mail';

const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = parseInt(process.env.SMTP_PORT || '587', 10);
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_FROM = process.env.SMTP_FROM || (SMTP_USER ? `Santos Finance <${SMTP_USER}>` : 'noreply@ehspro.com.br');

const isSmtpConfigured = Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
const isSendGridConfigured = Boolean(process.env.SENDGRID_API_KEY);

const smtpTransporter = isSmtpConfigured
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465, // true para 465 (SSL/TLS), false para 587 (STARTTLS)
      requireTLS: SMTP_PORT === 587,
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
      tls: {
        minVersion: 'TLSv1.2',
      },
    })
  : null;

const sendGridService = new MailService();
if (isSendGridConfigured) {
  sendGridService.setApiKey(process.env.SENDGRID_API_KEY!);
}

if (!isSmtpConfigured && !isSendGridConfigured) {
  console.warn('SMTP_HOST/SMTP_USER/SMTP_PASS (ou SENDGRID_API_KEY) não configurados - envio de e-mails desabilitado.');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getAppBaseUrl(): string {
  const configured =
    process.env.APP_URL ||
    process.env.GOOGLE_REDIRECT_URI?.replace(/\/api\/auth\/google\/callback\/?$/, '') ||
    process.env.REPLIT_DEV_DOMAIN ||
    'https://financeiro.ehspro.com.br';
  return configured.replace(/\/+$/, '');
}

interface EmailParams {
  to: string;
  from?: string;
  subject: string;
  text?: string;
  html?: string;
}

export async function sendEmail(params: EmailParams): Promise<boolean> {
  const fromAddress = params.from || SMTP_FROM;

  if (smtpTransporter) {
    try {
      await smtpTransporter.sendMail({
        from: fromAddress,
        to: params.to,
        subject: params.subject,
        text: params.text || '',
        html: params.html || params.text || '',
      });
      return true;
    } catch (error) {
      console.error('SMTP email error:', error);
      // Tentar SendGrid se configurado como backup
      if (!isSendGridConfigured) {
        return false;
      }
    }
  }

  if (isSendGridConfigured) {
    try {
      await sendGridService.send({
        to: params.to,
        from: fromAddress,
        subject: params.subject,
        text: params.text || '',
        html: params.html || params.text || '',
      });
      return true;
    } catch (error) {
      console.error('SendGrid email error:', error);
      return false;
    }
  }

  console.warn('Nenhum provedor de e-mail configurado. E-mail não enviado:', params.subject);
  return false;
}

export async function sendBillReminderEmail(
  userEmail: string,
  userName: string,
  billName: string,
  amount: string,
  dueDate: string
): Promise<boolean> {
  const safeName = escapeHtml(userName);
  const safeBill = escapeHtml(billName);
  const safeAmount = escapeHtml(amount);
  const safeDueDate = escapeHtml(dueDate);

  const subject = `🔔 Lembrete: ${billName} vence em breve`;

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #3B82F6;">FinanFamily - Lembrete de Vencimento</h2>

      <p>Olá, ${safeName}!</p>

      <p>Este é um lembrete de que a conta <strong>${safeBill}</strong> está próxima do vencimento.</p>

      <div style="background-color: #FEF3C7; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <h3 style="margin: 0; color: #92400E;">Detalhes da Conta</h3>
        <p style="margin: 10px 0;"><strong>Conta:</strong> ${safeBill}</p>
        <p style="margin: 10px 0;"><strong>Valor:</strong> R$ ${safeAmount}</p>
        <p style="margin: 10px 0;"><strong>Vencimento:</strong> ${safeDueDate}</p>
      </div>

      <p>Acesse o FinanFamily para marcar esta conta como paga assim que efetuar o pagamento.</p>

      <p style="color: #6B7280; font-size: 14px;">
        Este é um e-mail automático do sistema FinanFamily.
      </p>
    </div>
  `;

  const text = `
FinanFamily - Lembrete de Vencimento

Olá, ${userName}!

A conta "${billName}" no valor de R$ ${amount} vence em ${dueDate}.

Acesse o FinanFamily para gerenciar suas contas.
  `;

  return sendEmail({
    to: userEmail,
    subject,
    html,
    text,
  });
}

export async function sendOverdueBillEmail(
  userEmail: string,
  userName: string,
  billName: string,
  amount: string,
  daysOverdue: number
): Promise<boolean> {
  const safeName = escapeHtml(userName);
  const safeBill = escapeHtml(billName);
  const safeAmount = escapeHtml(amount);

  const subject = `⚠️ Alerta: ${billName} está em atraso`;

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #DC2626;">FinanFamily - Conta em Atraso</h2>

      <p>Olá, ${safeName}!</p>

      <p>A conta <strong>${safeBill}</strong> está vencida há <strong>${daysOverdue} dia(s)</strong>.</p>

      <div style="background-color: #FEE2E2; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <h3 style="margin: 0; color: #991B1B;">Detalhes da Conta</h3>
        <p style="margin: 10px 0;"><strong>Conta:</strong> ${safeBill}</p>
        <p style="margin: 10px 0;"><strong>Valor:</strong> R$ ${safeAmount}</p>
        <p style="margin: 10px 0;"><strong>Dias em atraso:</strong> ${daysOverdue}</p>
      </div>

      <p>Regularize o pagamento o quanto antes para evitar juros e multas.</p>

      <p style="color: #6B7280; font-size: 14px;">
        Este é um e-mail automático do sistema FinanFamily.
      </p>
    </div>
  `;

  const text = `
FinanFamily - Conta em Atraso

Olá, ${userName}!

A conta "${billName}" no valor de R$ ${amount} está vencida há ${daysOverdue} dia(s).

Acesse o FinanFamily para regularizar.
  `;

  return sendEmail({
    to: userEmail,
    subject,
    html,
    text,
  });
}

export async function sendPasswordResetEmail(
  userEmail: string,
  userName: string,
  resetToken: string
): Promise<boolean> {
  const safeName = escapeHtml(userName);
  const subject = `🔐 Santos Finance - Redefinição de Senha`;

  const baseUrl = getAppBaseUrl();
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
  const logoUrl = `${baseUrl}/logo/LogoCompleto.png?v=2`;

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Santos Finance - Redefinir Senha</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0b0518; font-family: 'Plus Jakarta Sans', 'Segoe UI', Roboto, Arial, sans-serif; color: #f5f3ff;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0b0518; background-image: linear-gradient(135deg, #0b0518 0%, #1b0c33 55%, #0c1328 100%); padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 560px; background-color: #1b0b33; border: 1px solid #d4af37; border-radius: 24px; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);">
          <!-- Filete dourado superior -->
          <tr>
            <td style="height: 4px; background-color: #d4af37; background-image: linear-gradient(90deg, #7c5812 0%, #e5c158 50%, #7c5812 100%); font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>

          <!-- Logo -->
          <tr>
            <td align="center" style="padding: 36px 32px 20px 32px;">
              <img src="${logoUrl}" alt="Santos Finance" height="58" style="display: block; height: 58px; width: auto; max-width: 280px; border: 0;" />
            </td>
          </tr>

          <!-- Divisor sutil -->
          <tr>
            <td style="padding: 0 36px;">
              <div style="height: 1px; background-color: #3b1f66; background-image: linear-gradient(90deg, transparent, rgba(212,175,55,0.45), transparent);"></div>
            </td>
          </tr>

          <!-- Conteúdo principal -->
          <tr>
            <td style="padding: 28px 36px 32px 36px;">
              <h1 style="margin: 0 0 12px 0; font-size: 22px; font-weight: 800; color: #ffffff; text-align: center; letter-spacing: -0.02em;">
                Redefinição de Senha
              </h1>

              <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #e2d9f3; text-align: center;">
                Olá, <strong style="color: #f3d87d;">${safeName}</strong>!
              </p>

              <p style="margin: 0 0 28px 0; font-size: 14px; line-height: 1.65; color: #c4b5fd; text-align: center;">
                Recebemos uma solicitação para redefinir a senha da sua conta no <strong style="color: #ffffff;">Santos Finance</strong>. Clique no botão abaixo para criar uma nova senha com segurança:
              </p>

              <!-- Botão CTA Dourado -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" style="padding: 4px 0 28px 0;">
                    <a href="${resetUrl}"
                       style="display: inline-block; padding: 15px 34px; background-color: #d4af37; background-image: linear-gradient(90deg, #b8860b 0%, #e5c158 50%, #c49622 100%); color: #0b0518; font-size: 13px; font-weight: 800; text-decoration: none; text-transform: uppercase; letter-spacing: 0.12em; border-radius: 12px; box-shadow: 0 10px 24px rgba(212, 175, 55, 0.3);">
                      Redefinir Minha Senha
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Aviso de segurança -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #120724; border: 1px solid rgba(212, 175, 55, 0.35); border-left: 4px solid #d4af37; border-radius: 14px; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 800; color: #f3d87d; text-transform: uppercase; letter-spacing: 0.08em;">
                      Importante para sua segurança
                    </p>
                    <ul style="margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.6; color: #d8ccf0;">
                      <li>Este link é válido por apenas <strong>1 hora</strong>.</li>
                      <li>Se você não solicitou esta alteração, basta ignorar este e-mail.</li>
                      <li>Sua senha atual continua protegida até que uma nova seja definida.</li>
                    </ul>
                  </td>
                </tr>
              </table>

              <!-- Link alternativo -->
              <p style="margin: 0 0 8px 0; font-size: 12px; color: #a796c9; text-align: center;">
                Problemas com o botão? Copie e cole o link abaixo no navegador:
              </p>
              <p style="margin: 0; padding: 12px 14px; background-color: #120724; border: 1px solid rgba(196, 181, 253, 0.2); border-radius: 10px; font-size: 11px; line-height: 1.5; word-break: break-all; color: #e5c158; text-align: center;">
                ${escapeHtml(resetUrl)}
              </p>
            </td>
          </tr>

          <!-- Rodapé -->
          <tr>
            <td align="center" style="padding: 18px 24px; background-color: #120724; border-top: 1px solid rgba(212, 175, 55, 0.2);">
              <p style="margin: 0; font-size: 11px; color: #8f7eb3;">
                © ${new Date().getFullYear()} Santos Finance • E-mail automático, não responda esta mensagem.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;

  const text = `
Santos Finance - Redefinição de Senha

Olá, ${userName}!

Você solicitou a redefinição da sua senha.

Acesse este link para criar uma nova senha:
${resetUrl}

IMPORTANTE:
- Este link expira em 1 hora
- Se você não solicitou esta alteração, ignore este e-mail
- Sua senha atual permanece inalterada até você definir uma nova

Santos Finance - E-mail automático.
  `;

  return sendEmail({
    to: userEmail,
    subject,
    html,
    text,
  });
}
