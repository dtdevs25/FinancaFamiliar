import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { addMonths } from "date-fns";
import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "../db";
import { activityLogs } from "@shared/schema";
import { storage } from "../storage";
import { parseWhatsAppRecipients } from "./whatsappReminderService";
import { getAIChatResponse, type ChatMessage, type FinancialData } from "./aiAssistant";

const geminiApiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_STUDIO_API_KEY;
const groqApiKey = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const GROQ_WHISPER_MODEL = process.env.GROQ_WHISPER_MODEL || "whisper-large-v3-turbo";
const GEMINI_MODEL = "gemini-2.5-flash";

const ai = geminiApiKey ? new GoogleGenAI({ apiKey: geminiApiKey }) : null;

async function transcribeWhatsAppAudio(rawBase64: string, rawMimeType?: string): Promise<string> {
  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, "").trim();
  if (!cleanBase64) throw new Error("Áudio base64 vazio");

  const buffer = Buffer.from(cleanBase64, "base64");
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    throw new Error("Tamanho de áudio inválido (máximo 5MB)");
  }

  const baseMime = (rawMimeType || "audio/ogg").split(";")[0].trim().toLowerCase();
  const ext = baseMime.includes("mp4") || baseMime.includes("m4a")
    ? "m4a"
    : baseMime.includes("mpeg") || baseMime.includes("mp3")
      ? "mp3"
      : baseMime.includes("wav")
        ? "wav"
        : "ogg";

  // 1. Tentar Groq Whisper primeiro (rápido e muito preciso em PT-BR)
  if (groqApiKey) {
    try {
      const form = new FormData();
      form.append("file", new Blob([buffer], { type: baseMime }), `audio.${ext}`);
      form.append("model", GROQ_WHISPER_MODEL);
      form.append("language", "pt");
      form.append("response_format", "json");

      const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${groqApiKey}` },
        body: form,
        signal: AbortSignal.timeout(25000),
      });

      if (res.ok) {
        const data = await res.json();
        const text = String(data?.text || "").trim();
        if (text) return text;
      } else {
        console.warn(`[WhatsApp Audio] Groq Whisper HTTP ${res.status}`);
      }
    } catch (err: any) {
      console.warn("[WhatsApp Audio] Groq Whisper falhou, tentando Gemini:", err?.message || err);
    }
  }

  // 2. Fallback automático para Gemini (multimodal nativo)
  if (ai) {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: baseMime, data: cleanBase64 } },
            { text: "Transcreva exatamente o que foi falado neste áudio em português do Brasil. Retorne apenas a transcrição limpa, sem comentários." },
          ],
        },
      ],
    });
    const text = String(response.text || "").trim();
    if (text) return text;
  }

  throw new Error("Nenhum provedor de transcrição disponível");
}

const singleBillPayloadSchema = z.object({
  name: z.string().min(1).max(120),
  amount: z.number().positive().max(999999.99),
  dueDay: z.number().int().min(1).max(31).optional().nullable(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  isRecurring: z.boolean().optional().default(false),
  isInstallment: z.boolean().optional().default(false),
  totalInstallments: z.number().int().min(2).max(120).optional().nullable(),
  startInstallment: z.number().int().min(1).max(120).optional().nullable(),
  categoryName: z.string().optional().nullable(),
  description: z.string().max(255).optional().nullable(),
  creditCardName: z.string().max(120).optional().nullable(),
});

const commandSchema = z.discriminatedUnion("intent", [
  singleBillPayloadSchema.extend({
    intent: z.literal("create_bill"),
  }),
  z.object({
    intent: z.literal("create_bills"),
    bills: z.array(singleBillPayloadSchema).min(1).max(15),
  }),
  z.object({
    intent: z.literal("update_bill"),
    billQuery: z.string().min(1).max(120),
    newName: z.string().min(1).max(120).optional().nullable(),
    newAmount: z.number().positive().max(999999.99).optional().nullable(),
    newDueDay: z.number().int().min(1).max(31).optional().nullable(),
    newDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  }),
  z.object({
    intent: z.literal("pay_bill"),
    billQuery: z.string().min(1).max(120),
    paymentMethod: z.string().max(40).optional().nullable(),
  }),
  z.object({
    intent: z.literal("delete_bill"),
    billQueries: z.array(z.string().min(1).max(120)).min(1).max(10),
    deleteAllInstallments: z.boolean().optional().default(false),
  }),
  z.object({
    intent: z.literal("create_income"),
    description: z.string().min(1).max(120),
    amount: z.number().positive().max(999999.99),
    sourceName: z.string().max(80).optional().nullable(),
    isRecurring: z.boolean().optional().default(false),
    receiptDay: z.number().int().min(1).max(31).optional().nullable(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  }),
  z.object({
    intent: z.literal("update_income"),
    incomeQuery: z.string().min(1).max(120),
    newDescription: z.string().min(1).max(120).optional().nullable(),
    newAmount: z.number().positive().max(999999.99).optional().nullable(),
    newSourceName: z.string().max(80).optional().nullable(),
    newReceiptDay: z.number().int().min(1).max(31).optional().nullable(),
    newDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  }),
  z.object({
    intent: z.literal("delete_income"),
    incomeQueries: z.array(z.string().min(1).max(120)).min(1).max(10),
  }),
  z.object({
    intent: z.literal("ask_info"),
    reply: z.string().min(1).max(400),
  }),
  z.object({
    intent: z.literal("summary"),
  }),
  z.object({
    intent: z.literal("question"),
  }),
  z.object({
    intent: z.literal("help"),
  }),
  z.object({
    intent: z.literal("ignore"),
  }),
]);

type ParsedCommand = z.infer<typeof commandSchema>;

function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value || 0);
}

function normalizeText(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function getParentTitle(nome: string): string {
  const n = normalizeText(nome || "");
  if (n.includes("daniel")) return "Papai";
  if (n.includes("kelly")) return "Mamãe";
  return nome || "Papai";
}

function getTodayBrazilISO(): { iso: string; day: number; month: number; year: number } {
  const nowStr = new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" });
  const d = new Date(nowStr);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return { iso: `${year}-${pad(month)}-${pad(day)}`, day, month, year };
}

/**
 * Verifica se o número está na whitelist WHATSAPP_RECIPIENTS (compara últimos 8 dígitos para tolerar 9º dígito/DDI).
 */
export function findAuthorizedSender(rawNumber: string): { nome: string; numero: string } | null {
  const digits = String(rawNumber || "").replace(/\D/g, "");
  if (digits.length < 8) return null;

  const recipients = parseWhatsAppRecipients();
  const tail8 = digits.slice(-8);

  for (const r of recipients) {
    const rDigits = r.numero.replace(/\D/g, "");
    if (rDigits === digits || (rDigits.length >= 8 && rDigits.slice(-8) === tail8)) {
      return { nome: r.nome, numero: digits };
    }
  }
  return null;
}

async function getRecentChatHistory(userId: string, phone: string, limit = 16): Promise<ChatMessage[]> {
  const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000);
  const rows = await db
    .select()
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.userId, parseInt(userId, 10)),
        eq(activityLogs.action, "whatsapp_chat"),
        gte(activityLogs.createdAt, sixHoursAgo)
      )
    )
    .orderBy(desc(activityLogs.id))
    .limit(60);

  const tail8 = phone.replace(/\D/g, "").slice(-8);
  const matched: ChatMessage[] = [];

  for (const row of rows) {
    if (!row.metadata) continue;
    try {
      const meta = JSON.parse(row.metadata);
      const rowPhone = String(meta.phone || "").replace(/\D/g, "");
      if (rowPhone.endsWith(tail8) && (meta.role === "user" || meta.role === "model")) {
        matched.push({ role: meta.role, content: row.message });
        if (matched.length >= limit) break;
      }
    } catch {
      // ignora metadata malformado
    }
  }

  return matched.reverse();
}

const WRITE_INTENTS = new Set<ParsedCommand["intent"]>([
  "create_bill",
  "create_bills",
  "update_bill",
  "pay_bill",
  "delete_bill",
  "create_income",
  "update_income",
  "delete_income",
]);

interface PendingActionRecord {
  logId: number;
  command: ParsedCommand;
  originalText: string;
}

async function getPendingAction(userId: string, phone: string): Promise<PendingActionRecord | null> {
  const twentyMinAgo = new Date(Date.now() - 20 * 60 * 1000);
  const rows = await db
    .select()
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.userId, parseInt(userId, 10)),
        eq(activityLogs.action, "whatsapp_pending"),
        gte(activityLogs.createdAt, twentyMinAgo)
      )
    )
    .orderBy(desc(activityLogs.id))
    .limit(20);

  const tail8 = phone.replace(/\D/g, "").slice(-8);
  for (const row of rows) {
    if (!row.metadata) continue;
    try {
      const meta = JSON.parse(row.metadata);
      const rowPhone = String(meta.phone || "").replace(/\D/g, "");
      if (!rowPhone.endsWith(tail8)) continue;
      if (meta.status === "cleared") return null;
      if (meta.status === "pending" && meta.command) {
        return {
          logId: row.id,
          command: meta.command as ParsedCommand,
          originalText: String(meta.originalText || ""),
        };
      }
    } catch {
      // ignora
    }
  }
  return null;
}

async function savePendingAction(
  userId: string,
  phone: string,
  nome: string,
  command: ParsedCommand,
  originalText: string
) {
  await storage.createActivityLog(userId, {
    action: "whatsapp_pending",
    entityType: "whatsapp",
    entityId: null,
    message: `Rascunho pendente (${command.intent})`,
    metadata: JSON.stringify({ phone, nome, status: "pending", command, originalText: originalText.slice(0, 400) }),
  });
}

async function clearPendingAction(userId: string, phone: string, nome: string) {
  await storage.createActivityLog(userId, {
    action: "whatsapp_pending",
    entityType: "whatsapp",
    entityId: null,
    message: "Rascunho pendente finalizado",
    metadata: JSON.stringify({ phone, nome, status: "cleared" }),
  });
}

function isConfirmationMessage(text: string): boolean {
  const n = normalizeText(text).replace(/[!.,?👍✅]/g, "").trim();
  return /^(sim|s|ok|okay|confirma|confirmo|confirmado|pode|pode lancar|pode salvar|pode fazer|pode confirmar|manda bala|isso|isso mesmo|exato|correto|certinho|ta certo|ta certinho|fechou|beleza|blz|bora|vai|aprovo|aprovado)$/.test(n);
}

function isCancellationMessage(text: string): boolean {
  const n = normalizeText(text).replace(/[!.,?❌]/g, "").trim();
  return /^(nao|n|cancela|cancelar|cancelado|descarta|descartar|esquece|deixa pra la|para|parar|aborta|abortar)$/.test(n);
}

function buildConfirmationPreview(command: ParsedCommand, parentTitle: string): string {
  const fmtDate = (iso?: string | null) =>
    iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : null;

  if (command.intent === "create_bill") {
    const tipo = command.isInstallment && command.totalInstallments
      ? `Parcelada (${command.startInstallment || 1}/${command.totalInstallments})`
      : command.isRecurring
        ? `Fixa (todo dia ${command.dueDay || "?"})`
        : "Única";
    const venc = command.creditCardName
      ? `Fatura do cartão *${command.creditCardName}*`
      : command.isRecurring
        ? `Todo dia *${command.dueDay || "?"}*`
        : `*${fmtDate(command.dueDate) || "Hoje"}*`;
    return [
      `👶 *${parentTitle}*, confere antes de eu lançar:`,
      `• 📝 Despesa: *${command.name}*`,
      `• 💰 Valor: *${formatBRL(command.amount)}*`,
      `• 📅 Vencimento/Destino: ${venc}`,
      `• 🔁 Tipo: *${tipo}*`,
      `• 🏷️ Categoria: *${command.categoryName || "Geral"}*`,
      command.description ? `• 💬 Obs: _${command.description}_` : null,
      `\nResponde *"sim"* pra confirmar, *"cancelar"* pra descartar, ou me fala o que corrigir!`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (command.intent === "create_bills") {
    const total = command.bills.reduce((s, b) => s + b.amount, 0);
    const lines = command.bills.map((b, idx) => {
      const parc = b.isInstallment && b.totalInstallments ? ` (${b.startInstallment || 1}/${b.totalInstallments})` : "";
      const card = b.creditCardName ? ` • 💳 ${b.creditCardName}` : "";
      const obs = b.description ? ` _(${b.description})_` : "";
      return `${idx + 1}. *${b.name}* — *${formatBRL(b.amount)}*${parc}${card}${obs}`;
    });
    return [
      `👶 *${parentTitle}*, confere os *${command.bills.length} lançamentos* (Total: *${formatBRL(total)}*):`,
      lines.join("\n"),
      `\nResponde *"sim"* pra salvar todos, *"cancelar"* pra descartar, ou me fala o que ajustar!`,
    ].join("\n\n");
  }

  if (command.intent === "update_bill") {
    const changes: string[] = [];
    if (command.newName) changes.push(`• Novo nome: *${command.newName}*`);
    if (command.newAmount) changes.push(`• Novo valor: *${formatBRL(command.newAmount)}*`);
    if (command.newDueDate) changes.push(`• Nova data: *${fmtDate(command.newDueDate)}*`);
    if (command.newDueDay) changes.push(`• Novo dia: *${command.newDueDay}*`);
    return [
      `👶 *${parentTitle}*, confere a edição da conta *${command.billQuery}*:`,
      changes.join("\n") || "• (sem alterações identificadas)",
      `\nResponde *"sim"* pra confirmar, *"cancelar"* pra descartar, ou me fala o que ajustar!`,
    ].join("\n");
  }

  if (command.intent === "pay_bill") {
    return `👶 *${parentTitle}*, confirma marcar *${command.billQuery}* como *PAGA*${command.paymentMethod ? ` via *${command.paymentMethod.toUpperCase()}*` : ""}? Responde *"sim"* ou *"cancelar"*.`;
  }

  if (command.intent === "delete_bill") {
    return `👶 *${parentTitle}*, confirma *EXCLUIR* ${command.billQueries.map((q) => `*${q}*`).join(", ")}${command.deleteAllInstallments ? " *(todas as parcelas)*" : ""}? Responde *"sim"* ou *"cancelar"*.`;
  }

  if (command.intent === "create_income") {
    const tipo = command.isRecurring ? `Fixa (todo dia ${command.receiptDay || "?"})` : `Única (${fmtDate(command.date) || "Hoje"})`;
    return [
      `👶 *${parentTitle}*, confere a receita antes de salvar:`,
      `• 💵 Descrição: *${command.description}*`,
      `• 💰 Valor: *${formatBRL(command.amount)}*`,
      `• 🏦 Fonte: *${command.sourceName || "Padrão"}*`,
      `• 🔁 Tipo: *${tipo}*`,
      `\nResponde *"sim"* pra confirmar, *"cancelar"* pra descartar, ou me fala o que corrigir!`,
    ].join("\n");
  }

  if (command.intent === "update_income") {
    const changes: string[] = [];
    if (command.newDescription) changes.push(`• Nova descrição: *${command.newDescription}*`);
    if (command.newAmount) changes.push(`• Novo valor: *${formatBRL(command.newAmount)}*`);
    if (command.newSourceName) changes.push(`• Nova fonte: *${command.newSourceName}*`);
    if (command.newDate) changes.push(`• Nova data: *${fmtDate(command.newDate)}*`);
    if (command.newReceiptDay) changes.push(`• Novo dia: *${command.newReceiptDay}*`);
    return [
      `👶 *${parentTitle}*, confere a edição da receita *${command.incomeQuery}*:`,
      changes.join("\n"),
      `\nResponde *"sim"* pra confirmar ou *"cancelar"*!`,
    ].join("\n");
  }

  if (command.intent === "delete_income") {
    return `👶 *${parentTitle}*, confirma *EXCLUIR* a receita ${command.incomeQueries.map((q) => `*${q}*`).join(", ")}? Responde *"sim"* ou *"cancelar"*.`;
  }

  return `👶 *${parentTitle}*, confirma essa ação? Responde *"sim"* ou *"cancelar"*.`;
}

async function saveChatTurn(userId: string, phone: string, nome: string, userMsg: string, botReply: string) {
  await storage.createActivityLog(userId, {
    action: "whatsapp_chat",
    entityType: "whatsapp",
    entityId: null,
    message: userMsg.slice(0, 500),
    metadata: JSON.stringify({ phone, role: "user", nome }),
  });

  await storage.createActivityLog(userId, {
    action: "whatsapp_chat",
    entityType: "whatsapp",
    entityId: null,
    message: botReply.slice(0, 1500),
    metadata: JSON.stringify({ phone, role: "model", nome }),
  });
}

async function buildFinancialDataForAI(userId: string): Promise<FinancialData> {
  const today = getTodayBrazilISO();
  const refDate = new Date(today.year, today.month - 1, today.day);
  const [bills, incomes, categories, logs, incomeSources] = await Promise.all([
    storage.getBills(userId),
    storage.getIncomes(userId),
    storage.getCategories(userId),
    storage.getActivityLogs(userId, 15),
    storage.getIncomeSources(userId),
  ]);

  const isSameMonth = (dateVal: string | Date | null, monthIdx: number, yearVal: number) => {
    if (!dateVal) return false;
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return false;
    return d.getUTCMonth() === monthIdx && d.getUTCFullYear() === yearVal;
  };

  const calcMonth = (monthIdx: number, yearVal: number) => {
    const d = new Date(yearVal, monthIdx, 1);
    const mIncomes = incomes.filter((i) => i.isRecurring !== false || isSameMonth(i.date, monthIdx, yearVal));
    const mBills = bills.filter((b) => b.isRecurring !== false || isSameMonth(b.dueDate, monthIdx, yearVal));
    return {
      month: d.toLocaleString("pt-BR", { month: "short" }),
      income: mIncomes.reduce((s, i) => s + Number(i.amount || 0), 0),
      expenses: mBills.reduce((s, b) => s + Number(b.amount || 0), 0),
    };
  };

  const history = [];
  for (let i = 5; i >= 0; i--) {
    let m = refDate.getMonth() - i;
    let y = refDate.getFullYear();
    if (m < 0) {
      m += 12;
      y -= 1;
    }
    history.push(calcMonth(m, y));
  }

  const curMonth = refDate.getMonth();
  const curYear = refDate.getFullYear();
  const currentBills = bills.filter((b) => b.isRecurring !== false || isSameMonth(b.dueDate, curMonth, curYear));
  const currentIncomes = incomes.filter((i) => i.isRecurring !== false || isSameMonth(i.date, curMonth, curYear));

  const totalIncome = currentIncomes.reduce((s, i) => s + Number(i.amount || 0), 0);
  const totalExpenses = currentBills.reduce((s, b) => s + Number(b.amount || 0), 0);

  const nextMonthDate = new Date(curYear, curMonth + 1, 1);
  const nextM = nextMonthDate.getMonth();
  const nextY = nextMonthDate.getFullYear();
  const nextBills = bills.filter((b) => b.isRecurring !== false || isSameMonth(b.dueDate, nextM, nextY));
  const nextIncomes = incomes.filter((i) => i.isRecurring !== false || isSameMonth(i.date, nextM, nextY));

  const categoryStats = categories
    .map((c) => {
      const totalAmount = currentBills.filter((b) => b.categoryId === c.id).reduce((s, b) => s + Number(b.amount || 0), 0);
      return {
        name: c.name,
        totalAmount,
        percentage: totalExpenses > 0 ? (totalAmount / totalExpenses) * 100 : 0,
      };
    })
    .filter((c) => c.totalAmount > 0);

  return {
    monthlyIncome: totalIncome,
    monthlyExpenses: totalExpenses,
    bills: currentBills.map((b) => ({
      name: b.name,
      amount: Number(b.amount || 0),
      category: categories.find((c) => c.id === b.categoryId)?.name || "Geral",
      dueDay: b.dueDay || (b.dueDate ? new Date(b.dueDate).getUTCDate() : 1),
    })),
    incomes: currentIncomes.map((i) => ({
      source: incomeSources.find((s) => s.id === i.incomeSourceId)?.name || i.source || "Renda",
      amount: Number(i.amount || 0),
      date: i.date || "",
    })),
    nextMonth: {
      expenses: nextBills.reduce((s, b) => s + Number(b.amount || 0), 0),
      totalIncome: nextIncomes.reduce((s, i) => s + Number(i.amount || 0), 0),
      incomes: nextIncomes.map((i) => ({
        source: incomeSources.find((s) => s.id === i.incomeSourceId)?.name || i.source || "Renda Prevista",
        amount: Number(i.amount || 0),
      })),
      bills: nextBills.map((b) => ({
        name: b.name,
        amount: Number(b.amount || 0),
        dueDate: b.dueDate,
      })),
    },
    categories: categoryStats,
    history,
    logs: logs.map((l) => ({
      action: l.action,
      message: l.message,
      createdAt: l.createdAt,
    })),
  };
}

async function parseIntentWithAI(
  message: string,
  categories: string[],
  unpaidBillNames: string[],
  allBillsSummary: string[],
  incomesSummary: string[],
  incomeSourceNames: string[],
  history: ChatMessage[],
  parentTitle: string,
  pendingDraft?: ParsedCommand | null
): Promise<ParsedCommand> {
  const today = getTodayBrazilISO();

  const systemPrompt = `Você é o Pedrinho, filho bebê de 3 meses sarrista do Papai (Daniel) e da Mamãe (Kelly), interpretando comandos do WhatsApp para o Santos Finance.
Quem está falando agora: ${parentTitle}.

Analise o HISTÓRICO RECENTE + a MENSAGEM ATUAL e retorne UM JSON estrito seguindo exatamente um destes schemas:

1) Perguntar dados faltantes ou confirmar ambiguidade (USE SEMPRE que faltar algum detalhe obrigatório para a ação pedida, juntando histórico + mensagem atual):
   - Para CADASTRAR CONTA: precisa dos 4 itens -> Nome, Valor, Dia/data de vencimento, Tipo (única, fixa/todo mês, ou parcelada + nº parcelas).
   - Para CADASTRAR RECEITA: precisa dos 4 itens -> Descrição/origem (ex: Salário, Freela, Pix), Valor, Tipo (fixa todo mês ou única/avulsa), Dia/data do recebimento.
   - Para EDITAR CONTA ou RECEITA: precisa saber QUAL conta/receita e O QUE mudar (novo valor, nome ou data).
   - Para PAGAR CONTA: se não disse qual conta, pergunte qual.
   - Para APAGAR CONTA: se não disse qual conta, pergunte; se a conta na lista abaixo estiver marcada como "(parcelada)" e ${parentTitle} NÃO deixou claro se quer apagar só 1 parcela ou todas as parcelas, pergunte antes!
   - Para APAGAR RECEITA: se não disse qual receita, pergunte qual.
{
  "intent": "ask_info",
  "reply": "Pergunta CURTA (1-2 linhas) e sarrista do Pedrinho chamando de ${parentTitle}, pedindo APENAS o que falta"
}

2) Criar UMA conta/despesa (SOMENTE quando já tiver nome, valor, vencimento/cartão e tipo):
{
  "intent": "create_bill",
  "name": "Nome curto da conta",
  "amount": 150.00,
  "dueDay": 15,
  "dueDate": "YYYY-MM-DD",
  "isRecurring": false,
  "isInstallment": false,
  "totalInstallments": null,
  "startInstallment": 1,
  "categoryName": "Categoria mais próxima ou null",
  "description": "Observação opcional ou null",
  "creditCardName": "Nome do cartão de crédito/VR se for lançada em um cartão cadastrado, ou null"
}
2b) Criar VÁRIAS contas/despesas SEPARADAS (OBRIGATÓRIO quando houver 2 ou mais compras — ex: foto/PDF com vários itens ou usuário listando várias contas):
{
  "intent": "create_bills",
  "bills": [
    {
      "name": "Item 1",
      "amount": 50.00,
      "dueDate": "YYYY-MM-DD",
      "isRecurring": false,
      "isInstallment": false,
      "totalInstallments": null,
      "startInstallment": 1,
      "categoryName": "Categoria ou null",
      "description": "Observação do item 1 ou null",
      "creditCardName": "Nome do cartão/VR ou null"
    }
  ]
}
Regras CRÍTICAS para create_bill e create_bills:
- NUNCA junte ou some várias contas/compras em um único lançamento! Se o histórico tiver 4 compras lidas de um arquivo/print e ${parentTitle} mandar lançar todas no cartão X, use OBRIGATORIAMENTE "create_bills" com os 4 objetos separados!
- Se o histórico mostrar itens lidos de um arquivo/foto e ${parentTitle} apenas informou o cartão/destino mas ainda NÃO disse se quer colocar observação (nem disse "sem obs", "pode lançar", "só lança"), pergunte rapidamente com "ask_info" se quer adicionar alguma observação em algum dos itens antes de lançar separado!
- "10x de 200" -> isInstallment=true, totalInstallments=10, startInstallment=1, amount=200 (valor de cada parcela), isRecurring=false.
- "parcela 6/9" ou "6 de 9" -> isInstallment=true, startInstallment=6, totalInstallments=9.
- "fixa" / "todo mês" -> isRecurring=true, dueDay=dia (1..31).
- "dia 15" (única/parcelada) -> dueDate="${today.year}-${String(today.month).padStart(2, "0")}-15".
- Se ${parentTitle} mencionar um cartão de crédito ou VR cadastrado (ex: "no cartão Santander" ou "no VR"), preencha creditCardName com o nome do cartão (e NÃO precisa perguntar dia de vencimento, pois usa o vencimento do cartão!).

