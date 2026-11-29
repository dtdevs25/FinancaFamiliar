import nodemailer from 'nodemailer';
import { MailService } from '@sendgrid/mail';

const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = parseInt(process.env.SMTP_PORT || '587', 10);
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_FROM = process.env.SMTP_FROM || (SMTP_USER ? `FinanFamily <${SMTP_USER}>` : 'noreply@ehspro.com.br');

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
  const subject = `🔐 FinanFamily - Redefinir sua senha`;

  const baseUrl = getAppBaseUrl();
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #3B82F6;">FinanFamily - Redefinir Senha</h2>

      <p>Olá, ${safeName}!</p>

      <p>Você solicitou a redefinição da sua senha. Clique no botão abaixo para criar uma nova senha:</p>

      <div style="text-align: center; margin: 30px 0;">
        <a href="${resetUrl}"
           style="background-color: #3B82F6; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">
          Redefinir Minha Senha
        </a>
      </div>

      <p>Ou copie e cole este link no seu navegador:</p>
      <p style="word-break: break-all; background-color: #F3F4F6; padding: 10px; border-radius: 4px; font-size: 13px;">
        ${escapeHtml(resetUrl)}
      </p>

      <div style="background-color: #FEF3C7; padding: 20px; border-radius: 8px; margin: 20px 0;">
        <p style="margin: 0; color: #92400E;"><strong>⚠️ Importante:</strong></p>
        <ul style="color: #92400E; margin: 10px 0;">
          <li>Este link expira em 1 hora</li>
          <li>Se você não solicitou esta alteração, ignore este email</li>
          <li>Sua senha atual permanece inalterada até você definir uma nova</li>
        </ul>
      </div>

      <p style="color: #6B7280; font-size: 14px;">
        Este é um e-mail automático do sistema FinanFamily.
      </p>
    </div>
  `;

  const text = `
FinanFamily - Redefinir Senha

Olá, ${userName}!

Você solicitou a redefinição da sua senha.

Acesse este link para criar uma nova senha:
${resetUrl}

IMPORTANTE:
- Este link expira em 1 hora
- Se você não solicitou esta alteração, ignore este email
- Sua senha atual permanece inalterada até você definir uma nova

Este é um e-mail automático do sistema FinanFamily.
  `;

  return sendEmail({
    to: userEmail,
    subject,
    html,
    text,
  });
}
