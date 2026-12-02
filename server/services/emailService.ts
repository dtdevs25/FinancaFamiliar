import nodemailer from 'nodemailer';
import { MailService } from '@sendgrid/mail';
import fs from 'fs';
import path from 'path';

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

interface EmailAttachment {
  filename: string;
  path: string;
  cid: string;
}

interface EmailParams {
  to: string;
  from?: string;
  subject: string;
  text?: string;
  html?: string;
  attachments?: EmailAttachment[];
}

function resolveLogoFilePath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'dist', 'public', 'logo', 'LogoCompleto.png'),
    path.resolve(process.cwd(), 'client', 'public', 'logo', 'LogoCompleto.png'),
    path.resolve(process.cwd(), 'logo', 'LogoCompleto.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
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
        attachments: params.attachments,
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
  const subject = `🔐 Santos Finance - Redefinir Senha`;

  const baseUrl = getAppBaseUrl();
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
  const logoPath = resolveLogoFilePath();
  const logoSrc = logoPath ? 'cid:santos-logo' : `${baseUrl}/logo/LogoCompleto.png?v=2`;

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Santos Finance - Redefinir Senha</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0b0518; font-family: 'Plus Jakarta Sans', 'Segoe UI', Roboto, Arial, sans-serif; color: #f5f3ff;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0b0518; background-image: linear-gradient(135deg, #0b0518 0%, #1b0c33 55%, #0c1328 100%); padding: 36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 460px; background-color: #1b0b33; border: 1px solid #d4af37; border-radius: 22px; overflow: hidden;">
          <tr>
            <td style="height: 3px; background-color: #d4af37; background-image: linear-gradient(90deg, #7c5812 0%, #e5c158 50%, #7c5812 100%); font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>

          <tr>
            <td align="center" style="padding: 34px 28px 18px 28px;">
              <img src="${logoSrc}" alt="Santos Finance" height="54" style="display: block; height: 54px; width: auto; max-width: 240px; border: 0;" />
            </td>
          </tr>

          <tr>
            <td style="padding: 12px 32px 32px 32px; text-align: center;">
              <p style="margin: 0 0 10px 0; font-size: 16px; font-weight: 700; color: #ffffff;">
                Olá, <span style="color: #f3d87d;">${safeName}</span>
              </p>

              <p style="margin: 0 0 26px 0; font-size: 14px; line-height: 1.6; color: #d8ccf0;">
                Clique no botão abaixo para redefinir sua senha.<br />
                Este link expira em <strong style="color: #ffffff;">1 hora</strong>.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" style="padding-bottom: 22px;">
                    <a href="${resetUrl}"
                       style="display: inline-block; padding: 14px 32px; background-color: #d4af37; background-image: linear-gradient(90deg, #b8860b 0%, #e5c158 50%, #c49622 100%); color: #0b0518; font-size: 13px; font-weight: 800; text-decoration: none; text-transform: uppercase; letter-spacing: 0.12em; border-radius: 12px;">
                      Redefinir Senha
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin: 0; font-size: 12px; color: #9c8bc2;">
                Se você não solicitou, ignore este e-mail.
              </p>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding: 14px 20px; background-color: #120724; border-top: 1px solid rgba(212, 175, 55, 0.22);">
              <p style="margin: 0; font-size: 11px; color: #8f7eb3;">
                © ${new Date().getFullYear()} Santos Finance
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

  const text = `Santos Finance - Redefinir Senha\n\nOlá, ${userName}!\n\nAcesse o link abaixo para criar uma nova senha (válido por 1 hora):\n${resetUrl}\n\nSe você não solicitou, ignore este e-mail.`;

  return sendEmail({
    to: userEmail,
    subject,
    html,
    text,
    attachments: logoPath
      ? [{ filename: 'LogoCompleto.png', path: logoPath, cid: 'santos-logo' }]
      : undefined,
  });
}