3) Editar conta existente (SOMENTE quando souber qual conta e pelo menos 1 campo novo):
{
  "intent": "update_bill",
  "billQuery": "Nome atual da conta",
  "newName": "Novo nome ou null",
  "newAmount": 250.00,
  "newDueDay": 10,
  "newDueDate": "YYYY-MM-DD ou null"
}

4) Marcar conta como paga:
{
  "intent": "pay_bill",
  "billQuery": "Nome aproximado da conta",
  "paymentMethod": "pix | credit_card | debit_card | cash | bank_slip | checking | null"
}

5) Apagar / excluir uma ou mais contas:
{
  "intent": "delete_bill",
  "billQueries": ["Nome da conta 1", "Nome da conta 2"],
  "deleteAllInstallments": false
}
Regras para delete_bill:
- Se pedir para apagar 2 ou mais contas (ou duplicadas), coloque cada item em billQueries (ex: ["Luz", "Internet"] ou ["Teste", "Teste"]).
- Se confirmar "todas as parcelas", use deleteAllInstallments=true.

6) Cadastrar receita / entrada (SOMENTE quando já tiver descrição, valor, tipo fixa/única e dia/data):
{
  "intent": "create_income",
  "description": "Descrição da receita",
  "amount": 1500.00,
  "sourceName": "Nome da fonte mais próxima ou null",
  "isRecurring": false,
  "receiptDay": 5,
  "date": "${today.iso}"
}
Regras para create_income:
- Se fixa/todo mês: isRecurring=true, receiptDay=dia (1..31), date=null.
- Se única/avulsa: isRecurring=false, date="YYYY-MM-DD" (se falar "hoje", use "${today.iso}").

