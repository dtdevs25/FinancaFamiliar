import { storage } from "../storage";
import { db } from "../db";
import { activityLogs } from "@shared/schema";
import { and, eq, gte } from "drizzle-orm";

interface ReminderBill {
  id: number;
  name: string;
  amount: number;
  daysUntilDue: number;
  dueLabel: string;
  installmentLabel?: string;
}

interface WhatsAppRecipient {
  nome: string;
  numero: string;
}

function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value || 0);
}

/**
 * Lê destinatários da variável WHATSAPP_RECIPIENTS.
 * Formatos aceitos:
 *   "Daniel:5511999999999,Esposa:5511988888888"
 *   ou apenas números separados por vírgula: "5511999999999,5511988888888"
 */
export function parseWhatsAppRecipients(): WhatsAppRecipient[] {
  const raw = process.env.WHATSAPP_RECIPIENTS || "";
  if (!raw.trim()) return [];

  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      if (entry.includes(":")) {
        const [nome, numero] = entry.split(":").map((s) => s.trim());
        return {
          nome: nome || "Família",
          numero: (numero || "").replace(/\D/g, ""),
        };
      }
      return {
        nome: "Família",
        numero: entry.replace(/\D/g, ""),
      };
    })
    .filter((r) => r.numero.length >= 10);
}

function getBrazilToday(): Date {
  // Converte data atual para o fuso America/Sao_Paulo
  const nowStr = new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" });
  const d = new Date(nowStr);
  d.setHours(0, 0, 0, 0);
  return d;
}

function isWithinBusinessHours(): boolean {
  const nowStr = new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" });
  const d = new Date(nowStr);
  const hour = d.getHours();
  return hour >= 8 && hour < 19; // 08:00 às 18:59 horário de Brasília
}

function getParentTitle(nome: string): string {
  const n = (nome || "").toLowerCase();
  if (n.includes("daniel")) return "Papai";
  if (n.includes("kelly")) return "Mamãe";
  return nome || "Papai/Mamãe";
}

function buildBillMessage(recipientName: string, bills: ReminderBill[]): string {
  const parent = getParentTitle(recipientName);
  const total = bills.reduce((sum, b) => sum + b.amount, 0);

  const formatLine = (b: ReminderBill) => {
    const parcela = b.installmentLabel ? ` • ${b.installmentLabel}` : "";
    return `• *${b.name}* — *${formatBRL(b.amount)}* (${b.dueLabel}${parcela})`;
  };

  return [
    `👶 Oi, *${parent}*! Pedrinho na área 🍼`,
    bills.map(formatLine).join("\n"),
    `💵 Total: *${formatBRL(total)}* — paga certinho pra não faltar pro meu leitinho! 😎`,
  ].join("\n");
}

async function collectUpcomingBills(userId: string): Promise<ReminderBill[]> {
  const today = getBrazilToday();
  const currentMonth = today.getMonth();
  const currentYear = today.getFullYear();

  const [allBills, transactions] = await Promise.all([
    storage.getBills(userId),
    storage.getTransactions(userId, currentMonth + 1, currentYear),
  ]);

  const upcoming: ReminderBill[] = [];

  for (const bill of allBills) {
    // Ignora compras individuais filhas de cartão e cartões Vale/Benefício (pré-pagos, sem fatura)
    if (bill.parentBillId || bill.cardType === "benefit") continue;

    const isRecurring = bill.isRecurring !== false;

    // Verificar se já está paga no período atual
    const isPaid = isRecurring
      ? transactions.some(
          (t) =>
            t.billId === bill.id &&
            t.month === currentMonth + 1 &&
            t.year === currentYear &&
            t.isPaid
        )
      : Boolean(bill.isPaid);

    if (isPaid) continue;

    let dueDate: Date | null = null;

    if (isRecurring && bill.dueDay != null) {
      const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      const clampedDay = Math.min(bill.dueDay, lastDayOfMonth);
      dueDate = new Date(currentYear, currentMonth, clampedDay);
      dueDate.setHours(0, 0, 0, 0);

      // Se o dia já passou neste mês (ex.: hoje é dia 30 e a conta vence dia 1), checa próximo mês
      if (dueDate < today) {
        const nextMonthLastDay = new Date(currentYear, currentMonth + 2, 0).getDate();
        const nextDay = Math.min(bill.dueDay, nextMonthLastDay);
        dueDate = new Date(currentYear, currentMonth + 1, nextDay);
        dueDate.setHours(0, 0, 0, 0);
      }

      if (bill.recurringStartDate && new Date(bill.recurringStartDate) > dueDate) continue;
      if (bill.recurringEndDate && new Date(bill.recurringEndDate) < dueDate) continue;
    } else if (bill.dueDate) {
      const [y, m, d] = String(bill.dueDate).split("T")[0].split("-").map(Number);
      if (!y || !m || !d) continue;
      dueDate = new Date(y, m - 1, d);
      dueDate.setHours(0, 0, 0, 0);
    }

    if (!dueDate) continue;

    const diffMs = dueDate.getTime() - today.getTime();
    const daysUntilDue = Math.round(diffMs / (1000 * 60 * 60 * 24));

    // Somente contas que vencem hoje (0), amanhã (1) ou em 2 dias (2)
    if (daysUntilDue >= 0 && daysUntilDue <= 2) {
      let billAmount = Number(bill.amount || 0);
      if (bill.isCreditCard) {
        const targetMonth = dueDate.getMonth();
        const targetYear = dueDate.getFullYear();
        billAmount = allBills
          .filter((item) => {
            if (item.parentBillId !== bill.id || !item.dueDate) return false;
            const d = new Date(item.dueDate);
            return !isNaN(d.getTime()) && d.getUTCMonth() === targetMonth && d.getUTCFullYear() === targetYear;
          })
          .reduce((sum, item) => sum + Number(item.amount || 0), 0);
        if (billAmount <= 0) continue;
      }

      const isInst = Boolean(bill.isInstallment || (bill.totalInstallments && bill.totalInstallments > 1));
      upcoming.push({
        id: bill.id,
        name: bill.name,
        amount: billAmount,
        daysUntilDue,
        dueLabel:
          daysUntilDue === 0
            ? "Hoje"
            : daysUntilDue === 1
            ? "Amanhã"
            : `Em ${daysUntilDue} dias`,
        installmentLabel:
          isInst && bill.totalInstallments
            ? `Parcela ${bill.currentInstallment || 1} de ${bill.totalInstallments}`
            : undefined,
      });
    }
  }

  return upcoming.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
}

