import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage, getContextUserIds } from "./storage";
import { db } from "./db";
import * as schema from "@shared/schema";
import { eq, and } from "drizzle-orm";
import {
  insertBillSchema,
  updateBillSchema,
  insertIncomeSchema,
  insertIncomeSourceSchema,
  insertNotificationSchema,
  insertCategorySchema,
  insertGoalSchema,
  updateGoalSchema,
  insertActivityLogSchema,
  insertUserSettingsSchema,
  updateUserSettingsSchema
} from "@shared/schema";

import { setupAuth, isAuthenticated, getAuthenticatedUserId } from "./auth";
import { setupSecurity, validateCSRFToken, aiRateLimit, safeTokenEqual, logSecurityEvent } from "./security";
import { randomBytes } from "crypto";
import { addMonths } from "date-fns";
import { z } from "zod";

const parsePositiveIntId = (raw: string): number | null => {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

const aiChatSchema = z.object({
  message: z.string().trim().min(1, "Mensagem é obrigatória").max(2000, "Mensagem muito longa"),
  history: z.array(z.object({
    role: z.enum(["user", "model"]),
    content: z.string().max(4000),
  })).max(20).optional().default([]),
});

export async function registerRoutes(app: Express): Promise<Server> {

  // Configure authentication
  setupAuth(app);

  const isAllowed = (ownerId: number | null, currentUserId: string | number) => {
    if (ownerId === null || Number.isNaN(ownerId)) return false;
    return getContextUserIds(currentUserId).includes(ownerId);
  };

  // **CORREÇÃO CRÍTICA**: Configurar segurança APÓS autenticação para garantir que req.session existe
  setupSecurity(app);

  app.get("/api/auth/status", (req, res) => {
    if (req.isAuthenticated()) {
      const user = req.user as any;
      res.json({
        authenticated: true,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          profileImageUrl: user.profileImageUrl
        }
      });
    } else {
      res.json({ authenticated: false, user: null });
    }
  });

  // Google Calendar Routes
  const { googleCalendarService } = await import("./services/googleCalendar");

  app.get("/api/auth/google", isAuthenticated, (req, res) => {
    const state = randomBytes(32).toString("hex");
    (req.session as any).googleOAuthState = state;
    const url = googleCalendarService.getAuthUrl(state);
    res.json({ url });
  });

  app.post("/api/auth/google/disconnect", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);

      // Remove tokens
      await db.delete(schema.googleCalendarTokens).where(eq(schema.googleCalendarTokens.userId, parseInt(userId)));

      // Reset sync status for all bills
      await db.update(schema.bills)
        .set({ googleEventId: null })
        .where(eq(schema.bills.userId, parseInt(userId)));

      res.json({ success: true });
    } catch (error) {
      console.error("Google Disconnect Error:", error);
      res.status(500).json({ error: "Failed to disconnect" });
    }
  });

  app.get("/api/auth/google/callback", isAuthenticated, async (req, res) => {
    try {
      const code = typeof req.query.code === "string" ? req.query.code : "";
      const state = typeof req.query.state === "string" ? req.query.state : "";
      const expectedState = typeof (req.session as any)?.googleOAuthState === "string"
        ? (req.session as any).googleOAuthState
        : "";

      // Consumir state imediatamente (uso único)
      if (req.session) {
        delete (req.session as any).googleOAuthState;
      }

      if (!code || !state || !expectedState || !safeTokenEqual(state, expectedState)) {
        logSecurityEvent({
          type: 'SUSPICIOUS_ACTIVITY',
          userId: (req.user as any)?.id,
          ip: req.ip || 'unknown',
          userAgent: req.get('User-Agent'),
          details: { reason: 'Invalid Google OAuth state parameter', endpoint: '/api/auth/google/callback' },
          severity: 'HIGH'
        });
        return res.redirect('/configuracoes?error=google_invalid_state');
      }

      const userId = getAuthenticatedUserId(req);
      const tokens = await googleCalendarService.getTokens(code);

      if (tokens.access_token && tokens.refresh_token) {
        let googleEmail: string | undefined = undefined;
        try {
          const fetchedEmail = await googleCalendarService.getUserEmail(tokens.access_token);
          googleEmail = fetchedEmail || undefined;
        } catch (e) {
          console.error("Error fetching user email from Google:", e);
        }

        await storage.saveGoogleToken({
          userId: parseInt(userId),
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          expiryDate: (tokens.expiry_date as number) || Date.now() + 3600 * 1000,
          email: googleEmail,
        });
        res.redirect('/configuracoes?success=google_connected');
      } else {
        res.redirect('/configuracoes?error=google_failed');
      }
    } catch (error) {
      console.error("Google Auth Error:", error);
      res.redirect('/configuracoes?error=google_error');
    }
  });

  app.post("/api/calendar/sync", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { calendarSyncService } = await import("./services/calendarSync");

      // Trigger full sync logic in BACKGROUND
      // Do not await to prevent timeout
      calendarSyncService.syncUser(parseInt(userId))
        .then(() => console.log(`Background sync completed for user ${userId}`))
        .catch(err => console.error(`Background sync failed for user ${userId}:`, err));

      res.json({ success: true, message: "Sincronização iniciada em segundo plano" });

    } catch (error) {
      console.error("Calendar Sync Error:", error);
      res.status(500).json({ error: "Failed to sync calendar" });
    }
  });

  // Rota de RESET manual para corrigir problemas de sincronização
  app.post("/api/calendar/reset", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { calendarSyncService } = await import("./services/calendarSync");

      console.log(`[CalendarReset] Reseting sync state for user ${userId}`);
      await db.update(schema.bills)
        .set({ googleEventId: null })
        .where(eq(schema.bills.userId, parseInt(userId)));

      // Trigger sync immediately after reset
      calendarSyncService.syncUser(parseInt(userId))
        .then(() => console.log(`Background sync (after reset) completed for user ${userId}`))
        .catch(err => console.error(`Background sync (after reset) failed for user ${userId}:`, err));

      res.json({ message: "Sincronização resetada e reiniciada com sucesso." });
    } catch (error) {
      console.error("Failed to reset calendar:", error);
      res.status(500).json({ message: "Erro ao resetar calendário" });
    }
  });

  app.get("/api/calendar/events", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const token = await storage.getGoogleToken(userId);

      if (!token) {
        return res.json([]); // Not connected
      }

      const events = await googleCalendarService.listEvents(
        token.accessToken,
        token.refreshToken
      );

      res.json(events);
    } catch (error) {
      console.error("Calendar Fetch Error:", error);
      res.json([]);
    }
  });

  app.get("/api/auth/google/status", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const token = await storage.getGoogleToken(userId);
      res.json({ connected: !!token, email: token?.email || null });
    } catch (error) {
      res.status(500).json({ error: "Failed to check status" });
    }
  });

  // Dashboard data
  app.get("/api/dashboard", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { month, year, period = 'monthly' } = req.query;

      // Determine the reference date
      let refDate = new Date();
      if (month && year) {
        refDate = new Date(parseInt(year as string), parseInt(month as string), 1);
      }

      // Determine range based on period
      let startMonth = refDate.getMonth();
      let startYear = refDate.getFullYear();
      let monthCount = 1;

      if (period === 'quarterly') {
        const q = Math.floor(startMonth / 3);
        startMonth = q * 3;
        monthCount = 3;
      } else if (period === 'semester') {
        const s = Math.floor(startMonth / 6);
        startMonth = s * 6;
        monthCount = 6;
      } else if (period === 'yearly') {
        startMonth = 0;
        monthCount = 12;
      }

      // Data fetching
      const [bills, incomes, transactions, categories] = await Promise.all([
        storage.getBills(userId),
        storage.getIncomes(userId),
        storage.getTransactions(userId, refDate.getMonth() + 1, refDate.getFullYear()),
        storage.getCategories(userId)
      ]);

      const isSamemonth = (dateVal: string | Date | null, month: number, year: number) => {
        if (!dateVal) return false;
        try {
          const d = new Date(dateVal);
          if (isNaN(d.getTime())) return false;
          return d.getUTCMonth() === month && d.getUTCFullYear() === year;
        } catch (e) {
          return false;
        }
      };

      // Enrich bills with payment status from transactions for the current viewing period
      // Compras filhas de cartão (parentBillId != null) não aparecem soltas na lista principal;
      // o cartão-pai (isCreditCard === true) agrega automaticamente o valor das compras daquele mês.
      const enrichedBills = bills
        .filter(bill => !bill.parentBillId)
        .map(bill => {
          const isRecurring = bill.isRecurring !== false;
          const isPaidInPeriod = isRecurring
            ? transactions.some(t =>
                t.billId === bill.id &&
                t.month === (refDate.getMonth() + 1) &&
                t.year === refDate.getFullYear() &&
                t.isPaid
              )
            : Boolean(bill.isPaid);

          if (bill.isCreditCard) {
            const monthCardItems = bills.filter(
              item => item.parentBillId === bill.id && isSamemonth(item.dueDate, refDate.getMonth(), refDate.getFullYear())
            );
            const statementTotal = monthCardItems.reduce((sum, item) => sum + Number(item.amount || 0), 0);
            if (bill.cardType === "benefit") {
              const deposited = schema.getBenefitDepositForMonth(bill, refDate.getMonth(), refDate.getFullYear());
              return {
                ...bill,
                amount: statementTotal.toFixed(2),
                depositedAmount: deposited,
                remainingBalance: Math.max(0, deposited - statementTotal),
                isPaid: true, // VR/Benefício é pré-pago, não gera fatura pendente
                cardItemsCount: monthCardItems.length,
              };
            }
            return {
              ...bill,
              amount: statementTotal.toFixed(2),
              isPaid: statementTotal <= 0 ? true : isPaidInPeriod,
              cardItemsCount: monthCardItems.length,
            };
          }

          return isRecurring ? { ...bill, isPaid: isPaidInPeriod } : bill;
        });


      const calculateStatsForMonth = (month: number, year: number) => {
        const d = new Date(year, month, 1);
        const m = d.getMonth();
        const y = d.getFullYear();

        // Incomes (inclui também o saldo mensal depositado nos cartões Vale/Benefício)
        const monthIncomes = incomes.filter(i => {
          if (i.isRecurring !== false) return true;
          return isSamemonth(i.date, m, y);
        });
        const benefitCardsIncome = bills
          .filter(b => b.isCreditCard && b.cardType === "benefit")
          .reduce((sum, b) => sum + schema.getBenefitDepositForMonth(b, m, y), 0);

        const totalIncome = monthIncomes.reduce((sum, i) => sum + Number(i.amount), 0) + benefitCardsIncome;

        // Expenses (ignora o cartão-pai agrupador pois cada compra-filha já carrega valor e categoria real sem duplicar)
        const monthBills = bills.filter(b => {
          if (b.isCreditCard) return false;
          if (b.isRecurring !== false) return true;
          return isSamemonth(b.dueDate, m, y);
        });


        const totalExpenses = monthBills.reduce((sum, b) => sum + Number(b.amount), 0);

        const catStats = categories.map(c => {
          const val = monthBills.filter(b => b.categoryId === c.id).reduce((s, b) => s + Number(b.amount), 0);
          return { id: c.id, val };
        });

        return {
          month: d.toLocaleString('pt-BR', { month: 'short' }),
          fullDate: d,
          receitas: totalIncome,
          despesas: totalExpenses,
          economia: totalIncome - totalExpenses,
          catStats
        };
      };

      // Generate Data
      const monthlyHistory = [];
      let aggregatedIncome = 0;
      let aggregatedExpenses = 0;
      const aggregatedCategories = new Map<number, number>();

      for (let i = 0; i < monthCount; i++) {
        let currentM = startMonth + i;
        let currentY = startYear;
        if (currentM > 11) {
          currentY += Math.floor(currentM / 12);
          currentM = currentM % 12;
        }

        const stats = calculateStatsForMonth(currentM, currentY);
        monthlyHistory.push(stats);

        aggregatedIncome += stats.receitas;
        aggregatedExpenses += stats.despesas;

        stats.catStats.forEach(c => {
          aggregatedCategories.set(c.id, (aggregatedCategories.get(c.id) || 0) + c.val);
        });
      }

      if (period === 'monthly') {
        monthlyHistory.length = 0;
        for (let i = 5; i >= 0; i--) {
          let m = refDate.getMonth() - i;
          let y = refDate.getFullYear();
          if (m < 0) {
            m += 12;
            y -= 1;
          }
          monthlyHistory.push(calculateStatsForMonth(m, y));
        }
      }

      const categoryBreakdown = categories.map(category => {
        const totalAmount = aggregatedCategories.get(category.id) || 0;
        const percentage = aggregatedExpenses > 0 ? (totalAmount / aggregatedExpenses) * 100 : 0;
        return {
          ...category,
          totalAmount,
          percentage: Math.round(percentage * 10) / 10
        };
      }).filter(c => c.totalAmount > 0);

      const todayDate = new Date();
      const upcomingBills = enrichedBills.filter(bill => {
        if (bill.isPaid) return false;
        if (bill.isRecurring === false && !isSamemonth(bill.dueDate, todayDate.getMonth(), todayDate.getFullYear())) return false;

        let billDay = bill.dueDay || (bill.dueDate ? new Date(bill.dueDate).getDate() : 31);

        // Handle recurring bills logic for upcoming check
        if (bill.isRecurring !== false) {
          // Check against current month
          const currentBillDate = new Date(todayDate.getFullYear(), todayDate.getMonth(), billDay);
          const daysUntilDue = (currentBillDate.getTime() - todayDate.getTime()) / (1000 * 3600 * 24);
          return daysUntilDue >= 0 && daysUntilDue <= 7 && !bill.isPaid;
        }

        const daysUntilDue = billDay - todayDate.getDate();
        return daysUntilDue >= 0 && daysUntilDue <= 7 && !bill.isPaid;
      }).length;

      res.json({
        monthlyIncome: aggregatedIncome,
        monthlyExpenses: aggregatedExpenses,
        monthlyBalance: aggregatedIncome - aggregatedExpenses,
        upcomingBills,
        bills: enrichedBills,
        incomes,
        categories,
        categoryBreakdown,
        monthlyHistory
      });
    } catch (error) {
      console.error("Erro no dashboard:", error);
      res.status(500).json({ message: "Erro ao carregar dashboard" });
    }
  });

  // Bills routes (aceita ?month=0..11&year=YYYY para calcular isPaid por mês em contas recorrentes e cartões)
  app.get("/api/bills", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const bills = await storage.getBills(userId);

      const monthParam = req.query.month !== undefined ? parseInt(String(req.query.month), 10) : NaN;
      const yearParam = req.query.year !== undefined ? parseInt(String(req.query.year), 10) : NaN;

      if (!isNaN(monthParam) && !isNaN(yearParam)) {
        const transactions = await storage.getTransactions(userId);
        const targetMonth = monthParam + 1; // transactions.month é 1..12
        const enriched = bills.map((bill) => {
          const isRecurring = bill.isRecurring !== false;
          if (!isRecurring) return bill;
          const paidTx = transactions.find(
            (t) =>
              t.billId === bill.id &&
              t.month === targetMonth &&
              t.year === yearParam &&
              t.isPaid
          );
          return {
            ...bill,
            isPaid: Boolean(paidTx),
            paymentDate: paidTx?.date ? String(paidTx.date) : null,
          };
        });
        return res.json(enriched);
      }

      res.json(bills);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar contas" });
    }
  });

  // Listar compras/lançamentos de um Cartão de Crédito (fatura)
  app.get("/api/bills/:id/card-items", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const cardId = parseInt(req.params.id, 10);
      if (isNaN(cardId)) {
        return res.status(400).json({ message: "ID de cartão inválido" });
      }

      const cardBill = await storage.getBill(String(cardId));
      if (!cardBill || !isAllowed(cardBill.userId, userId)) {
        return res.status(404).json({ message: "Cartão não encontrado" });
      }

      const allBills = await storage.getBills(userId);
      let items = allBills.filter((b) => b.parentBillId === cardId);

      const monthParam = req.query.month !== undefined ? parseInt(String(req.query.month), 10) : NaN;
      const yearParam = req.query.year !== undefined ? parseInt(String(req.query.year), 10) : NaN;
      if (!isNaN(monthParam) && !isNaN(yearParam)) {
        items = items.filter((b) => {
          if (!b.dueDate) return false;
          const d = new Date(b.dueDate);
          return !isNaN(d.getTime()) && d.getUTCMonth() === monthParam && d.getUTCFullYear() === yearParam;
        });
      }

      items.sort((a, b) => String(a.dueDate || "").localeCompare(String(b.dueDate || "")));
      const total = items.reduce((sum, item) => sum + Number(item.amount || 0), 0);

      res.json({ card: cardBill, items, total });
    } catch (error) {
      console.error("Erro ao listar lançamentos do cartão:", error);
      res.status(500).json({ message: "Erro ao carregar lançamentos do cartão" });
    }
  });

  // Limpar apenas os lançamentos de um mês específico de um cartão de crédito/VR (sem excluir o cartão nem os outros meses)
  app.delete("/api/bills/:id/card-items", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const cardId = parseInt(req.params.id, 10);
      const monthParam = parseInt(String(req.query.month ?? ""), 10);
      const yearParam = parseInt(String(req.query.year ?? ""), 10);

      if (isNaN(cardId) || isNaN(monthParam) || isNaN(yearParam)) {
        return res.status(400).json({ message: "Informe cartão, mês e ano válidos" });
      }

      const cardBill = await storage.getBill(String(cardId));
      if (!cardBill || !isAllowed(cardBill.userId, userId)) {
        return res.status(404).json({ message: "Cartão não encontrado" });
      }

      const allBills = await storage.getBills(userId);
      const monthItems = allBills.filter((b) => {
        if (b.parentBillId !== cardId || !b.dueDate) return false;
        const [y, m] = String(b.dueDate).split("T")[0].split("-").map(Number);
        return y === yearParam && m - 1 === monthParam;
      });

      for (const item of monthItems) {
        await storage.deleteBill(String(item.id));
      }

      await storage.createActivityLog(userId, {
        action: "delete",
        entityType: "bill",
        entityId: cardId,
        message: `Fatura de ${String(monthParam + 1).padStart(2, "0")}/${yearParam} do cartão "${cardBill.name}" limpa (${monthItems.length} item(ns) removidos)`,
      });

      res.json({ deletedCount: monthItems.length });
    } catch (error) {
      console.error("Erro ao limpar fatura do mês:", error);
      res.status(500).json({ message: "Erro ao limpar fatura do mês" });
    }
  });

  app.post("/api/bills", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const validatedBill = insertBillSchema.parse(req.body);

      // Se for cadastro de Cartão (Crédito ou Vale/Benefício), garante automaticamente a categoria correspondente
      if (validatedBill.isCreditCard) {
        const isBenefit = validatedBill.cardType === "benefit";
        const targetCatName = isBenefit ? "Vale / Benefício" : "Cartão de Crédito";
        const targetNormalized = targetCatName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
        const userCategories = await storage.getCategories(userId);
        let ccCategory = userCategories.find(
          (c) =>
            c.name
              .toLowerCase()
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .trim() === targetNormalized
        );
        if (!ccCategory) {
          ccCategory = await storage.createCategory(userId, {
            name: targetCatName,
            color: isBenefit ? "#10b981" : "#d4af37",
            icon: isBenefit ? "🍽️" : "💳",
            type: "expense",
          });
        }
        validatedBill.categoryId = ccCategory.id;
      }

      // Verify category ownership if categoryId is provided
      if (validatedBill.categoryId) {
        const category = await storage.getCategory(String(validatedBill.categoryId));
        if (!category || !isAllowed(category.userId, userId)) {
          return res.status(400).json({ message: "Categoria não encontrada ou não pertence ao usuário" });
        }
      }

      // Verify parent credit card ownership if parentBillId is provided
      if (validatedBill.parentBillId) {
        const parentBill = await storage.getBill(String(validatedBill.parentBillId));
        if (!parentBill || !isAllowed(parentBill.userId, userId)) {
          return res.status(400).json({ message: "Cartão de crédito não encontrado ou não pertence ao usuário" });
        }
      }

      // Handle Installments: Create remaining bills from currentInstallment..totalInstallments (capped to prevent abuse/DoS)
      if (validatedBill.isInstallment && validatedBill.totalInstallments && validatedBill.totalInstallments > 1) {
        if (validatedBill.totalInstallments > 120) {
          return res.status(400).json({ message: "O número máximo de parcelas permitido é 120" });
        }
        const totalInst = validatedBill.totalInstallments;
        const startInst = Math.min(Math.max(Number(validatedBill.currentInstallment || 1), 1), totalInst);
        const createdBills = [];
        let startDate: Date;
        if (validatedBill.dueDate) {
          const [y, m, d] = String(validatedBill.dueDate).split('-').map(Number);
          startDate = new Date(y, m - 1, d);
        } else {
          startDate = new Date();
        }

        for (let inst = startInst; inst <= totalInst; inst++) {
          const monthOffset = inst - startInst;
          const nextDate = addMonths(startDate, monthOffset);
          const pad = (n: number) => n.toString().padStart(2, '0');
          const nextDateStr = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(nextDate.getDate())}`;

          const installmentData = {
            ...validatedBill,
            currentInstallment: inst,
            dueDate: nextDateStr,
            isRecurring: false,
            recurringStartDate: null,
            recurringEndDate: null
          };

          const bill = await storage.createBill(userId, installmentData);
          createdBills.push(bill);
        }

        const firstBill = createdBills[0];

        await storage.createActivityLog(userId, {
          action: "create",
          entityType: "bill",
          entityId: firstBill.id,
          message: startInst > 1
            ? `Conta parcelada "${firstBill.name}" criada (parcelas ${startInst}/${totalInst} até ${totalInst}/${totalInst})`
            : `Conta parcelada "${firstBill.name}" criada (${totalInst}x)`,
          metadata: JSON.stringify({
            categoryId: firstBill.categoryId,
            startInstallment: startInst,
            totalInstallments: totalInst,
            createdCount: createdBills.length,
            totalAmount: Number(firstBill.amount) * createdBills.length
          })
        });

        return res.status(201).json(firstBill);
      }

      const bill = await storage.createBill(userId, validatedBill);

      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "bill",
        entityId: bill.id,
        message: `Conta "${bill.name}" foi criada`,
        metadata: JSON.stringify({ categoryId: bill.categoryId, amount: bill.amount })
      });

      res.status(201).json(bill);
    } catch (error) {
      console.error("Erro ao criar conta:", error);
      res.status(400).json({ message: "Dados inválidos para criação da conta" });
    }
  });

  // Importador inteligente de fatura / extrato (PDF, imagem, CSV, Excel, OFX ou texto)
  const invoiceMulterModule = await import("multer");
  const invoiceUpload = invoiceMulterModule.default({
    storage: invoiceMulterModule.default.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  });

  app.post(
    "/api/bills/parse-invoice",
    isAuthenticated,
    validateCSRFToken,
    invoiceUpload.single("file"),
    async (req: any, res) => {
      try {
        const userId = getAuthenticatedUserId(req);
        const categories = await storage.getCategories(userId);
        const defaultYear = req.body?.targetYear ? parseInt(String(req.body.targetYear), 10) : new Date().getFullYear();

        const { parseInvoiceWithAI } = await import("./services/invoiceParserService");
        const items = await parseInvoiceWithAI({
          file: req.file
            ? {
                buffer: req.file.buffer,
                mimeType: req.file.mimetype,
                originalName: req.file.originalname,
              }
            : undefined,
          rawText: typeof req.body?.rawText === "string" ? req.body.rawText : undefined,
          categories: categories.map((c) => ({ id: c.id, name: c.name })),
          defaultYear: isNaN(defaultYear) ? new Date().getFullYear() : defaultYear,
        });

        res.json({ items });
      } catch (error: any) {
        console.error("Erro ao analisar fatura:", error);
        res.status(400).json({ message: error?.message || "Não foi possível analisar a fatura." });
      }
    }
  );

  app.post("/api/bills/import-batch", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { targetMonth, targetYear, items } = req.body || {};

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: "Selecione ao menos um lançamento para importar." });
      }
      if (items.length > 200) {
        return res.status(400).json({ message: "Limite máximo de 200 lançamentos por importação." });
      }

      const month = Number.isInteger(Number(targetMonth)) ? Number(targetMonth) : new Date().getMonth();
      const year = Number.isInteger(Number(targetYear)) ? Number(targetYear) : new Date().getFullYear();

      const allUserBills = await storage.getBills(userId);
      const userCardsMap = new Map<number, any>();
      for (const b of allUserBills) {
        if (b.isCreditCard && isAllowed(b.userId, userId)) {
          userCardsMap.set(b.id, b);
        }
      }

      const pad = (n: number) => String(n).padStart(2, "0");
      const lastDayOfTargetMonth = new Date(year, month + 1, 0).getDate();
      const { findDuplicateBill } = await import("./services/billDeduplication");
      let createdBillsCount = 0;
      let updatedBillsCount = 0;
      let skippedBillsCount = 0;

      for (const rawItem of items) {
        const name = String(rawItem?.name || "").trim();
        const amountNum = Number(rawItem?.amount || 0);
        if (!name || !isFinite(amountNum) || amountNum <= 0) continue;

        const totalInst = Math.min(Math.max(Math.round(Number(rawItem?.totalInstallments) || 1), 1), 120);
        const startInst = Math.min(Math.max(Math.round(Number(rawItem?.currentInstallment) || 1), 1), totalInst);
        const isInstallment = totalInst > 1;

        const parentBillIdNum = rawItem?.parentBillId ? Number(rawItem.parentBillId) : null;
        const parentCard = parentBillIdNum ? userCardsMap.get(parentBillIdNum) || null : null;

        let anchorDay = 10;
        if (parentCard?.dueDay) {
          anchorDay = Math.min(Number(parentCard.dueDay), lastDayOfTargetMonth);
        } else if (typeof rawItem?.purchaseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawItem.purchaseDate)) {
          anchorDay = Math.min(Number(rawItem.purchaseDate.split("-")[2]) || 10, lastDayOfTargetMonth);
        } else {
          anchorDay = Math.min(new Date().getDate(), lastDayOfTargetMonth);
        }

        const startDate = new Date(year, month, anchorDay);
        const formattedPurchaseDate =
          typeof rawItem?.purchaseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawItem.purchaseDate)
            ? rawItem.purchaseDate.split("-").reverse().join("/")
            : null;

        const userNote = typeof rawItem?.note === "string" ? rawItem.note.trim().slice(0, 200) : "";
        const baseDescription = parentCard
          ? formattedPurchaseDate
            ? `Compra em ${formattedPurchaseDate} • ${parentCard.name}`
            : `Compra no ${parentCard.name}`
          : formattedPurchaseDate
            ? `Importado • Compra em ${formattedPurchaseDate}`
            : "Importado via fatura/extrato";
        const description = userNote ? `${userNote} • ${baseDescription}` : baseDescription;

        const isStandalonePaid = !parentCard && Boolean(rawItem?.isPaid);
        const categoryId = rawItem?.categoryId ? Number(rawItem.categoryId) : parentCard?.categoryId || null;

        for (let inst = startInst; inst <= totalInst; inst++) {
          const monthOffset = inst - startInst;
          const nextDate = addMonths(startDate, monthOffset);
          const nextDateStr = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(nextDate.getDate())}`;

          // Se for standalone marcada como paga, só marca paga a primeira parcela gerada (a do mês atual)
          const markPaidThis = isStandalonePaid && monthOffset === 0;

          const existingDup = findDuplicateBill(allUserBills, {
            name: name.slice(0, 120),
            amount: amountNum,
            dueDate: nextDateStr,
            parentBillId: parentCard ? parentCard.id : null,
            currentInstallment: isInstallment ? inst : null,
            totalInstallments: isInstallment ? totalInst : null,
          });

          if (existingDup) {
            const amountChanged = Math.abs(Number(existingDup.amount || 0) - amountNum) >= 0.01;
            const catChanged = categoryId !== null && existingDup.categoryId !== categoryId;
            const noteChanged = Boolean(userNote) && (existingDup.description || "") !== description;
            const paidChanged = markPaidThis && !existingDup.isPaid;

            if (amountChanged || catChanged || noteChanged || paidChanged) {
              const updated = await storage.updateBill(existingDup.id, {
                amount: amountNum.toFixed(2),
                categoryId: categoryId ?? existingDup.categoryId,
                description: userNote ? description : existingDup.description,
                ...(paidChanged
                  ? {
                      isPaid: true,
                      paymentDate: rawItem?.purchaseDate || nextDateStr,
                      paymentMethod: rawItem?.paymentMethod || "debit",
                      paymentSource: rawItem?.paymentSource || null,
                    }
                  : {}),
              } as any);
              if (updated) {
                const idx = allUserBills.findIndex((b) => b.id === existingDup.id);
                if (idx >= 0) allUserBills[idx] = updated;
              }
              updatedBillsCount++;
            } else {
              skippedBillsCount++;
            }
            continue;
          }

          const created = await storage.createBill(userId, {
            name: name.slice(0, 120),
            description,
            amount: amountNum.toFixed(2),
            categoryId,
            isRecurring: false,
            isCreditCard: false,
            parentBillId: parentCard ? parentCard.id : null,
            isInstallment,
            totalInstallments: isInstallment ? totalInst : null,
            currentInstallment: isInstallment ? inst : null,
            originalAmount: isInstallment ? (amountNum * totalInst).toFixed(2) : null,
            dueDate: nextDateStr,
            dueDay: nextDate.getDate(),
            isPaid: markPaidThis,
            paymentDate: markPaidThis ? (rawItem?.purchaseDate || nextDateStr) : null,
            paymentMethod: markPaidThis ? (rawItem?.paymentMethod || "debit") : null,
            paymentSource: markPaidThis ? (rawItem?.paymentSource || null) : null,
          } as any);
          allUserBills.push(created);
          createdBillsCount++;
        }
      }

      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "bill",
        entityId: null,
        message: `Importação de fatura: ${createdBillsCount} criada(s), ${updatedBillsCount} atualizada(s), ${skippedBillsCount} ignorada(s)`,
        metadata: JSON.stringify({
          targetMonth: month,
          targetYear: year,
          importedItems: items.length,
          createdBillsCount,
          updatedBillsCount,
          skippedBillsCount,
        }),
      });

      res.status(201).json({
        importedItemsCount: items.length,
        createdBillsCount,
        updatedBillsCount,
        skippedBillsCount,
      });
    } catch (error: any) {
      console.error("Erro ao importar lançamentos em lote:", error);
      res.status(400).json({ message: error?.message || "Erro ao importar lançamentos." });
    }
  });

  app.patch("/api/bills/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      if (!parsePositiveIntId(id)) {
        return res.status(400).json({ message: "ID inválido" });
      }
      const validatedData = updateBillSchema.parse(req.body);

      const existingBill = await storage.getBill(id);
      if (!existingBill || !isAllowed(existingBill.userId, userId)) {
        return res.status(404).json({ message: "Conta não encontrada" });
      }

      // Atualização de depósito mensal específico para cartão VR/Benefício (sem alterar outros meses)
      if (
        existingBill.isCreditCard &&
        existingBill.cardType === "benefit" &&
        typeof req.body?.overrideMonth === "string" &&
        /^\d{4}-\d{2}$/.test(req.body.overrideMonth) &&
        req.body?.overrideAmount !== undefined
      ) {
        const overrideAmt = Math.max(0, Number(req.body.overrideAmount) || 0);
        const currentOverrides = (existingBill.monthlyOverrides as Record<string, number> | null) || {};
        validatedData.monthlyOverrides = {
          ...currentOverrides,
          [req.body.overrideMonth]: overrideAmt,
        };
        delete validatedData.amount;
      }

      if (validatedData.categoryId) {
        const category = await storage.getCategory(String(validatedData.categoryId));
        if (!category || !isAllowed(category.userId, userId)) {
          return res.status(400).json({ message: "Categoria não encontrada ou não pertence ao usuário" });
        }
      }

      // Handle Recurring Bill Payment Logic
      if (existingBill.isRecurring && validatedData.isPaid !== undefined) {
        const paymentDate = validatedData.paymentDate ? new Date(validatedData.paymentDate) : new Date();
        const month = paymentDate.getMonth() + 1;
        const year = paymentDate.getFullYear();

        if (validatedData.isPaid) {
          // Create transaction record
          await storage.createTransaction(userId, {
            billId: existingBill.id,
            type: 'expense',
            amount: validatedData.amount ? String(validatedData.amount) : String(existingBill.amount),
            date: paymentDate.toISOString().split('T')[0], // yyyy-mm-dd
            month,
            year,
            isPaid: true
          } as any);

          // Do not update isPaid/paymentDate on the recurring bill itself (keep paymentMethod/paymentSource as last-used history)
          delete validatedData.isPaid;
          delete validatedData.paymentDate;
        } else {
          // Delete transaction record for this period to "unpay"
          // Use current month/year if no date provided, or the date from payload
          await db.delete(schema.transactions).where(and(
            eq(schema.transactions.billId, existingBill.id),
            eq(schema.transactions.month, month),
            eq(schema.transactions.year, year)
          ));

          // Do not update isPaid/paymentDate on the recurring bill itself (keep paymentMethod/paymentSource as last-used history)
          delete validatedData.isPaid;
          delete validatedData.paymentDate;
        }
      }

      const bill = await storage.updateBill(id, validatedData);
      if (!bill) {
        return res.status(404).json({ message: "Conta não encontrada" });
      }

      await storage.createActivityLog(userId, {
        action: "update",
        entityType: "bill",
        entityId: bill.id,
        message: `Conta "${bill.name}" foi atualizada`,
        metadata: JSON.stringify({ changes: validatedData })
      });

      res.json(bill);
    } catch (error) {
      res.status(500).json({ message: "Erro ao atualizar conta" });
    }
  });

  app.delete("/api/bills/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      if (!parsePositiveIntId(id)) {
        return res.status(400).json({ message: "ID inválido" });
      }

      const billToDelete = await storage.getBill(id);
      if (!billToDelete || !isAllowed(billToDelete.userId, userId)) {
        return res.status(404).json({ message: "Conta não encontrada" });
      }

      const deleted = await storage.deleteBill(id);
      if (!deleted) {
        return res.status(404).json({ message: "Conta não encontrada" });
      }

      await storage.createActivityLog(userId, {
        action: "delete",
        entityType: "bill",
        entityId: parseInt(id),
        message: `Conta "${billToDelete.name}" foi excluída`,
        metadata: JSON.stringify({ amount: billToDelete.amount })
      });

      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Erro ao deletar conta" });
    }
  });

  // Incomes routes
  app.get("/api/incomes", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const incomes = await storage.getIncomes(userId);
      res.json(incomes);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar receitas" });
    }
  });

  app.post("/api/incomes", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const validatedIncome = insertIncomeSchema.parse(req.body);

      if (validatedIncome.incomeSourceId) {
        const source = await storage.getIncomeSource(String(validatedIncome.incomeSourceId));
        if (!source || !isAllowed(source.userId, userId)) {
          return res.status(400).json({ message: "Fonte de renda não encontrada ou não pertence ao usuário" });
        }
      }

      const income = await storage.createIncome(userId, validatedIncome);

      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "income",
        entityId: income.id,
        message: `Receita "${income.description}" foi criada`,
        metadata: JSON.stringify({ amount: income.amount, isRecurring: income.isRecurring })
      });

      res.status(201).json(income);
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para criação da receita" });
    }
  });

  app.patch("/api/incomes/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      if (!parsePositiveIntId(id)) {
        return res.status(400).json({ message: "ID inválido" });
      }
      const validatedIncome = insertIncomeSchema.partial().parse(req.body);

      const existingIncome = await storage.getIncome(id);
      if (!existingIncome || !isAllowed(existingIncome.userId, userId)) {
        return res.status(404).json({ message: "Receita não encontrada" });
      }

      if (validatedIncome.incomeSourceId) {
        const source = await storage.getIncomeSource(String(validatedIncome.incomeSourceId));
        if (!source || !isAllowed(source.userId, userId)) {
          return res.status(400).json({ message: "Fonte de renda não encontrada ou não pertence ao usuário" });
        }
      }

      const income = await storage.updateIncome(id, validatedIncome);

      if (income) {
        await storage.createActivityLog(userId, {
          action: "update",
          entityType: "income",
          entityId: income.id,
          message: `Receita "${income.description}" foi atualizada`,
          metadata: JSON.stringify({ changes: validatedIncome })
        });
        res.json(income);
      } else {
        res.status(404).json({ message: "Receita não encontrada" });
      }
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para atualização da receita" });
    }
  });

  app.delete("/api/incomes/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      if (!parsePositiveIntId(id)) {
        return res.status(400).json({ message: "ID inválido" });
      }

      const existingIncome = await storage.getIncome(id);
      if (!existingIncome || !isAllowed(existingIncome.userId, userId)) {
        return res.status(404).json({ message: "Receita não encontrada" });
      }

      const success = await storage.deleteIncome(id);

      if (success) {
        await storage.createActivityLog(userId, {
          action: "delete",
          entityType: "income",
          entityId: parseInt(id),
          message: `Receita "${existingIncome.description}" foi excluída`,
          metadata: JSON.stringify({ amount: existingIncome.amount })
        });
        res.json({ message: "Receita excluída com sucesso" });
      } else {
        res.status(404).json({ message: "Erro ao excluir receita" });
      }
    } catch (error) {
      res.status(500).json({ message: "Erro ao excluir receita" });
    }
  });

  // Income Sources routes
  app.get("/api/income-sources", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const sources = await storage.getIncomeSources(userId);
      res.json(sources);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar fontes de renda" });
    }
  });

  app.post("/api/income-sources", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const validatedSource = insertIncomeSourceSchema.parse(req.body);
      const source = await storage.createIncomeSource(userId, validatedSource);

      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "income_source",
        entityId: source.id,
        message: `Fonte de renda "${source.name}" foi criada`,
        metadata: JSON.stringify({ color: source.color })
      });

      res.status(201).json(source);
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para criação da fonte de renda" });
    }
  });

  app.patch("/api/income-sources/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      if (!parsePositiveIntId(id)) {
        return res.status(400).json({ message: "ID inválido" });
      }

      const existingSource = await storage.getIncomeSource(id);
      if (!existingSource || !isAllowed(existingSource.userId, userId)) {
        return res.status(404).json({ message: "Fonte de renda não encontrada" });
      }

      const validatedSource = insertIncomeSourceSchema.partial().parse(req.body);
      const source = await storage.updateIncomeSource(id, validatedSource);

      if (source) {
        await storage.createActivityLog(userId, {
          action: "update",
          entityType: "income_source",
          entityId: source.id,
          message: `Fonte de renda "${source.name}" foi atualizada`,
          metadata: JSON.stringify({ changes: validatedSource })
        });
        res.json(source);
      } else {
        res.status(404).json({ message: "Fonte de renda não encontrada" });
      }
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos" });
    }
  });

  app.delete("/api/income-sources/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      if (!parsePositiveIntId(id)) {
        return res.status(400).json({ message: "ID inválido" });
      }

      const existingSource = await storage.getIncomeSource(id);
      if (!existingSource || !isAllowed(existingSource.userId, userId)) {
        return res.status(404).json({ message: "Fonte de renda não encontrada" });
      }

      const deleted = await storage.deleteIncomeSource(id);
      if (!deleted) {
        return res.status(404).json({ message: "Fonte de renda não encontrada" });
      }

      await storage.createActivityLog(userId, {
        action: "delete",
        entityType: "income_source",
        entityId: parseInt(id),
        message: `Fonte de renda "${existingSource.name}" foi excluída`
      });

      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Erro ao excluir fonte de renda" });
    }
  });

  // Categories routes
  app.get("/api/categories", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const categories = await storage.getCategories(userId);
      res.json(categories);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar categorias" });
    }
  });

  app.post("/api/categories", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const validatedCategory = insertCategorySchema.parse(req.body);
      const category = await storage.createCategory(userId, validatedCategory);

      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "category",
        entityId: category.id,
        message: `Categoria "${category.name}" foi criada`,
        metadata: JSON.stringify({ color: category.color, icon: category.icon })
      });

      res.status(201).json(category);
    } catch (error: any) {
      console.error("Error creating category:", error);
      const errorMessage = error instanceof z.ZodError
        ? error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')
        : error.message;
      res.status(400).json({ message: `Erro de validação: ${errorMessage}` });
    }
  });

  app.patch("/api/categories/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      if (!parsePositiveIntId(id)) {
        return res.status(400).json({ message: "ID inválido" });
      }

      const existingCategory = await storage.getCategory(id);
      if (!existingCategory || !isAllowed(existingCategory.userId, userId)) {
        return res.status(404).json({ message: "Categoria não encontrada" });
      }

      const validatedCategory = insertCategorySchema.partial().parse(req.body);
      const category = await storage.updateCategory(id, validatedCategory);
      if (!category) {
        return res.status(404).json({ message: "Categoria não encontrada" });
      }

      await storage.createActivityLog(userId, {
        action: "update",
        entityType: "category",
        entityId: category.id,
        message: `Categoria "${category.name}" foi atualizada`,
        metadata: JSON.stringify({ changes: validatedCategory })
      });

      res.json(category);
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para atualização da categoria" });
    }
  });

  app.delete("/api/categories/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      if (!parsePositiveIntId(id)) {
        return res.status(400).json({ message: "ID inválido" });
      }

      const categoryToDelete = await storage.getCategory(id);
      if (!categoryToDelete || !isAllowed(categoryToDelete.userId, userId)) {
        return res.status(404).json({ message: "Categoria não encontrada" });
      }

      const billsUsingCategory = await storage.getBills(userId);
      const isBeingUsed = billsUsingCategory.some(bill => bill.categoryId === parseInt(id));

      if (isBeingUsed) {
        return res.status(400).json({ message: "Não é possível excluir categoria que está sendo usada por contas existentes" });
      }

      const success = await storage.deleteCategory(id);
      if (!success) {
        return res.status(404).json({ message: "Categoria não encontrada" });
      }

      await storage.createActivityLog(userId, {
        action: "delete",
        entityType: "category",
        entityId: parseInt(id),
        message: `Categoria "${categoryToDelete.name}" foi excluída`,
        metadata: JSON.stringify({ color: categoryToDelete.color })
      });

      res.json({ message: "Categoria excluída com sucesso" });
    } catch (error) {
      res.status(500).json({ message: "Erro ao excluir categoria" });
    }
  });

  // Notifications routes (registra apenas disparos automáticos do WhatsApp)
  app.get("/api/notifications", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { isRead } = req.query;
      const notifications = await storage.getNotifications(
        userId,
        isRead !== undefined ? isRead === 'true' : undefined
      );
      res.json(notifications);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar notificações" });
    }
  });

  app.post("/api/notifications", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const validatedNotification = insertNotificationSchema.parse(req.body);
      const notification = await storage.createNotification(userId, validatedNotification);
      res.status(201).json(notification);
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para criação da notificação" });
    }
  });

  app.patch("/api/notifications/:id/read", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      if (!parsePositiveIntId(id)) {
        return res.status(400).json({ message: "ID inválido" });
      }

      const notification = await storage.getNotification(id);
      if (!notification || !isAllowed(notification.userId, userId)) {
        return res.status(404).json({ message: "Notificação não encontrada" });
      }

      await storage.markNotificationAsRead(id);
      res.json({ message: "Notificação marcada como lida" });
    } catch (error) {
      res.status(500).json({ message: "Erro ao atualizar notificação" });
    }
  });

  app.patch("/api/notifications/:userId/read-all", isAuthenticated, async (req, res) => {
    try {
      const authUserId = getAuthenticatedUserId(req);
      const { userId } = req.params;
      const parsedTargetUserId = parsePositiveIntId(userId);

      if (!parsedTargetUserId || !isAllowed(parsedTargetUserId, authUserId)) {
        return res.status(403).json({ message: "Acesso negado" });
      }

      await storage.markAllNotificationsAsRead(authUserId);
      res.json({ message: "Todas as notificações marcadas como lidas" });
    } catch (error) {
      res.status(500).json({ message: "Erro ao marcar todas como lidas" });
    }
  });

  // Activity Logs
  app.get("/api/logs", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const rawLimit = req.query.limit ? Number.parseInt(String(req.query.limit), 10) : 50;
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 50;
      const logs = await storage.getActivityLogs(userId, limit);
      res.json(logs);
    } catch (error) {
      console.error("Erro ao carregar logs:", error);
      res.status(500).json({ message: "Erro ao carregar logs de atividade" });
    }
  });

  const isSamemonth = (dateVal: string | Date | null, month: number, year: number) => {
    if (!dateVal) return false;
    try {
      const d = new Date(dateVal);
      if (isNaN(d.getTime())) return false;
      return d.getUTCMonth() === month && d.getUTCFullYear() === year;
    } catch (e) {
      return false;
    }
  };



  const getAIFinancialDataContext = async (userId: string) => {
    const refDate = new Date();
    const [bills, incomes, categories, logs, incomeSources] = await Promise.all([
      storage.getBills(userId),
      storage.getIncomes(userId),
      storage.getCategories(userId),
      storage.getActivityLogs(userId, 20),
      storage.getIncomeSources(userId)
    ]);

    // Calculate Next Month Data
    const nextMonthDate = new Date(refDate);
    nextMonthDate.setMonth(nextMonthDate.getMonth() + 1);
    const nextMonthVal = nextMonthDate.getMonth();
    const nextYearVal = nextMonthDate.getFullYear();

    const nextMonthBills = bills.filter(b => b.isRecurring !== false || isSamemonth(b.dueDate, nextMonthVal, nextYearVal));
    const nextMonthExpenses = nextMonthBills.reduce((sum, b) => sum + Number(b.amount), 0);

    const calculateStatsForMonth = (month: number, year: number) => {
      const d = new Date(year, month, 1);
      const m = d.getMonth();
      const y = d.getFullYear();

      const monthIncomes = incomes.filter(i => {
        if (i.isRecurring !== false) return true;
        return isSamemonth(i.date, m, y);
      });
      const totalIncome = monthIncomes.reduce((sum, i) => sum + Number(i.amount), 0);

      const monthBills = bills.filter(b => {
        if (b.isRecurring !== false) return true;
        return isSamemonth(b.dueDate, m, y);
      });
      const totalExpenses = monthBills.reduce((sum, b) => sum + Number(b.amount), 0);

      return {
        month: d.toLocaleString('pt-BR', { month: 'short' }),
        receitas: totalIncome,
        despesas: totalExpenses,
      };
    };

    const history = [];
    for (let i = 5; i >= 0; i--) {
      let m = refDate.getMonth() - i;
      let y = refDate.getFullYear();
      if (m < 0) { m += 12; y -= 1; }
      const stats = calculateStatsForMonth(m, y);
      history.push({
        month: stats.month,
        income: stats.receitas,
        expenses: stats.despesas
      });
    }

    const currentMonth = refDate.getMonth();
    const currentYear = refDate.getFullYear();

    const currentBills = bills.filter(b => b.isRecurring !== false || isSamemonth(b.dueDate, currentMonth, currentYear));
    const currentIncomes = incomes.filter(i => i.isRecurring !== false || isSamemonth(i.date, currentMonth, currentYear));

    const totalIncome = currentIncomes.reduce((sum, i) => sum + Number(i.amount), 0);
    const totalExpenses = currentBills.reduce((sum, b) => sum + Number(b.amount), 0);

    const categoryStats = categories.map(c => {
      const totalAmount = currentBills.filter(b => b.categoryId === c.id).reduce((sum, b) => sum + Number(b.amount), 0);
      const percentage = totalExpenses > 0 ? (totalAmount / totalExpenses) * 100 : 0;
      return {
        name: c.name,
        totalAmount,
        percentage
      };
    }).filter(c => c.totalAmount > 0);

    const nextMonthIncomes = incomes.filter(i => i.isRecurring !== false || isSamemonth(i.date, nextMonthVal, nextYearVal));
    const nextMonthTotalIncome = nextMonthIncomes.reduce((sum, i) => sum + Number(i.amount), 0);

    return {
      monthlyIncome: totalIncome,
      monthlyExpenses: totalExpenses,
      bills: currentBills.map(b => ({
        name: b.name,
        amount: Number(b.amount),
        category: categories.find(c => c.id === b.categoryId)?.name || "Geral",
        dueDay: b.dueDay || (b.dueDate ? new Date(b.dueDate).getDate() : 1)
      })),
      incomes: currentIncomes.map(i => ({
        source: incomeSources.find(s => s.id === i.incomeSourceId)?.name || i.source || "Renda",
        amount: Number(i.amount),
        date: i.date || ""
      })),
      nextMonth: {
        expenses: nextMonthExpenses,
        totalIncome: nextMonthTotalIncome,
        incomes: nextMonthIncomes.map(i => ({
          source: incomeSources.find(s => s.id === i.incomeSourceId)?.name || i.source || "Renda Prevista",
          amount: Number(i.amount)
        })),
        bills: nextMonthBills.map(b => ({
          name: b.name,
          amount: Number(b.amount),
          dueDate: b.dueDate
        }))
      },
      categories: categoryStats,
      history: history,
      logs: logs.map(l => ({
        action: l.action,
        message: l.message,
        createdAt: l.createdAt
      }))
    };
  };

  // AI Assistant routes (rate-limited + validated)
  app.post("/api/ai-advice", isAuthenticated, aiRateLimit, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { getAIFinancialAdvice } = await import("./services/aiAssistant");

      const financialData = await getAIFinancialDataContext(userId);
      const advice = await getAIFinancialAdvice(financialData);
      res.json(advice);
    } catch (error: any) {
      console.error("Erro ao gerar dicas de IA:", error);
      res.status(500).json({ message: "Erro ao processar análise de IA" });
    }
  });

  app.post("/api/ai-chat", isAuthenticated, aiRateLimit, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const parsed = aiChatSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.errors[0]?.message || "Dados inválidos para o chat" });
      }

      const { message, history } = parsed.data;
      const { getAIChatResponse } = await import("./services/aiAssistant");

      const [financialData, currentUser] = await Promise.all([
        getAIFinancialDataContext(userId),
        storage.getUser(userId),
      ]);
      const firstName = (currentUser?.firstName || "").toLowerCase();
      const parentTitle = firstName.includes("daniel")
        ? "Papai"
        : firstName.includes("kelly")
          ? "Mamãe"
          : currentUser?.firstName || "Papai/Mamãe";
      const responseText = await getAIChatResponse(message, financialData, history, parentTitle);

      res.json({ response: responseText });
    } catch (error: any) {
      console.error("Erro no chat de IA:", error);
      res.status(500).json({ message: "Erro ao processar mensagem do chat" });
    }
  });

  // Export & MinIO/S3 Reports routes
  app.get("/api/export", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const formatParam = String(req.query.format || "json").toLowerCase();
      if (!["json", "excel", "pdf"].includes(formatParam)) {
        return res.status(400).json({ message: "Formato inválido. Use json, excel ou pdf." });
      }

      const [user, categories, bills, incomes, transactions, notifications, goals] = await Promise.all([
        storage.getUser(userId),
        storage.getCategories(userId),
        storage.getBills(userId),
        storage.getIncomes(userId),
        storage.getTransactions(userId),
        storage.getNotifications(userId),
        storage.getGoals(userId),
      ]);

      const safeUser = user
        ? {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
          }
        : {};

      const exportPayload = {
        user: safeUser,
        categories,
        bills,
        incomes,
        transactions,
        notifications,
        goals,
        exportedAt: new Date().toISOString(),
      };

      const dateTag = new Date().toISOString().split("T")[0];
      const { ExportService } = await import("./services/exportService");
      const { s3StorageService } = await import("./services/s3Storage");

      if (formatParam === "excel") {
        const buffer = ExportService.generateExcel(exportPayload);
        const filename = `finanfamily-relatorio-${dateTag}.xlsx`;
        const contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

        // Arquivar cópia no MinIO em segundo plano (se configurado)
        if (s3StorageService.isConfigured()) {
          s3StorageService
            .uploadReport(userId, filename, buffer, contentType)
            .catch((err) => console.error("Erro ao arquivar Excel no MinIO:", err));
        }

        res.setHeader("Content-Type", contentType);
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buffer);
      }

      if (formatParam === "pdf") {
        const buffer = await ExportService.generatePDF(exportPayload);
        const filename = `finanfamily-relatorio-${dateTag}.pdf`;
        const contentType = "application/pdf";

        if (s3StorageService.isConfigured()) {
          s3StorageService
            .uploadReport(userId, filename, buffer, contentType)
            .catch((err) => console.error("Erro ao arquivar PDF no MinIO:", err));
        }

        res.setHeader("Content-Type", contentType);
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buffer);
      }

      // JSON
      const filename = `finanfamily-backup-${dateTag}.json`;
      const jsonBuffer = Buffer.from(JSON.stringify(exportPayload, null, 2), "utf8");

      if (s3StorageService.isConfigured()) {
        s3StorageService
          .uploadReport(userId, filename, jsonBuffer, "application/json")
          .catch((err) => console.error("Erro ao arquivar JSON no MinIO:", err));
      }

      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.json(exportPayload);
    } catch (error) {
      console.error("Erro ao exportar dados:", error);
      res.status(500).json({ message: "Erro ao gerar relatório para exportação" });
    }
  });

  app.get("/api/reports/saved", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { s3StorageService } = await import("./services/s3Storage");

      if (!s3StorageService.isConfigured()) {
        return res.json({ configured: false, reports: [] });
      }

      const reports = await s3StorageService.listUserReports(userId);
      res.json({ configured: true, reports });
    } catch (error) {
      console.error("Erro ao listar relatórios salvos no MinIO:", error);
      res.status(500).json({ message: "Erro ao listar relatórios salvos" });
    }
  });

  app.get("/api/reports/saved/download", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const key = typeof req.query.key === "string" ? req.query.key : "";
      if (!key) {
        return res.status(400).json({ message: "Chave do relatório é obrigatória" });
      }

      const { s3StorageService } = await import("./services/s3Storage");
      const file = await s3StorageService.getUserReportStream(userId, key);
      if (!file) {
        return res.status(404).json({ message: "Relatório não encontrado" });
      }

      res.setHeader("Content-Type", file.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
      file.stream.pipe(res);
    } catch (error: any) {
      if (error?.message === "Acesso negado ao arquivo solicitado") {
        return res.status(403).json({ message: "Acesso negado" });
      }
      console.error("Erro ao baixar relatório do MinIO:", error);
      res.status(500).json({ message: "Erro ao baixar relatório" });
    }
  });

  app.delete("/api/reports/saved", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const key = typeof req.body?.key === "string" ? req.body.key : "";
      if (!key) {
        return res.status(400).json({ message: "Chave do relatório é obrigatória" });
      }

      const { s3StorageService } = await import("./services/s3Storage");
      await s3StorageService.deleteUserReport(userId, key);
      res.status(204).send();
    } catch (error: any) {
      if (error?.message === "Acesso negado ao arquivo solicitado") {
        return res.status(403).json({ message: "Acesso negado" });
      }
      console.error("Erro ao excluir relatório do MinIO:", error);
      res.status(500).json({ message: "Erro ao excluir relatório" });
    }
  });

  // Upload e leitura de foto de perfil via MinIO (com validação de tipo e tamanho)
  const multerModule = await import("multer");
  const avatarUpload = multerModule.default({
    storage: multerModule.default.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 }, // Máximo 2MB
  });

  const detectImageType = (buf: Buffer): { mime: string; ext: string } | null => {
    if (buf.length < 12) return null;
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { mime: "image/jpeg", ext: "jpg" };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { mime: "image/png", ext: "png" };
    }
    // WEBP: RIFF....WEBP
    if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
      return { mime: "image/webp", ext: "webp" };
    }
    return null;
  };

  app.post("/api/user/photo", isAuthenticated, validateCSRFToken, avatarUpload.single("photo"), async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const file = req.file;
      if (!file || !file.buffer) {
        return res.status(400).json({ message: "Nenhuma imagem enviada" });
      }

      const detected = detectImageType(file.buffer);
      if (!detected) {
        return res.status(400).json({ message: "Formato inválido. Envie apenas JPG, PNG ou WEBP (até 2MB)." });
      }

      const { s3StorageService } = await import("./services/s3Storage");
      if (!s3StorageService.isConfigured()) {
        return res.status(503).json({ message: "Armazenamento de imagens não configurado no servidor" });
      }

      const uploaded = await s3StorageService.uploadAvatar(userId, file.buffer, detected.mime, detected.ext);
      if (!uploaded) {
        return res.status(500).json({ message: "Não foi possível salvar a imagem" });
      }

      const profileImageUrl = `/api/user/photo?key=${encodeURIComponent(uploaded.key)}`;
      await storage.updateUser(userId, { profileImageUrl });

      res.json({ profileImageUrl });
    } catch (error) {
      console.error("Erro no upload de avatar:", error);
      res.status(500).json({ message: "Erro ao atualizar foto de perfil" });
    }
  });

  app.get("/api/user/photo", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const key = typeof req.query.key === "string" ? req.query.key : "";
      if (!key) {
        return res.status(400).json({ message: "Chave da imagem é obrigatória" });
      }

      const { s3StorageService } = await import("./services/s3Storage");
      const avatar = await s3StorageService.getAvatarStream(userId, key);
      if (!avatar) {
        return res.status(404).json({ message: "Imagem não encontrada" });
      }

      res.setHeader("Content-Type", avatar.contentType);
      res.setHeader("Cache-Control", "private, max-age=3600");
      avatar.stream.pipe(res);
    } catch (error: any) {
      if (error?.message === "Acesso negado ao avatar solicitado") {
        return res.status(403).json({ message: "Acesso negado" });
      }
      res.status(500).json({ message: "Erro ao carregar foto de perfil" });
    }
  });

  // Status e disparo manual / teste de lembretes WhatsApp via n8n
  app.get("/api/whatsapp/status", isAuthenticated, async (_req, res) => {
    try {
      const { whatsappReminderService } = await import("./services/whatsappReminderService");
      res.json(whatsappReminderService.getStatus());
    } catch (error) {
      res.status(500).json({ message: "Erro ao verificar status do WhatsApp" });
    }
  });

  app.post("/api/whatsapp/test", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { whatsappReminderService } = await import("./services/whatsappReminderService");

      if (!whatsappReminderService.isConfigured()) {
        return res.status(400).json({ message: "Variável WEBHOOK_N8N não configurada no servidor." });
      }

      const result = await whatsappReminderService.sendUpcomingBillReminders({
        userId,
        force: true,
        ignoreBusinessHours: true,
        sendTestFallback: true,
      });

      res.json(result);
    } catch (error) {
      console.error("Erro ao disparar lembrete WhatsApp:", error);
      res.status(500).json({ message: "Erro ao disparar lembrete via WhatsApp" });
    }
  });

  // Webhook server-to-server do n8n para comandos via WhatsApp (protegido por N8N_API_SECRET + whitelist de números)
  app.post("/api/webhooks/whatsapp-command", aiRateLimit, async (req, res) => {
    try {
      const expectedSecret = process.env.N8N_API_SECRET;
      if (!expectedSecret || expectedSecret.length < 16) {
        return res.status(503).json({ shouldReply: false, message: "N8N_API_SECRET não configurada no servidor" });
      }

      const providedKey = typeof req.headers["x-api-key"] === "string" ? req.headers["x-api-key"] : "";
      if (!providedKey || !safeTokenEqual(providedKey, expectedSecret)) {
        logSecurityEvent({
          type: "SUSPICIOUS_ACTIVITY",
          ip: req.ip || "unknown",
          userAgent: req.get("User-Agent"),
          details: { reason: "Invalid x-api-key on WhatsApp command webhook", endpoint: "/api/webhooks/whatsapp-command" },
          severity: "HIGH",
        });
        return res.status(401).json({ shouldReply: false, message: "Não autorizado" });
      }

      const numero = typeof req.body?.numero === "string" ? req.body.numero : "";
      const mensagem = typeof req.body?.mensagem === "string" ? req.body.mensagem : "";
      const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64 : "";
      const audioMimeType = typeof req.body?.audioMimeType === "string" ? req.body.audioMimeType : "audio/ogg";
      const mediaBase64 = typeof req.body?.mediaBase64 === "string" ? req.body.mediaBase64 : "";
      const mediaMimeType = typeof req.body?.mediaMimeType === "string" ? req.body.mediaMimeType : "";
      const mediaFileName = typeof req.body?.mediaFileName === "string" ? req.body.mediaFileName : "";

      if (!numero || (!mensagem && !audioBase64 && !mediaBase64)) {
        return res.status(400).json({ shouldReply: false, message: "Campos numero e mensagem (ou audioBase64/mediaBase64) são obrigatórios" });
      }

      const { processWhatsAppCommand } = await import("./services/whatsappCommandService");
      const result = await processWhatsAppCommand({
        numero,
        mensagem,
        audioBase64,
        audioMimeType,
        mediaBase64,
        mediaMimeType,
        mediaFileName,
      });
      res.json(result);
    } catch (error) {
      console.error("[WhatsApp Command Webhook] Erro:", error);
      res.status(500).json({ shouldReply: false, message: "Erro ao processar comando" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