7) Editar receita existente:
{
  "intent": "update_income",
  "incomeQuery": "Nome/descrição atual da receita",
  "newDescription": "Nova descrição ou null",
  "newAmount": 3500.00,
  "newSourceName": "Nova fonte ou null",
  "newReceiptDay": 5,
  "newDate": "YYYY-MM-DD ou null"
}

8) Apagar / excluir uma ou mais receitas:
{
  "intent": "delete_income",
  "incomeQueries": ["Nome da receita 1"]
}

9) Consultar resumo / quanto falta pagar no mês:
{ "intent": "summary" }

10) Pergunta aberta ou continuação de conversa SOBRE AS FINANÇAS:
{ "intent": "question" }

11) Ajuda ou saudação chamando o Pedrinho (ex: "oi pedrinho", "pedrinho", "ajuda"):
{ "intent": "help" }

12) Mensagem aleatória sem relação com finanças e sem chamar o Pedrinho:
{ "intent": "ignore" }

Regras CRÍTICAS para update_bill:
- Preencha APENAS o(s) campo(s) que ${parentTitle} pediu explicitamente para alterar! Deixe os demais como null (NUNCA invente ou altere newDueDate/newDueDay se ${parentTitle} só pediu para corrigir o valor ou o nome!).
- Se ${parentTitle} estiver corrigindo um RASCUNHO PENDENTE abaixo, retorne o MESMO intent do rascunho alterando SOMENTE o campo corrigido e preservando TODOS os outros campos idênticos!

