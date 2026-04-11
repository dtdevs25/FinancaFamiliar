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
import { setupSecurity, validateCSRFToken } from "./security";
import { addMonths } from "date-fns";
import { z } from "zod";

export async function registerRoutes(app: Express): Promise<Server> {

  // Configure authentication
  setupAuth(app);

  const isAllowed = (ownerId: number | null, currentUserId: string | number) => {
    if (ownerId === null) return true;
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
    const url = googleCalendarService.getAuthUrl();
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
      const code = req.query.code as string;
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
      const enrichedBills = bills.map(bill => {
        const isRecurring = bill.isRecurring !== false;
        if (!isRecurring) return bill;
        const isPaidInPeriod = transactions.some(t =>
          t.billId === bill.id &&
          t.month === (refDate.getMonth() + 1) &&
          t.year === refDate.getFullYear() &&
          t.isPaid
        );
        // Return a new object with overridden isPaid status
        // We prefer the transaction status for recurring bills
        return { ...bill, isPaid: isPaidInPeriod };
      });


      const calculateStatsForMonth = (month: number, year: number) => {
        const d = new Date(year, month, 1);
        const m = d.getMonth();
        const y = d.getFullYear();

        // Incomes
        const monthIncomes = incomes.filter(i => {
          if (i.isRecurring !== false) return true;
          return isSamemonth(i.date, m, y);
        });

        const totalIncome = monthIncomes.reduce((sum, i) => sum + Number(i.amount), 0);

        // Expenses
        const monthBills = bills.filter(b => {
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
      res.status(500).json({ message: "Erro ao carregar dashboard", error: (error as Error).message });
    }
  });

  // Bills routes
  app.get("/api/bills", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const bills = await storage.getBills(userId);
      res.json(bills);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar contas" });
    }
  });

  app.post("/api/bills", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const validatedBill = insertBillSchema.parse(req.body);

      // Verify category ownership if categoryId is provided
      if (validatedBill.categoryId) {
        const category = await storage.getCategory(String(validatedBill.categoryId));
        if (!category || !isAllowed(category.userId, userId)) {
          return res.status(400).json({ message: "Categoria não encontrada ou não pertence ao usuário" });
        }
      }

      // Handle Installments: Create N bills
      if (validatedBill.isInstallment && validatedBill.totalInstallments && validatedBill.totalInstallments > 1) {
        const createdBills = [];
        let startDate: Date;
        if (validatedBill.dueDate) {
          const [y, m, d] = String(validatedBill.dueDate).split('-').map(Number);
          startDate = new Date(y, m - 1, d);
        } else {
          startDate = new Date();
        }

        for (let i = 0; i < validatedBill.totalInstallments; i++) {
          const nextDate = addMonths(startDate, i);
          const pad = (n: number) => n.toString().padStart(2, '0');
          const nextDateStr = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(nextDate.getDate())}`;

          const installmentData = {
            ...validatedBill,
            currentInstallment: i + 1,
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
          message: `Conta parcelada "${firstBill.name}" criada (${validatedBill.totalInstallments}x)`,
          metadata: JSON.stringify({ categoryId: firstBill.categoryId, totalAmount: Number(firstBill.amount) * (validatedBill.totalInstallments || 1) })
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

  app.patch("/api/bills/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      const validatedData = updateBillSchema.parse(req.body);

      const existingBill = await storage.getBill(id);
      if (!existingBill || !isAllowed(existingBill.userId, userId)) {
        return res.status(404).json({ message: "Conta não encontrada" });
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

          // Do not update isPaid on the recurring bill itself
          delete validatedData.isPaid;
          delete validatedData.paymentDate;
          delete validatedData.paymentMethod;
          delete validatedData.paymentSource;
        } else {
          // Delete transaction record for this period to "unpay"
          // Use current month/year if no date provided, or the date from payload
          await db.delete(schema.transactions).where(and(
            eq(schema.transactions.billId, existingBill.id),
            eq(schema.transactions.month, month),
            eq(schema.transactions.year, year)
          ));

          // Do not update isPaid on the recurring bill itself
          delete validatedData.isPaid;
          delete validatedData.paymentDate;
          delete validatedData.paymentMethod;
          delete validatedData.paymentSource;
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
      const validatedIncome = insertIncomeSchema.partial().parse(req.body);

      const existingIncome = await storage.getIncome(id);
      if (!existingIncome || !isAllowed(existingIncome.userId, userId)) {
        return res.status(404).json({ message: "Receita não encontrada" });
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

  // Notifications routes
  app.get("/api/notifications", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      await storage.checkBillNotifications(userId);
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

      if (!isAllowed(parseInt(userId), authUserId)) {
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
      const limit = req.query.limit ? parseInt(req.query.limit as string) : 50;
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
        source: incomeSources.find(s => s.id === i.sourceId)?.name || "Renda",
        amount: Number(i.amount),
        date: i.date
      })),
      nextMonth: {
        expenses: nextMonthExpenses,
        totalIncome: nextMonthTotalIncome,
        incomes: nextMonthIncomes.map(i => ({
          source: incomeSources.find(s => s.id === i.sourceId)?.name || "Renda Prevista",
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

  // AI Assistant routes
  app.post("/api/ai-advice", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { getAIFinancialAdvice } = await import("./services/aiAssistant");

      const financialData = await getAIFinancialDataContext(userId);
      const advice = await getAIFinancialAdvice(financialData);
      res.json(advice);
    } catch (error: any) {
      console.error("Erro ao gerar dicas de IA:", error);
      res.status(500).json({ message: "Erro ao processar análise de IA", error: error.message });
    }
  });

  app.post("/api/ai-chat", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { message, history } = req.body;
      const { getAIChatResponse } = await import("./services/aiAssistant");

      if (!message) {
        return res.status(400).json({ message: "Mensagem é obrigatória" });
      }

      const financialData = await getAIFinancialDataContext(userId);
      const responseText = await getAIChatResponse(message, financialData, history || []);

      res.json({ response: responseText });
    } catch (error: any) {
      console.error("Erro no chat de IA:", error);
      res.status(500).json({ message: "Erro ao processar mensagem do chat", error: error.message });
    }
  });


  const httpServer = createServer(app);
  return httpServer;
}