async function alreadySentToday(userId: string): Promise<boolean> {
  const today = getBrazilToday();
  const rows = await db
    .select({ id: activityLogs.id })
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.userId, parseInt(userId, 10)),
        eq(activityLogs.action, "whatsapp_reminder"),
        gte(activityLogs.createdAt, today)
      )
    )
    .limit(1);

  return rows.length > 0;
}

export const whatsappReminderService = {
  isConfigured(): boolean {
    return Boolean(process.env.WEBHOOK_N8N);
  },

  getStatus() {
    const recipients = parseWhatsAppRecipients();
    return {
      configured: Boolean(process.env.WEBHOOK_N8N),
      recipientsCount: recipients.length,
      recipientsNames: recipients.map((r) => r.nome),
    };
  },

  async sendUpcomingBillReminders(options: {
    userId?: string;
    force?: boolean;
    ignoreBusinessHours?: boolean;
    sendTestFallback?: boolean;
  } = {}): Promise<{ sent: boolean; count: number; recipients: number; isTestMessage?: boolean; reason?: string }> {
    const webhookUrl = process.env.WEBHOOK_N8N;
    if (!webhookUrl) {
      return { sent: false, count: 0, recipients: 0, reason: "WEBHOOK_N8N não configurada" };
    }

    if (!options.ignoreBusinessHours && !isWithinBusinessHours()) {
      return { sent: false, count: 0, recipients: 0, reason: "Fora do horário comercial (08h-19h BRT)" };
    }

    const userId = options.userId || "1";

    if (!options.force && (await alreadySentToday(userId))) {
      return { sent: false, count: 0, recipients: 0, reason: "Lembrete já enviado hoje" };
    }

    const upcomingBills = await collectUpcomingBills(userId);
    const isTestFallback = upcomingBills.length === 0 && Boolean(options.sendTestFallback);

    if (upcomingBills.length === 0 && !isTestFallback) {
      return { sent: false, count: 0, recipients: 0, reason: "Nenhuma conta vencendo nos próximos 2 dias" };
    }

    const recipients = parseWhatsAppRecipients();
    const totalPending = upcomingBills.reduce((sum, b) => sum + b.amount, 0);

    // Se WHATSAPP_RECIPIENTS estiver configurada, envia 1 payload personalizado por destinatário
    // Caso contrário, envia 1 payload geral (os números podem ficar definidos no n8n)
    const targets: WhatsAppRecipient[] =
      recipients.length > 0
        ? recipients
        : [{ nome: "Família", numero: "" }];

    let sentCount = 0;

    for (const target of targets) {
      const parent = getParentTitle(target.nome);
      const mensagemSugerida = isTestFallback
        ? `👶 Oi, *${parent}*! Pedrinho aqui 🍼 Tudo conectado e sem contas vencendo nos próximos 2 dias — sobrou pro meu leitinho! 😎`
        : buildBillMessage(target.nome, upcomingBills);

      const payload = {
        NumeroDestino: target.numero,
        nome: target.nome,
        mensagemSugerida,
        totalPendente: totalPending,
        quantidadeContas: upcomingBills.length,
        contas: upcomingBills,
        isTest: isTestFallback,
        enviadoEm: new Date().toISOString(),
      };

      try {
        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        });

        if (!res.ok) {
          console.error(`[WhatsApp n8n] Falha ao enviar para ${target.nome}: HTTP ${res.status}`);
          if (!isTestFallback) {
            await storage.createNotification(userId, {
              title: `Falha no WhatsApp • ${parent}`,
              message: `Não foi possível enviar o lembrete automático (${upcomingBills.length} conta(s) • HTTP ${res.status}).`,
              type: "error",
            }).catch(() => {});
          }
        } else {
          sentCount++;
          if (!isTestFallback) {
            await storage.createNotification(userId, {
              title: `WhatsApp enviado • ${parent}`,
              message: mensagemSugerida,
              type: "success",
            }).catch(() => {});
          }
        }
      } catch (err) {
        console.error(`[WhatsApp n8n] Erro de rede ao enviar para ${target.nome}:`, err);
        if (!isTestFallback) {
          await storage.createNotification(userId, {
            title: `Falha no WhatsApp • ${parent}`,
            message: `Erro de conexão ao enviar o lembrete automático (${upcomingBills.length} conta(s)).`,
            type: "error",
          }).catch(() => {});
        }
      }
    }

    if (sentCount > 0 && !isTestFallback) {
      await storage.createActivityLog(userId, {
        action: "whatsapp_reminder",
        entityType: "notification",
        entityId: null,
        message: `Lembrete WhatsApp enviado (${upcomingBills.length} conta(s) • ${formatBRL(totalPending)})`,
        metadata: JSON.stringify({ recipients: sentCount, billsCount: upcomingBills.length }),
      });
    }

    return {
      sent: sentCount > 0,
      count: upcomingBills.length,
      recipients: sentCount,
      isTestMessage: isTestFallback,
    };
  },
};