${pendingDraft ? `RASCUNHO PENDENTE AGUARDANDO CONFIRMAÇÃO (se ${parentTitle} estiver corrigindo algum dado, mantenha TODOS os outros campos deste rascunho intactos e mude só o que ele pediu!):\n${JSON.stringify(pendingDraft, null, 2)}\n` : ""}
Histórico recente da conversa (JUNTE informações das mensagens anteriores para completar o comando!):
${history.length > 0 ? history.map((h) => `${h.role === "user" ? parentTitle : "Pedrinho"}: ${h.content}`).join("\n") : "Nenhum"}

Data de hoje (Brasil): ${today.iso}.
Categorias de contas: ${categories.join(", ") || "Geral"}.
Fontes de receita: ${incomeSourceNames.join(", ") || "Outros"}.
Contas pendentes neste mês: ${unpaidBillNames.slice(0, 25).join(", ") || "Nenhuma"}.
Todas as contas cadastradas: ${allBillsSummary.slice(0, 35).join(" | ") || "Nenhuma"}.
Receitas cadastradas: ${incomesSummary.slice(0, 25).join(" | ") || "Nenhuma"}.
Responda APENAS com JSON válido, sem markdown.`;

  const parseRaw = (raw: string): ParsedCommand => {
    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned);
    return commandSchema.parse(parsed);
  };

  // 1. Tentar Gemini primeiro
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
        },
        contents: `Mensagem do WhatsApp: "${message}"`,
      });
      if (response.text) {
        return parseRaw(response.text);
      }
    } catch (err: any) {
      console.warn("[WhatsApp Command] Gemini falhou, tentando Groq:", err?.message || err);
    }
  }

  // 2. Fallback automático para Groq
  if (groqApiKey) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${groqApiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Mensagem do WhatsApp: "${message}"` },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      throw new Error(`Groq error ${res.status}`);
    }
    const payload = await res.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (content) {
      return parseRaw(content);
    }
  }

  return { intent: "help" };
}

async function getMonthRemainingSummary(userId: string) {
  const today = getTodayBrazilISO();
  const [bills, transactions] = await Promise.all([
    storage.getBills(userId),
    storage.getTransactions(userId, today.month, today.year),
  ]);

  const monthBills = bills
    .filter((b) => {
      const isRec = b.isRecurring !== false;
      if (isRec) return true;
      if (!b.dueDate) return false;
      const [y, m] = String(b.dueDate).split("T")[0].split("-").map(Number);
      return y === today.year && m === today.month;
    })
    .map((b) => {
      const isRec = b.isRecurring !== false;
      const isPaid = isRec
        ? transactions.some((t) => t.billId === b.id && t.month === today.month && t.year === today.year && t.isPaid)
        : Boolean(b.isPaid);
      return { ...b, isPaid };
    });

  const total = monthBills.reduce((s, b) => s + Number(b.amount || 0), 0);
  const paid = monthBills.filter((b) => b.isPaid).reduce((s, b) => s + Number(b.amount || 0), 0);
  const remaining = Math.max(0, total - paid);
  const unpaidBills = monthBills.filter((b) => !b.isPaid);

  return { total, paid, remaining, unpaidBills, totalCount: monthBills.length };
}

