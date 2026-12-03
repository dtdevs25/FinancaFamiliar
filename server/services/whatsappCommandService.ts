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
const GEMINI_MODEL = "gemini-2.5-flash";

const ai = geminiApiKey ? new GoogleGenAI({ apiKey: geminiApiKey }) : null;

const commandSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("create_bill"),
    name: z.string().min(1).max(120),
    amount: z.number().positive().max(999999.99),
    dueDay: z.number().int().min(1).max(31).optional().nullable(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    isRecurring: z.boolean().optional().default(false),
    isInstallment: z.boolean().optional().default(false),
    totalInstallments: z.number().int().min(2).max(120).optional().nullable(),
    categoryName: z.string().optional().nullable(),
    description: z.string().max(255).optional().nullable(),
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
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  }),
  z.object({
    intent: z.literal("ask_bill_info"),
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

async function getRecentChatHistory(userId: string, phone: string, limit = 10): Promise<ChatMessage[]> {
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const rows = await db
    .select()
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.userId, parseInt(userId, 10)),
        eq(activityLogs.action, "whatsapp_chat"),
        gte(activityLogs.createdAt, twoHoursAgo)
      )
    )
    .orderBy(desc(activityLogs.createdAt))
    .limit(40);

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
  history: ChatMessage[],
  parentTitle: string
): Promise<ParsedCommand> {
  const today = getTodayBrazilISO();

  const systemPrompt = `Você é o Pedrinho, filho bebê de 3 meses sarrista do Papai (Daniel) e da Mamãe (Kelly), interpretando comandos do WhatsApp para o Santos Finance.
Quem está falando agora: ${parentTitle}.

Analise o HISTÓRICO RECENTE + a MENSAGEM ATUAL e retorne UM JSON estrito seguindo exatamente um destes schemas:

1) Perguntar dados faltantes para cadastrar conta (USE SEMPRE que ${parentTitle} quiser cadastrar uma conta e FALTAR qualquer um destes 4 itens, considerando também o histórico):
   - Nome da conta
   - Valor
   - Dia/data de vencimento
   - Tipo (única, fixa/todo mês, ou parcelada + quantas parcelas)
{
  "intent": "ask_bill_info",
  "reply": "Pergunta CURTA e sarrista do Pedrinho chamando de ${parentTitle}, pedindo APENAS o que falta"
}

2) Criar conta/despesa (SOMENTE quando já tiver os 4 itens: nome, valor, vencimento e tipo, juntando histórico + mensagem atual):
{
  "intent": "create_bill",
  "name": "Nome curto da conta",
  "amount": 150.00,
  "dueDay": 15,
  "dueDate": "YYYY-MM-DD",
  "isRecurring": false,
  "isInstallment": false,
  "totalInstallments": null,
  "categoryName": "Categoria mais próxima ou null",
  "description": "Observação opcional ou null"
}
Regras para create_bill:
- Se falar "10x de 200", use isInstallment=true, totalInstallments=10, amount=200 (valor de cada parcela), isRecurring=false.
- Se falar "fixa" ou "todo mês", use isRecurring=true, dueDay=dia (1..31).
- Se falar "dia 15" (única/parcelada), monte dueDate="${today.year}-${String(today.month).padStart(2, "0")}-15".

3) Marcar conta como paga / lançar pagamento:
{
  "intent": "pay_bill",
  "billQuery": "Nome aproximado da conta",
  "paymentMethod": "pix | credit_card | debit_card | cash | bank_slip | checking | null"
}

4) Apagar / excluir / remover uma ou mais contas:
{
  "intent": "delete_bill",
  "billQueries": ["Nome da conta 1", "Nome da conta 2"],
  "deleteAllInstallments": false
}
Regras para delete_bill:
- Se pedir para apagar 2 ou mais contas (ou duplicadas), coloque cada item em billQueries (ex: ["Luz", "Internet"] ou ["Teste", "Teste"]).
- Se falar "apaga todas as parcelas de X", use deleteAllInstallments=true.

5) Cadastrar receita / entrada:
{
  "intent": "create_income",
  "description": "Descrição da receita",
  "amount": 1500.00,
  "sourceName": "Nome da fonte ou null",
  "isRecurring": false,
  "date": "${today.iso}"
}

6) Consultar resumo / quanto falta pagar no mês:
{ "intent": "summary" }

7) Pergunta aberta ou continuação de conversa SOBRE AS FINANÇAS (ex: "onde gastei mais?", "quanto gastei no mercado?", "e mês que vem?", "qual a maior conta?"):
{ "intent": "question" }

8) Ajuda ou saudação chamando o Pedrinho (ex: "oi pedrinho", "pedrinho", "ajuda"):
{ "intent": "help" }

9) Mensagem aleatória sem relação com finanças e sem chamar o Pedrinho:
{ "intent": "ignore" }

Histórico recente da conversa (JUNTE informações de cadastro de conta das mensagens anteriores!):
${history.length > 0 ? history.map((h) => `${h.role === "user" ? parentTitle : "Pedrinho"}: ${h.content}`).join("\n") : "Nenhum"}

Data de hoje (Brasil): ${today.iso}.
Categorias existentes: ${categories.join(", ") || "Geral"}.
Contas pendentes neste mês: ${unpaidBillNames.slice(0, 30).join(", ") || "Nenhuma"}.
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
  mensagem: string;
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

  const text = String(input.mensagem || "").trim();
  if (!text || text.length > 500) {
    return { shouldReply: false, NumeroDestino: sender.numero };
  }

  const parentTitle = getParentTitle(sender.nome);
  const userId = "1"; // Contexto familiar compartilhado (FAMILY_IDS [1, 2])
  const [categories, summaryBefore, chatHistory] = await Promise.all([
    storage.getCategories(userId),
    getMonthRemainingSummary(userId),
    getRecentChatHistory(userId, sender.numero, 10),
  ]);

  let command: ParsedCommand;
  try {
    command = await parseIntentWithAI(
      text,
      categories.map((c) => c.name),
      summaryBefore.unpaidBills.map((b) => b.name),
      chatHistory,
      parentTitle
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

  if (command.intent === "ignore") {
    return { shouldReply: false, NumeroDestino: sender.numero, nome: sender.nome, action: "ignore" };
  }

  if (command.intent === "ask_bill_info") {
    const reply = `👶 ${command.reply}`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, command.reply);
    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      reply,
      action: "ask_bill_info",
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
    const reply = `👶 Oi, *${parentTitle}*! Pedrinho na área 🍼 Pode pedir: cadastrar conta, pagar conta, apagar conta, lançar receita ou perguntar qualquer coisa das nossas finanças!`;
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

  if (command.intent === "create_bill") {
    const matchedCategory = command.categoryName
      ? categories.find((c) => normalizeText(c.name).includes(normalizeText(command.categoryName!)))
      : undefined;
    const categoryId = matchedCategory?.id ?? categories[0]?.id ?? null;

    const amountStr = command.amount.toFixed(2);

    if (command.isInstallment && command.totalInstallments && command.totalInstallments >= 2) {
      const startIso = command.dueDate || today.iso;
      const [y, m, d] = startIso.split("-").map(Number);
      const startDate = new Date(y, m - 1, d);
      const pad = (n: number) => String(n).padStart(2, "0");

      for (let i = 0; i < command.totalInstallments; i++) {
        const nextDate = addMonths(startDate, i);
        const nextDateStr = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(nextDate.getDate())}`;

        await storage.createBill(userId, {
          categoryId,
          name: command.name,
          description: command.description || `Lançado via WhatsApp por ${sender.nome}`,
          amount: amountStr,
          dueDay: nextDate.getDate(),
          dueDate: nextDateStr,
          isRecurring: false,
          isInstallment: true,
          totalInstallments: command.totalInstallments,
          currentInstallment: i + 1,
          originalAmount: (command.amount * command.totalInstallments).toFixed(2),
          recurringStartDate: null,
          recurringEndDate: null,
        });
      }

      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "bill",
        entityId: null,
        message: `[WhatsApp - ${sender.nome}] Conta parcelada "${command.name}" (${command.totalInstallments}x de ${formatBRL(command.amount)})`,
      });

      const reply = `✅ *${command.name}* — *${formatBRL(command.amount)}* • Venc. ${startIso.split("-").reverse().join("/")} • *Parcela 1 de ${command.totalInstallments}* (Total ${formatBRL(command.amount * command.totalInstallments)}).\n👶 Anotado, *${parentTitle}*! Maneira nas parcelas pro meu leitinho não faltar 🍼`;
      await saveChatTurn(userId, sender.numero, sender.nome, text, reply);

      return {
        shouldReply: true,
        NumeroDestino: sender.numero,
        nome: sender.nome,
        action: "create_bill",
        reply,
      };
    }

    const dueDateStr = command.isRecurring ? null : command.dueDate || today.iso;
    const dueDayVal = command.dueDay || (dueDateStr ? Number(dueDateStr.split("-")[2]) : today.day);

    const created = await storage.createBill(userId, {
      categoryId,
      name: command.name,
      description: command.description || `Lançado via WhatsApp por ${sender.nome}`,
      amount: amountStr,
      dueDay: dueDayVal,
      dueDate: dueDateStr,
      isRecurring: Boolean(command.isRecurring),
      isInstallment: false,
      totalInstallments: null,
      currentInstallment: null,
      originalAmount: null,
      recurringStartDate: null,
      recurringEndDate: null,
    });

    await storage.createActivityLog(userId, {
      action: "create",
      entityType: "bill",
      entityId: created.id,
      message: `[WhatsApp - ${sender.nome}] Conta "${created.name}" (${formatBRL(command.amount)}) criada`,
    });

    const tipoLabel = command.isRecurring ? `Fixa (dia ${dueDayVal})` : `Venc. ${dueDateStr!.split("-").reverse().join("/")}`;
    const reply = `✅ *${created.name}* — *${formatBRL(command.amount)}* • ${tipoLabel}.\n👶 Cadastrado, *${parentTitle}*! Economiza aí pras minhas fraldas 😎`;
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
    const allBills = await storage.getBills(userId);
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

  if (command.intent === "create_income") {
    const sources = await storage.getIncomeSources(userId);
    const matchedSource = command.sourceName
      ? sources.find((s) => normalizeText(s.name).includes(normalizeText(command.sourceName!)))
      : sources[0];

    const createdIncome = await storage.createIncome(userId, {
      source: matchedSource?.name || command.sourceName || "Outros",
      incomeSourceId: matchedSource?.id ?? null,
      description: command.description,
      amount: command.amount.toFixed(2),
      isRecurring: Boolean(command.isRecurring),
      receiptDay: command.isRecurring ? today.day : null,
      date: command.isRecurring ? null : command.date || today.iso,
    });

    await storage.createActivityLog(userId, {
      action: "create",
      entityType: "income",
      entityId: createdIncome.id,
      message: `[WhatsApp - ${sender.nome}] Receita "${createdIncome.description}" (${formatBRL(command.amount)}) cadastrada`,
    });

    const reply = `✅ *${createdIncome.description}* (+${formatBRL(command.amount)}) lançada!\n👶 Aí sim, *${parentTitle}*! Já garante meu leitinho premium 🍼😎`;
    await saveChatTurn(userId, sender.numero, sender.nome, text, reply);

    return {
      shouldReply: true,
      NumeroDestino: sender.numero,
      nome: sender.nome,
      action: "create_income",
      reply,
    };
  }

  return { shouldReply: false, NumeroDestino: sender.numero };
}