export async function processWhatsAppCommand(input: {
  numero: string;
  mensagem?: string;
  audioBase64?: string;
  audioMimeType?: string;
  mediaBase64?: string;
  mediaMimeType?: string;
  mediaFileName?: string;
}): Promise<{
  shouldReply: boolean;
  NumeroDestino: string;
  nome?: string;
  reply?: string;
  action?: string;
}> {
  const sender = findAuthorizedSender(input.numero);
  if (!sender) {
    return { shouldReply: false, NumeroDestino: "" };
  }

  const parentTitle = getParentTitle(sender.nome);
  let text = String(input.mensagem || "").trim();

  if (!text && input.audioBase64) {
    try {
      text = await transcribeWhatsAppAudio(input.audioBase64, input.audioMimeType);
    } catch (err) {
      console.error("[WhatsApp Audio] Erro ao transcrever áudio:", err);
      return {
        shouldReply: true,
        NumeroDestino: sender.numero,
        nome: sender.nome,
        reply: `👶 Não consegui ouvir esse áudio direito, *${parentTitle}*! Manda de novo mais pertinho ou por texto 🍼`,
        action: "audio_error",
      };
    }
  }

  const userId = "1"; // Contexto familiar compartilhado (FAMILY_IDS [1, 2])
  const [categories, summaryBefore, chatHistory, allBills, allIncomes, incomeSources, pendingAction] = await Promise.all([
    storage.getCategories(userId),
    getMonthRemainingSummary(userId),
    getRecentChatHistory(userId, sender.numero, 16),
    storage.getBills(userId),
    storage.getIncomes(userId),
    storage.getIncomeSources(userId),
    getPendingAction(userId, sender.numero),
  ]);

  // Suporte a foto/PDF de boleto, nota fiscal, comprovante ou fatura via WhatsApp
  if (input.mediaBase64) {
    try {
      const cleanBase64 = input.mediaBase64.replace(/^data:[^;]+;base64,/, "").trim();
      const buffer = Buffer.from(cleanBase64, "base64");
      if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
        return {
          shouldReply: true,
          NumeroDestino: sender.numero,
          nome: sender.nome,
          reply: `👶 Esse arquivo passou de 10 MB ou veio vazio, *${parentTitle}*! Tenta mandar um print mais leve ou o PDF direto 🍼`,
          action: "media_error",
        };
      }

      const { parseInvoiceWithAI } = await import("./invoiceParserService");
      const { findDuplicateBill } = await import("./billDeduplication");
      const todayInfo = getTodayBrazilISO();

      const extracted = await parseInvoiceWithAI({
        file: {
          buffer,
          mimeType: input.mediaMimeType || "application/pdf",
          originalName: input.mediaFileName || (input.mediaMimeType?.includes("pdf") ? "conta.pdf" : "conta.jpg"),
        },
        categories: categories.map((c) => ({ id: c.id, name: c.name })),
        defaultYear: todayInfo.year,
      });

      if (!extracted || extracted.length === 0) {
        return {
          shouldReply: true,
          NumeroDestino: sender.numero,
          nome: sender.nome,
          reply: `👶 Olhei esse arquivo com lupa, *${parentTitle}*, mas não consegui achar nenhum valor de conta nele! Tenta mandar uma foto mais nítida ou o PDF 🍼`,
          action: "media_empty",
        };
      }

      const cardNames = allBills
        .filter((b) => b.isCreditCard)
        .map((b) => (b.cardType === "benefit" ? `${b.name} (VR)` : b.name));
      const cardsHint = cardNames.length > 0 ? ` (${cardNames.join(", ")})` : "";

      // Caso 1: Fatura grande (> 10 itens) -> resume e recomenda importar no site
      if (extracted.length > 10) {
        const total = extracted.reduce((s, i) => s + i.amount, 0);
        const reply = [
          `👶 *${parentTitle}*, li esse arquivo e achei *${extracted.length} lançamentos* somando *${formatBRL(total)}*!`,
          `Como é uma fatura grandona, sobe ela em *Despesas → Importar Fatura* no site pra marcar só as suas compras, escolher o cartão e colocar observação sem duplicar nada 😉`,
        ].join("\n\n");
        await saveChatTurn(userId, sender.numero, sender.nome, `[Arquivo: ${input.mediaFileName || "fatura"}] ${text}`, reply);
        return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, reply, action: "media_large_invoice" };
      }

      // Caso 2: 1 item (boleto, nota, print de compra) -> checa duplicidade e pergunta lacunas
      if (extracted.length === 1) {
        const item = extracted[0];
        const catName = categories.find((c) => c.id === item.categoryId)?.name || "Geral";
        const dueOrDate = item.purchaseDate || todayInfo.iso;
        const formattedDate = dueOrDate.split("-").reverse().join("/");
        const parcLabel = item.totalInstallments > 1 ? ` • Parcela ${item.currentInstallment}/${item.totalInstallments}` : "";

        const dup = findDuplicateBill(allBills, {
          name: item.name,
          amount: item.amount,
          dueDate: dueOrDate,
          parentBillId: null,
          currentInstallment: item.totalInstallments > 1 ? item.currentInstallment : null,
          totalInstallments: item.totalInstallments > 1 ? item.totalInstallments : null,
        });

        const captionNote = text ? `\n📝 Legenda enviada: "${text}"` : "";
        const contextMsg = `[Arquivo lido: "${item.name}", valor ${formatBRL(item.amount)}, data ${dueOrDate}, categoria ${catName}${parcLabel}${dup ? `, DUPLICADA_COM_ID_${dup.id}_VALOR_${dup.amount}` : ""}] ${text}`;

        const lines: string[] = [
          `👶 *${parentTitle}*, li seu arquivo! Olha o que encontrei:`,
          `• *${item.name}* — *${formatBRL(item.amount)}*${parcLabel}`,
          `• 📅 Data/Venc.: *${formattedDate}* • 🏷️ ${catName}${captionNote}`,
        ];

        if (dup) {
          lines.push(
            `\n⚠️ *Atenção:* já existe uma conta parecida neste mês (*${dup.name}* — ${formatBRL(Number(dup.amount))}). Quer que eu *atualize* ela com esses dados ou *ignore*?`
          );
        } else {
          lines.push(
            `\nMe confirma só o que falta pra eu lançar certinho:\n1️⃣ Vai como *conta avulsa* ou em algum *cartão/VR*${cardsHint}?\n2️⃣ Quer adicionar alguma *observação* (ex: do que se trata)?\n_(Se tiver tudo certo como avulsa, só responder "pode lançar"!)_`
          );
        }

        const reply = lines.join("\n");
        await saveChatTurn(userId, sender.numero, sender.nome, contextMsg, reply);
        return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, reply, action: "media_parsed" };
      }

      // Caso 3: 2 a 10 itens (print com algumas compras)
      const total = extracted.reduce((s, i) => s + i.amount, 0);
      const itemLines = extracted.map((it, idx) => {
        const parc = it.totalInstallments > 1 ? ` (${it.currentInstallment}/${it.totalInstallments})` : "";
        const dup = findDuplicateBill(allBills, {
          name: it.name,
          amount: it.amount,
          dueDate: it.purchaseDate || todayInfo.iso,
          parentBillId: null,
          currentInstallment: it.totalInstallments > 1 ? it.currentInstallment : null,
          totalInstallments: it.totalInstallments > 1 ? it.totalInstallments : null,
        });
        return `${idx + 1}. *${it.name}* — ${formatBRL(it.amount)}${parc}${dup ? " ⚠️ _(já existe)_" : ""}`;
      });

      const structuredItemsSummary = extracted
        .map((it, idx) => {
          const catName = categories.find((c) => c.id === it.categoryId)?.name || "Geral";
          const parc = it.totalInstallments > 1 ? ` parcela ${it.currentInstallment}/${it.totalInstallments}` : " à vista";
          return `#${idx + 1}: nome="${it.name}", valor=${it.amount.toFixed(2)}, data=${it.purchaseDate || todayInfo.iso},${parc}, categoria=${catName}`;
        })
        .join(" | ");

      const reply = [
        `👶 *${parentTitle}*, achei *${extracted.length} lançamentos separados* (Total: *${formatBRL(total)}*):`,
        itemLines.join("\n"),
        `Me diz:\n1️⃣ Quais quer lançar e em qual *cartão/VR*${cardsHint} (ou *avulsa*)?\n2️⃣ Quer colocar alguma *observação* em algum item (ex: "item 1 é tênis")? _(Se não precisar, só avisar "sem obs" que lanço cada um separado!)_`,
      ].join("\n\n");

      await saveChatTurn(
        userId,
        sender.numero,
        sender.nome,
        `[Arquivo com ${extracted.length} itens SEPARADOS: ${structuredItemsSummary}] ${text}`,
        reply
      );
      return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, reply, action: "media_parsed_multi" };
    } catch (err) {
      console.error("[WhatsApp Media] Erro ao analisar arquivo:", err);
      return {
        shouldReply: true,
        NumeroDestino: sender.numero,
        nome: sender.nome,
        reply: `👶 Deu um tropeço pra ler esse arquivo, *${parentTitle}*! Tenta mandar de novo ou sobe em *Importar Fatura* no site 🍼`,
        action: "media_error",
      };
    }
  }

  if (!text || text.length > 500) {
    return { shouldReply: false, NumeroDestino: sender.numero };
  }

  const allBillsSummary = Array.from(
    new Map(
      allBills
        .filter((b) => !b.parentBillId)
        .map((b) => {
          const key = normalizeText(b.name);
          const tag = b.isCreditCard
            ? b.cardType === "benefit"
              ? " (VALE/BENEFÍCIO VR)"
              : " (CARTÃO DE CRÉDITO)"
            : b.isInstallment && b.totalInstallments
              ? " (parcelada)"
              : b.isRecurring !== false
                ? " (fixa)"
                : "";
          return [key, `${b.name}${tag}`];
        })
    ).values()
  );

  const incomesSummary = allIncomes.map((i) => {
    const label = i.description || i.source || "Receita";
    const tag = i.isRecurring !== false ? " (fixa)" : "";
    return `${label} - ${formatBRL(Number(i.amount || 0))}${tag}`;
  });

  let command: ParsedCommand;
  let confirmedExecution = false;

  if (pendingAction && isConfirmationMessage(text)) {
    await clearPendingAction(userId, sender.numero, sender.nome);
    command = pendingAction.command;
    confirmedExecution = true;
  } else if (pendingAction && isCancellationMessage(text)) {
    await clearPendingAction(userId, sender.numero, sender.nome);
    const reply = `👶 Beleza, *${parentTitle}*! Cancelei e não salvei nada no sistema 🍼`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      reply,
      action: "cancelled",
    };
  } else {
    try {
      command = await parseIntentWithAI(
        text,
        categories.map((c) => c.name),
        summaryBefore.unpaidBills.map((b) => b.name),
        allBillsSummary,
        incomesSummary,
        incomeSources.map((s) => s.name),
        chatHistory,
        parentTitle,
        pendingAction?.command ?? null
      );
    } catch (err) {
      console.error("[WhatsApp Command] Erro ao interpretar comando:", err);
      return {
        shouldReply: true,
        NumeroDestino: sender.numero,
        nome: sender.nome,
        reply: `👶 Ops, *${parentTitle}*, deu um cochilo aqui! Manda de novo bem curtinho. 🍼`,
        action: "error",
      };
    }
  }

  // Portão de confirmação: NUNCA grava/altera/apaga no banco antes de validar os dados com o usuário
  if (!confirmedExecution && WRITE_INTENTS.has(command.intent)) {
    await savePendingAction(userId, sender.numero, sender.nome, command, text);
    const previewReply = buildConfirmationPreview(command, parentTitle);
    await saveChatTurn(userId, sender.numero, sender.nome, text, previewReply);
    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      reply: previewReply,
      action: "confirm_pending",
    };
  }

  if (command.intent === "ignore") {
    return { shouldReply: false, NumeroDestino: sender.numero, nome: sender.nome, action: "ignore" };
  }

  if (command.intent === "ask_info") {
    const reply = `👶 ${command.reply}`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, command.reply);
    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      reply,
      action: "ask_info",
    };
  }

  if (command.intent === "question") {
    const financialData = await buildFinancialDataForAI(userId);
    const aiAnswer = await getAIChatResponse(text, financialData, chatHistory, parentTitle);
    const reply = `👶 ${aiAnswer}`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, aiAnswer);

    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      reply,
      action: "question",
    };
  }

  if (command.intent === "help") {
    const reply = `👶 Oi, *${parentTitle}*! Pedrinho na área 🍼 Pode mandar: cadastrar/editar/pagar/apagar contas, cadastrar/editar/apagar receitas ou perguntar qualquer coisa das nossas finanças!`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      action: "help",
      reply,
    };
  }

  const today = getTodayBrazilISO();

  if (command.intent === "summary") {
    const nextUnpaid = summaryBefore.unpaidBills
      .slice(0, 6)
      .map((b) => {
        const due = b.dueDate
          ? String(b.dueDate).split("T")[0].split("-").reverse().slice(0, 2).join("/")
          : `dia ${b.dueDay}`;
        const inst = b.isInstallment && b.totalInstallments ? ` • Parcela ${b.currentInstallment || 1}/${b.totalInstallments}` : "";
        return `• *${b.name}* — ${formatBRL(Number(b.amount))} (${due}${inst})`;
      })
      .join("\n");

    const reply = [
      `👶 *${parentTitle}*, falta pagar *${formatBRL(summaryBefore.remaining)}* (já pago: ${formatBRL(summaryBefore.paid)}):`,
      nextUnpaid || `🎉 Tudo quitado! Sobrou pro meu leitinho 🍼`,
    ].join("\n");

    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
    return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, reply, action: "summary" };
  }

  if (command.intent === "create_bills") {
    const { findDuplicateBill } = await import("./billDeduplication");
    const pad = (n: number) => String(n).padStart(2, "0");
    const summaryLines: string[] = [];
    let createdTotal = 0;
    let updatedTotal = 0;
    let skippedTotal = 0;

    for (const item of command.bills) {
      const matchedCategory = item.categoryName
        ? categories.find((c) => normalizeText(c.name).includes(normalizeText(item.categoryName!)))
        : undefined;
      const categoryId = matchedCategory?.id ?? categories[0]?.id ?? null;

      const matchedCard = item.creditCardName
        ? allBills.find(
            (b) =>
              b.isCreditCard &&
              (normalizeText(b.name).includes(normalizeText(item.creditCardName!)) ||
                normalizeText(item.creditCardName!).includes(normalizeText(b.name)))
          )
        : undefined;
      const parentBillId = matchedCard?.id ?? null;
      const cardTag = matchedCard ? ` (${matchedCard.name})` : "";
      const amountStr = item.amount.toFixed(2);
      const defaultCardDueDate = matchedCard
        ? `${today.year}-${pad(today.month)}-${pad(Math.min(matchedCard.dueDay || today.day, 28))}`
        : today.iso;

      // Para cartão de crédito/VR, sempre ancora no mês atual usando o dia de vencimento do cartão
      const startIso = matchedCard ? defaultCardDueDate : (item.dueDate || defaultCardDueDate);
      const [y, m, d] = startIso.split("-").map(Number);
      const startDate = new Date(y, m - 1, d);
      const isInst = Boolean(item.isInstallment && item.totalInstallments && item.totalInstallments >= 2);
      const totalInst = isInst ? item.totalInstallments! : 1;
      const startInst = isInst ? Math.min(Math.max(Number(item.startInstallment || 1), 1), totalInst) : 1;

      const baseDesc = matchedCard
        ? `Compra no ${matchedCard.name} via WhatsApp`
        : `Lançado via WhatsApp por ${sender.nome}`;
      const desc = item.description?.trim() ? `${item.description.trim()} • ${baseDesc}` : baseDesc;

      let itemCreated = 0;
      let itemUpdated = 0;
      let itemSkipped = 0;

      for (let inst = startInst; inst <= totalInst; inst++) {
        const monthOffset = inst - startInst;
        const nextDate = addMonths(startDate, monthOffset);
        const nextDateStr = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(nextDate.getDate())}`;

        const existingDup = findDuplicateBill(allBills, {
          name: item.name,
          amount: item.amount,
          dueDate: nextDateStr,
          parentBillId,
          currentInstallment: isInst ? inst : null,
          totalInstallments: isInst ? totalInst : null,
        });

        if (existingDup) {
          const changed =
            Math.abs(Number(existingDup.amount || 0) - item.amount) >= 0.01 ||
            (categoryId !== null && existingDup.categoryId !== categoryId) ||
            (Boolean(item.description?.trim()) && existingDup.description !== desc);
          if (changed) {
            await storage.updateBill(existingDup.id, {
              amount: amountStr,
              categoryId: categoryId ?? existingDup.categoryId,
              description: item.description?.trim() ? desc : existingDup.description,
            });
            itemUpdated++;
            updatedTotal++;
          } else {
            itemSkipped++;
            skippedTotal++;
          }
          continue;
        }

        const created = await storage.createBill(userId, {
          categoryId,
          name: item.name,
          description: desc,
          amount: amountStr,
          dueDay: nextDate.getDate(),
          dueDate: nextDateStr,
          isRecurring: false,
          isInstallment: isInst,
          totalInstallments: isInst ? totalInst : null,
          currentInstallment: isInst ? inst : null,
          originalAmount: isInst ? (item.amount * totalInst).toFixed(2) : null,
          recurringStartDate: null,
          recurringEndDate: null,
          isCreditCard: false,
          parentBillId,
        });
        allBills.push(created);
        itemCreated++;
        createdTotal++;
      }

      const parcLabel = isInst ? ` • ${startInst}/${totalInst}` : "";
      const obsLabel = item.description?.trim() ? ` _(${item.description.trim()})_` : "";
      const statusIcon = itemCreated > 0 ? "✅" : itemUpdated > 0 ? "🔄" : "ℹ️";
      summaryLines.push(`${statusIcon} *${item.name}* — *${formatBRL(item.amount)}*${parcLabel}${cardTag}${obsLabel}`);
    }

    await storage.createActivityLog(userId, {
      action: "create",
      entityType: "bill",
      entityId: null,
      message: `[WhatsApp - ${sender.nome}] Lote de ${command.bills.length} lançamento(s) separados (${createdTotal} criada(s), ${updatedTotal} atualizada(s), ${skippedTotal} ignorada(s))`,
    });

    const reply = [
      `👶 Pronto, *${parentTitle}*! Lancei cada conta *separadinha*:`,
      summaryLines.join("\n"),
      `_(${createdTotal} criada(s)${updatedTotal > 0 ? `, ${updatedTotal} atualizada(s)` : ""}${skippedTotal > 0 ? `, ${skippedTotal} já existente(s) ignorada(s)` : ""})_ 🍼`,
    ].join("\n");

    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      action: "create_bills",
      reply,
    };
  }

  if (command.intent === "create_bill") {
    const matchedCategory = command.categoryName
      ? categories.find((c) => normalizeText(c.name).includes(normalizeText(command.categoryName!)))
      : undefined;
    const categoryId = matchedCategory?.id ?? categories[0]?.id ?? null;

    const matchedCard = command.creditCardName
      ? allBills.find(
          (b) =>
            b.isCreditCard &&
            (normalizeText(b.name).includes(normalizeText(command.creditCardName!)) ||
              normalizeText(command.creditCardName!).includes(normalizeText(b.name)))
        )
      : undefined;
    const parentBillId = matchedCard?.id ?? null;
    const cardTag = matchedCard ? ` • 💳 *${matchedCard.name}*` : "";

    const amountStr = command.amount.toFixed(2);
    const pad = (n: number) => String(n).padStart(2, "0");
    const defaultCardDueDate = matchedCard
      ? `${today.year}-${pad(today.month)}-${pad(Math.min(matchedCard.dueDay || today.day, 28))}`
      : today.iso;

    if (command.isInstallment && command.totalInstallments && command.totalInstallments >= 2) {
      const { findDuplicateBill } = await import("./billDeduplication");
      const startIso = command.dueDate || defaultCardDueDate;
      const [y, m, d] = startIso.split("-").map(Number);
      const startDate = new Date(y, m - 1, d);
      const totalInst = command.totalInstallments;
      const startInst = Math.min(Math.max(Number(command.startInstallment || 1), 1), totalInst);

      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      for (let inst = startInst; inst <= totalInst; inst++) {
        const monthOffset = inst - startInst;
        const nextDate = addMonths(startDate, monthOffset);
        const nextDateStr = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(nextDate.getDate())}`;
        const desc = command.description || (matchedCard ? `Compra no ${matchedCard.name} via WhatsApp` : `Lançado via WhatsApp por ${sender.nome}`);

        const existingDup = findDuplicateBill(allBills, {
          name: command.name,
          amount: command.amount,
          dueDate: nextDateStr,
          parentBillId,
          currentInstallment: inst,
          totalInstallments: totalInst,
        });

        if (existingDup) {
          const changed =
            Math.abs(Number(existingDup.amount || 0) - command.amount) >= 0.01 ||
            (categoryId !== null && existingDup.categoryId !== categoryId) ||
            (Boolean(command.description) && existingDup.description !== desc);
          if (changed) {
            await storage.updateBill(existingDup.id, {
              amount: amountStr,
              categoryId: categoryId ?? existingDup.categoryId,
              description: command.description ? desc : existingDup.description,
            });
            updatedCount++;
          } else {
            skippedCount++;
          }
          continue;
        }

        const createdInst = await storage.createBill(userId, {
          categoryId,
          name: command.name,
          description: desc,
          amount: amountStr,
          dueDay: nextDate.getDate(),
          dueDate: nextDateStr,
          isRecurring: false,
          isInstallment: true,
          totalInstallments: totalInst,
          currentInstallment: inst,
          originalAmount: (command.amount * totalInst).toFixed(2),
          recurringStartDate: null,
          recurringEndDate: null,
          isCreditCard: false,
          parentBillId,
        });
        allBills.push(createdInst);
        createdCount++;
      }

      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "bill",
        entityId: null,
        message: `[WhatsApp - ${sender.nome}] Conta parcelada "${command.name}" (${startInst}/${totalInst}..${totalInst}/${totalInst} de ${formatBRL(command.amount)} • ${createdCount} criada(s), ${updatedCount} atualizada(s), ${skippedCount} ignorada(s))${matchedCard ? ` no ${matchedCard.name}` : ""}`,
      });

      const upsertNote =
        createdCount === 0 && updatedCount === 0
          ? `ℹ️ *${command.name}* já estava cadastrada neste mês com os mesmos dados — ignorei pra não duplicar!`
          : updatedCount > 0 && createdCount === 0
            ? `🔄 *${command.name}* já existia e foi *atualizada* (${updatedCount} parcela(s)) para *${formatBRL(command.amount)}*${cardTag}!`
            : `✅ *${command.name}* — *${formatBRL(command.amount)}*${cardTag} • Venc. ${startIso.split("-").reverse().join("/")} • *Parcela ${startInst} de ${totalInst}*${updatedCount > 0 ? ` (${updatedCount} atualizada(s))` : ""}.\n👶 Anotado, *${parentTitle}*! Maneira nas parcelas pro meu leitinho não faltar 🍼`;
      await saveChatTurn(userId, sender.numero, sender.nome, text, upsertNote);

      return {
        shouldReply: true,
        NumeroDestino: sender.numero,
        nome: sender.nome,
        action: "create_bill",
        reply: upsertNote,
      };
    }

    const isRec = matchedCard ? false : Boolean(command.isRecurring);
    const dueDateStr = isRec ? null : command.dueDate || defaultCardDueDate;
    const dueDayVal = command.dueDay || (dueDateStr ? Number(dueDateStr.split("-")[2]) : today.day);
    const desc = command.description || (matchedCard ? `Compra no ${matchedCard.name} via WhatsApp` : `Lançado via WhatsApp por ${sender.nome}`);

    // Upsert inteligente: evita duplicar se já existir conta igual no mesmo mês/destino
    if (dueDateStr) {
      const { findDuplicateBill } = await import("./billDeduplication");
      const existingDup = findDuplicateBill(allBills, {
        name: command.name,
        amount: command.amount,
        dueDate: dueDateStr,
        parentBillId,
      });

      if (existingDup) {
        const changed =
          Math.abs(Number(existingDup.amount || 0) - command.amount) >= 0.01 ||
          (categoryId !== null && existingDup.categoryId !== categoryId) ||
          (Boolean(command.description) && existingDup.description !== desc);

        if (changed) {
          await storage.updateBill(existingDup.id, {
            amount: amountStr,
            categoryId: categoryId ?? existingDup.categoryId,
            description: command.description ? desc : existingDup.description,
          });
          const reply = `🔄 *${existingDup.name}* já existia neste mês — atualizei para *${formatBRL(command.amount)}*${cardTag} em vez de duplicar! 👶`;
          await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
          return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, action: "update_bill", reply };
        }

        const reply = `ℹ️ *${existingDup.name}* (${formatBRL(Number(existingDup.amount))}) já estava cadastrada neste mês — ignorei pra não duplicar, *${parentTitle}*! 👶`;
        await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
        return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, action: "skip_duplicate", reply };
      }
    }

    const created = await storage.createBill(userId, {
      categoryId,
      name: command.name,
      description: desc,
      amount: amountStr,
      dueDay: dueDayVal,
      dueDate: dueDateStr,
      isRecurring: isRec,
      isInstallment: false,
      totalInstallments: null,
      currentInstallment: null,
      originalAmount: null,
      recurringStartDate: null,
      recurringEndDate: null,
      isCreditCard: false,
      parentBillId,
    });

    await storage.createActivityLog(userId, {
      action: "create",
      entityType: "bill",
      entityId: created.id,
      message: `[WhatsApp - ${sender.nome}] Conta "${created.name}" (${formatBRL(command.amount)}) criada${matchedCard ? ` no ${matchedCard.name}` : ""}`,
    });

    const tipoLabel = isRec ? `Fixa (dia ${dueDayVal})` : `Venc. ${dueDateStr!.split("-").reverse().join("/")}`;
    let balanceNote = "";
    if (matchedCard && matchedCard.cardType === "benefit") {
      const monthSpent =
        allBills
          .filter((b) => {
            if (b.parentBillId !== matchedCard.id || !b.dueDate) return false;
            const [yStr, mStr] = String(b.dueDate).split("T")[0].split("-");
            return Number(yStr) === today.year && Number(mStr) === today.month;
          })
          .reduce((sum, b) => sum + Number(b.amount || 0), 0) + command.amount;
      const remainingVr = Math.max(0, Number(matchedCard.amount || 0) - monthSpent);
      balanceNote = ` • Saldo VR: *${formatBRL(remainingVr)}*`;
    }
    const reply = `✅ *${created.name}* — *${formatBRL(command.amount)}*${cardTag} • ${tipoLabel}${balanceNote}.\n👶 Cadastrado, *${parentTitle}*! Economiza aí pras minhas fraldas 😎`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);

    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      action: "create_bill",
      reply,
    };
  }

  if (command.intent === "pay_bill") {
    const queryNorm = normalizeText(command.billQuery);
    const targetBill =
      summaryBefore.unpaidBills.find((b) => normalizeText(b.name) === queryNorm) ||
      summaryBefore.unpaidBills.find((b) => normalizeText(b.name).includes(queryNorm)) ||
      summaryBefore.unpaidBills.find((b) => queryNorm.includes(normalizeText(b.name)));

    if (!targetBill) {
      const suggestions = summaryBefore.unpaidBills
        .slice(0, 5)
        .map((b) => `• ${b.name} (${formatBRL(Number(b.amount))})`)
        .join("\n");

      return {
        shouldReply: true,
        NumeroDestino: sender.numero,
        nome: sender.nome,
        action: "pay_bill_not_found",
        reply: `👶 Não achei *"${command.billQuery}"* pendente, *${parentTitle}*.${suggestions ? `\n${suggestions}` : ""}`,
      };
    }

    const method = command.paymentMethod || "pix";
    const isRecurring = targetBill.isRecurring !== false;

    if (isRecurring) {
      await storage.createTransaction(userId, {
        billId: targetBill.id,
        type: "expense",
        amount: String(targetBill.amount),
        date: today.iso,
        month: today.month,
        year: today.year,
        isPaid: true,
      } as any);
    } else {
      await storage.updateBill(String(targetBill.id), {
        isPaid: true,
        paymentDate: today.iso,
        paymentMethod: method,
        paymentSource: `WhatsApp (${sender.nome})`,
      });
    }

    await storage.createActivityLog(userId, {
      action: "payment",
      entityType: "bill",
      entityId: targetBill.id,
      message: `[WhatsApp - ${sender.nome}] Conta "${targetBill.name}" (${formatBRL(Number(targetBill.amount))}) paga via ${method}`,
    });

    const summaryAfter = await getMonthRemainingSummary(userId);
    const instLabel =
      targetBill.isInstallment && targetBill.totalInstallments
        ? ` • Parcela ${targetBill.currentInstallment || 1}/${targetBill.totalInstallments}`
        : "";

    const reply = `✅ *${targetBill.name}* (${formatBRL(Number(targetBill.amount))}${instLabel}) paga via ${method.toUpperCase()}!\n👶 Boa, *${parentTitle}*! Falta *${formatBRL(summaryAfter.remaining)}* no mês 🍼`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);

    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      action: "pay_bill",
      reply,
    };
  }

  if (command.intent === "delete_bill") {
    const removedIds = new Set<number>();
    const deletedLabels: string[] = [];
    const notFoundQueries: string[] = [];

    for (const rawQuery of command.billQueries) {
      const qNorm = normalizeText(rawQuery);
      const remainingBills = allBills.filter((b) => !removedIds.has(b.id));

      const exactMatches = remainingBills.filter((b) => normalizeText(b.name) === qNorm);
      const partialMatches =
        exactMatches.length > 0
          ? exactMatches
          : remainingBills.filter(
              (b) => normalizeText(b.name).includes(qNorm) || qNorm.includes(normalizeText(b.name))
            );

      if (partialMatches.length === 0) {
        notFoundQueries.push(rawQuery);
        continue;
      }

      const targetsToDelete = command.deleteAllInstallments
        ? partialMatches.filter((b) => normalizeText(b.name) === normalizeText(partialMatches[0].name))
        : [partialMatches[0]];

      for (const bill of targetsToDelete) {
        const deleted = await storage.deleteBill(String(bill.id));
        if (deleted) {
          removedIds.add(bill.id);
          const due = bill.dueDate
            ? String(bill.dueDate).split("T")[0].split("-").reverse().slice(0, 2).join("/")
            : `dia ${bill.dueDay}`;
          const inst =
            bill.isInstallment && bill.totalInstallments
              ? ` • Parcela ${bill.currentInstallment || 1}/${bill.totalInstallments}`
              : "";
          deletedLabels.push(`• *${bill.name}* — ${formatBRL(Number(bill.amount))} (${due}${inst})`);
          await storage.createActivityLog(userId, {
            action: "delete",
            entityType: "bill",
            entityId: bill.id,
            message: `[WhatsApp - ${sender.nome}] Conta "${bill.name}" (${formatBRL(Number(bill.amount))}) excluída`,
          });
        }
      }
    }

    let reply: string;
    if (deletedLabels.length === 0) {
      reply = `👶 Não achei ${notFoundQueries.map((q) => `*"${q}"*`).join(", ")} no sistema, *${parentTitle}*. Confere o nome exato!`;
    } else {
      const parts = [
        `✅ Apaguei ${deletedLabels.length} conta${deletedLabels.length > 1 ? "s" : ""}:`,
        deletedLabels.join("\n"),
      ];
      if (notFoundQueries.length > 0) {
        parts.push(`⚠️ Não encontrei: ${notFoundQueries.join(", ")}`);
      }
      parts.push(`👶 Pronto, *${parentTitle}*! Menos boleto, mais leitinho 🍼`);
      reply = parts.join("\n");
    }

    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      action: deletedLabels.length > 0 ? "delete_bill" : "delete_bill_not_found",
      reply,
    };
  }

  if (command.intent === "update_bill") {
    const qNorm = normalizeText(command.billQuery);
    const targetBill =
      allBills.find((b) => normalizeText(b.name) === qNorm) ||
      allBills.find((b) => normalizeText(b.name).includes(qNorm)) ||
      allBills.find((b) => qNorm.includes(normalizeText(b.name)));

    if (!targetBill) {
      const reply = `👶 Não achei a conta *"${command.billQuery}"* pra editar, *${parentTitle}*. Confere o nome certinho!`;
      await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
      return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, action: "update_bill_not_found", reply };
    }

    const patch: Record<string, any> = {};
    if (command.newName) patch.name = command.newName;
    if (command.newAmount != null) patch.amount = command.newAmount.toFixed(2);
    if (command.newDueDate) {
      patch.dueDate = command.newDueDate;
      patch.dueDay = Number(command.newDueDate.split("-")[2]) || targetBill.dueDay;
    } else if (command.newDueDay != null) {
      patch.dueDay = command.newDueDay;
      if (targetBill.dueDate) {
        const parts = String(targetBill.dueDate).split("T")[0].split("-");
        if (parts.length === 3) {
          patch.dueDate = `${parts[0]}-${parts[1]}-${String(command.newDueDay).padStart(2, "0")}`;
        }
      }
    }

    const updated = await storage.updateBill(String(targetBill.id), patch);
    await storage.createActivityLog(userId, {
      action: "update",
      entityType: "bill",
      entityId: targetBill.id,
      message: `[WhatsApp - ${sender.nome}] Conta "${updated?.name || targetBill.name}" atualizada`,
    });

    const finalBill = updated || targetBill;
    const dueLabel = finalBill.dueDate
      ? `Venc. ${String(finalBill.dueDate).split("T")[0].split("-").reverse().join("/")}`
      : `Fixa (dia ${finalBill.dueDay})`;
    const instLabel =
      finalBill.isInstallment && finalBill.totalInstallments
        ? ` • Parcela ${finalBill.currentInstallment || 1}/${finalBill.totalInstallments}`
        : "";
    const reply = `✅ *${finalBill.name}* — *${formatBRL(Number(finalBill.amount))}* • ${dueLabel}${instLabel}.\n👶 Atualizado, *${parentTitle}*! Tô de olho em cada centavo 👀🍼`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
    return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, action: "update_bill", reply };
  }

  if (command.intent === "create_income") {
    const matchedSource = command.sourceName
      ? incomeSources.find((s) => normalizeText(s.name).includes(normalizeText(command.sourceName!)))
      : incomeSources[0];

    const isRec = Boolean(command.isRecurring);
    const incomeDate = isRec ? null : command.date || today.iso;
    const incomeReceiptDay = isRec
      ? command.receiptDay || (command.date ? Number(command.date.split("-")[2]) : today.day)
      : null;

    const createdIncome = await storage.createIncome(userId, {
      source: matchedSource?.name || command.sourceName || "Outros",
      incomeSourceId: matchedSource?.id ?? null,
      description: command.description,
      amount: command.amount.toFixed(2),
      isRecurring: isRec,
      receiptDay: incomeReceiptDay,
      date: incomeDate,
    });

    await storage.createActivityLog(userId, {
      action: "create",
      entityType: "income",
      entityId: createdIncome.id,
      message: `[WhatsApp - ${sender.nome}] Receita "${createdIncome.description}" (${formatBRL(command.amount)}) cadastrada`,
    });

    const whenLabel = isRec
      ? `Fixa (dia ${incomeReceiptDay})`
      : `Data ${incomeDate!.split("-").reverse().join("/")}`;
    const reply = `✅ *${createdIncome.description}* — *+${formatBRL(command.amount)}* • ${whenLabel}.\n👶 Aí sim, *${parentTitle}*! Já garante meu leitinho premium 🍼😎`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);

    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      action: "create_income",
      reply,
    };
  }

  if (command.intent === "update_income") {
    const qNorm = normalizeText(command.incomeQuery);
    const matchIncome = (i: typeof allIncomes[number]) => {
      const d = normalizeText(i.description || "");
      const s = normalizeText(i.source || "");
      return d === qNorm || s === qNorm || d.includes(qNorm) || s.includes(qNorm) || (d && qNorm.includes(d));
    };
    const targetIncome = allIncomes.find(matchIncome);

    if (!targetIncome) {
      const reply = `👶 Não achei a receita *"${command.incomeQuery}"* pra editar, *${parentTitle}*. Confere o nome!`;
      await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
      return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, action: "update_income_not_found", reply };
    }

    const patch: Record<string, any> = {};
    if (command.newDescription) patch.description = command.newDescription;
    if (command.newAmount != null) patch.amount = command.newAmount.toFixed(2);
    if (command.newSourceName) {
      const ms = incomeSources.find((s) => normalizeText(s.name).includes(normalizeText(command.newSourceName!)));
      patch.source = ms?.name || command.newSourceName;
      if (ms) patch.incomeSourceId = ms.id;
    }
    if (command.newDate) patch.date = command.newDate;
    if (command.newReceiptDay != null) patch.receiptDay = command.newReceiptDay;

    const updated = await storage.updateIncome(String(targetIncome.id), patch);
    await storage.createActivityLog(userId, {
      action: "update",
      entityType: "income",
      entityId: targetIncome.id,
      message: `[WhatsApp - ${sender.nome}] Receita "${updated?.description || targetIncome.description}" atualizada`,
    });

    const finalInc = updated || targetIncome;
    const whenLabel = finalInc.isRecurring !== false
      ? `Fixa (dia ${finalInc.receiptDay || 1})`
      : finalInc.date
        ? `Data ${String(finalInc.date).split("T")[0].split("-").reverse().join("/")}`
        : "";
    const reply = `✅ *${finalInc.description}* — *+${formatBRL(Number(finalInc.amount))}*${whenLabel ? ` • ${whenLabel}` : ""}.\n👶 Receita atualizada, *${parentTitle}*! 🍼`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
    return { shouldReply: true, NumeroDestino: sender.numero, nome: sender.nome, action: "update_income", reply };
  }

  if (command.intent === "delete_income") {
    const removedIds = new Set<number>();
    const deletedLabels: string[] = [];
    const notFoundQueries: string[] = [];

    for (const rawQuery of command.incomeQueries) {
      const qNorm = normalizeText(rawQuery);
      const remaining = allIncomes.filter((i) => !removedIds.has(i.id));
      const match =
        remaining.find((i) => normalizeText(i.description || "") === qNorm || normalizeText(i.source || "") === qNorm) ||
        remaining.find((i) => {
          const d = normalizeText(i.description || "");
          const s = normalizeText(i.source || "");
          return d.includes(qNorm) || s.includes(qNorm) || (d && qNorm.includes(d));
        });

      if (!match) {
        notFoundQueries.push(rawQuery);
        continue;
      }

      const deleted = await storage.deleteIncome(String(match.id));
      if (deleted) {
        removedIds.add(match.id);
        const when = match.isRecurring !== false
          ? `dia ${match.receiptDay || 1}`
          : match.date
            ? String(match.date).split("T")[0].split("-").reverse().slice(0, 2).join("/")
            : "avulsa";
        deletedLabels.push(`• *${match.description || match.source}* — ${formatBRL(Number(match.amount))} (${when})`);
        await storage.createActivityLog(userId, {
          action: "delete",
          entityType: "income",
          entityId: match.id,
          message: `[WhatsApp - ${sender.nome}] Receita "${match.description || match.source}" (${formatBRL(Number(match.amount))}) excluída`,
        });
      }
    }

    let reply: string;
    if (deletedLabels.length === 0) {
      reply = `👶 Não achei a receita ${notFoundQueries.map((q) => `*"${q}"*`).join(", ")}, *${parentTitle}*. Confere o nome!`;
    } else {
      const parts = [
        `✅ Apaguei ${deletedLabels.length} receita${deletedLabels.length > 1 ? "s" : ""}:`,
        deletedLabels.join("\n"),
      ];
      if (notFoundQueries.length > 0) {
        parts.push(`⚠️ Não encontrei: ${notFoundQueries.join(", ")}`);
      }
      parts.push(`👶 Feito, *${parentTitle}*! Só não apaga a verba do meu leitinho hein 😅🍼`);
      reply = parts.join("\n");
    }

    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);
    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      action: deletedLabels.length > 0 ? "delete_income" : "delete_income_not_found",
      reply,
    };
  }

  return { shouldReply: false, NumeroDestino: sender.numero };
}
