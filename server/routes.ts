import type { Express } from "express";
import { createServer, type Server } from "http";
import bcrypt from "bcrypt";
import { storage } from "./storage";
import { 
  insertBillSchema, 
  updateBillSchema,
  insertIncomeSchema, 
  insertNotificationSchema,
  insertCategorySchema,
  insertGoalSchema,
  updateGoalSchema,
  insertActivityLogSchema,
  insertUserSettingsSchema,
  updateUserSettingsSchema
} from "@shared/schema";
import { getAIFinancialAdvice, analyzeBillPatterns, type FinancialData } from "./services/aiAssistant";
import { sendBillReminderEmail, sendOverdueNotificationEmail } from "./services/emailService";
import { setupAuth, isAuthenticated, getAuthenticatedUserId } from "./auth";
import { validateCSRFToken, logAuthEvent, securityLogger } from "./security";
import { body, param, validationResult } from "express-validator";

export async function registerRoutes(app: Express): Promise<Server> {
  
  // Configure authentication
  setupAuth(app);
  
  // **CORREÇÃO CRÍTICA**: Configurar segurança APÓS autenticação para garantir que req.session existe
  const { setupSecurity } = await import("./security");
  setupSecurity(app);
  
  // Authentication status route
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
  
  // Dashboard data
  app.get("/api/dashboard", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const currentDate = new Date();
      const currentMonth = currentDate.getMonth() + 1;
      const currentYear = currentDate.getFullYear();

      const [bills, incomes, transactions, categories] = await Promise.all([
        storage.getBills(userId),
        storage.getIncomes(userId),
        storage.getTransactions(userId, currentMonth, currentYear),
        storage.getCategories(userId)
      ]);

      // Calculate monthly totals
      const monthlyIncome = incomes
        .filter(i => i.isRecurring)
        .reduce((sum, income) => sum + parseFloat(income.amount), 0);

      const monthlyExpenses = bills
        .reduce((sum, bill) => sum + parseFloat(bill.amount), 0);

      // Calculate category breakdown
      const categoryBreakdown = categories.map(category => {
        const categoryBills = bills.filter(b => b.categoryId === category.id);
        const totalAmount = categoryBills.reduce((sum, bill) => sum + parseFloat(bill.amount), 0);
        const percentage = monthlyExpenses > 0 ? (totalAmount / monthlyExpenses) * 100 : 0;
        
        return {
          ...category,
          totalAmount,
          percentage: Math.round(percentage * 10) / 10
        };
      }).filter(c => c.totalAmount > 0);

      // Get upcoming bills (next 7 days)
      const today = currentDate.getDate();
      const upcomingBills = bills.filter(bill => {
        const daysUntilDue = bill.dueDay - today;
        return daysUntilDue >= 0 && daysUntilDue <= 7;
      }).length;

      res.json({
        monthlyIncome,
        monthlyExpenses,
        monthlyBalance: monthlyIncome - monthlyExpenses,
        upcomingBills,
        bills,
        incomes,
        categories,
        categoryBreakdown,
        transactions
      });
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar dashboard" });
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
        const category = await storage.getCategory(validatedBill.categoryId);
        if (!category || category.userId !== userId) {
          return res.status(400).json({ message: "Categoria não encontrada ou não pertence ao usuário" });
        }
      }
      
      const bill = await storage.createBill(userId, validatedBill);
      
      // Log da atividade
      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "bill",
        entityId: bill.id,
        message: `Conta "${bill.name}" foi criada`,
        metadata: JSON.stringify({ categoryId: bill.categoryId, amount: bill.amount })
      });
      
      res.status(201).json(bill);
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para criação da conta" });
    }
  });

  app.patch("/api/bills/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      const validatedData = updateBillSchema.parse(req.body);
      
      // Verify the bill belongs to the authenticated user
      const existingBill = await storage.getBill(id);
      if (!existingBill || existingBill.userId !== userId) {
        return res.status(404).json({ message: "Conta não encontrada" });
      }
      
      // Verify category ownership if categoryId is being updated
      if (validatedData.categoryId) {
        const category = await storage.getCategory(validatedData.categoryId);
        if (!category || category.userId !== userId) {
          return res.status(400).json({ message: "Categoria não encontrada ou não pertence ao usuário" });
        }
      }
      
      const bill = await storage.updateBill(id, validatedData);
      if (!bill) {
        return res.status(404).json({ message: "Conta não encontrada" });
      }
      
      // Log da atividade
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
      
      // Verify the bill belongs to the authenticated user
      const billToDelete = await storage.getBill(id);
      if (!billToDelete || billToDelete.userId !== userId) {
        return res.status(404).json({ message: "Conta não encontrada" });
      }
      
      const deleted = await storage.deleteBill(id);
      if (!deleted) {
        return res.status(404).json({ message: "Conta não encontrada" });
      }
      
      // Log da atividade
      await storage.createActivityLog(userId, {
        action: "delete",
        entityType: "bill",
        entityId: id,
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
      
      // Log da atividade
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
      
      // Log da atividade
      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "category",
        entityId: category.id,
        message: `Categoria "${category.name}" foi criada`,
        metadata: JSON.stringify({ color: category.color, icon: category.icon })
      });
      
      res.status(201).json(category);
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para criação da categoria" });
    }
  });

  app.patch("/api/categories/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      
      // Verify the category belongs to the authenticated user
      const existingCategory = await storage.getCategory(id);
      if (!existingCategory || existingCategory.userId !== userId) {
        return res.status(404).json({ message: "Categoria não encontrada" });
      }
      
      const validatedCategory = insertCategorySchema.partial().parse(req.body);
      const category = await storage.updateCategory(id, validatedCategory);
      if (!category) {
        return res.status(404).json({ message: "Categoria não encontrada" });
      }
      
      // Log da atividade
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
      
      // Verify the category belongs to the authenticated user
      const categoryToDelete = await storage.getCategory(id);
      if (!categoryToDelete || categoryToDelete.userId !== userId) {
        return res.status(404).json({ message: "Categoria não encontrada" });
      }
      
      // Check if category is being used by any bills
      const billsUsingCategory = await storage.getBills(userId);
      const isBeingUsed = billsUsingCategory.some(bill => bill.categoryId === id);
      
      if (isBeingUsed) {
        return res.status(400).json({ message: "Não é possível excluir categoria que está sendo usada por contas existentes" });
      }
      
      const success = await storage.deleteCategory(id);
      if (!success) {
        return res.status(404).json({ message: "Categoria não encontrada" });
      }
      
      // Log da atividade
      if (categoryToDelete) {
        await storage.createActivityLog(userId, {
          action: "delete",
          entityType: "category",
          entityId: id,
          message: `Categoria "${categoryToDelete.name}" foi excluída`,
          metadata: JSON.stringify({ color: categoryToDelete.color })
        });
      }
      
      res.json({ message: "Categoria excluída com sucesso" });
    } catch (error) {
      res.status(500).json({ message: "Erro ao excluir categoria" });
    }
  });

  // Notifications routes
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
      
      // Verify the notification belongs to the authenticated user
      const notification = await storage.getNotification(id);
      if (!notification || notification.userId !== userId) {
        return res.status(404).json({ message: "Notificação não encontrada" });
      }
      
      const success = await storage.markNotificationAsRead(id);
      if (!success) {
        return res.status(404).json({ message: "Notificação não encontrada" });
      }
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ message: "Erro ao marcar notificação como lida" });
    }
  });

  app.patch("/api/notifications/read-all", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const success = await storage.markAllNotificationsAsRead(userId);
      res.json({ success });
    } catch (error) {
      res.status(500).json({ message: "Erro ao marcar todas as notificações como lidas" });
    }
  });

  // AI Assistant routes
  app.post("/api/ai-advice", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      
      const [bills, incomes, categories] = await Promise.all([
        storage.getBills(userId),
        storage.getIncomes(userId),
        storage.getCategories(userId)
      ]);

      const monthlyIncome = incomes
        .filter(i => i.isRecurring)
        .reduce((sum, income) => sum + parseFloat(income.amount), 0);

      const monthlyExpenses = bills
        .reduce((sum, bill) => sum + parseFloat(bill.amount), 0);

      const categoryBreakdown = categories.map(category => {
        const categoryBills = bills.filter(b => b.categoryId === category.id);
        const totalAmount = categoryBills.reduce((sum, bill) => sum + parseFloat(bill.amount), 0);
        const percentage = monthlyExpenses > 0 ? (totalAmount / monthlyExpenses) * 100 : 0;
        
        return {
          name: category.name,
          totalAmount,
          percentage: Math.round(percentage * 10) / 10
        };
      }).filter(c => c.totalAmount > 0);

      const financialData: FinancialData = {
        monthlyIncome,
        monthlyExpenses,
        bills: bills.map(b => ({
          name: b.name,
          amount: parseFloat(b.amount),
          category: categories.find(c => c.id === b.categoryId)?.name || "Outros",
          dueDay: b.dueDay
        })),
        categories: categoryBreakdown
      };

      const advice = await getAIFinancialAdvice(financialData);
      res.json(advice);
    } catch (error) {
      console.error("AI advice error:", error);
      res.status(500).json({ message: "Erro ao obter dicas da IA" });
    }
  });

  app.post("/api/ai-analysis", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      
      const [bills, incomes, categories] = await Promise.all([
        storage.getBills(userId),
        storage.getIncomes(userId),
        storage.getCategories(userId)
      ]);

      const monthlyIncome = incomes
        .filter(i => i.isRecurring)
        .reduce((sum, income) => sum + parseFloat(income.amount), 0);

      const monthlyExpenses = bills
        .reduce((sum, bill) => sum + parseFloat(bill.amount), 0);

      const financialData: FinancialData = {
        monthlyIncome,
        monthlyExpenses,
        bills: bills.map(b => ({
          name: b.name,
          amount: parseFloat(b.amount),
          category: categories.find(c => c.id === b.categoryId)?.name || "Outros",
          dueDay: b.dueDay
        })),
        categories: []
      };

      const analysis = await analyzeBillPatterns(financialData);
      res.json({ analysis });
    } catch (error) {
      res.status(500).json({ message: "Erro ao obter análise da IA" });
    }
  });

  // Email notification routes
  app.post("/api/send-reminders", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "Usuário não encontrado" });
      }

      const bills = await storage.getBills(userId);
      const today = new Date();
      const currentDay = today.getDate();

      // Find bills due in the next 3 days
      const upcomingBills = bills.filter(bill => {
        const daysUntilDue = bill.dueDay - currentDay;
        return daysUntilDue >= 0 && daysUntilDue <= 3;
      });

      const emailResults = await Promise.all(
        upcomingBills.map(bill => 
          sendBillReminderEmail(
            user.email || "daniel@email.com",
            `${user.firstName} ${user.lastName}`,
            bill.name,
            bill.amount,
            `${bill.dueDay}/${today.getMonth() + 1}/${today.getFullYear()}`
          )
        )
      );

      res.json({ 
        sent: emailResults.filter(Boolean).length,
        total: upcomingBills.length 
      });
    } catch (error) {
      res.status(500).json({ message: "Erro ao enviar lembretes" });
    }
  });

  // Activity Logs routes
  app.get("/api/logs", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { limit } = req.query;
      const activityLogs = await storage.getActivityLogs(
        userId,
        limit ? parseInt(limit as string) : undefined
      );
      res.json(activityLogs);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar logs de atividade" });
    }
  });

  app.post("/api/logs", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const validatedLog = insertActivityLogSchema.parse(req.body);
      const activityLog = await storage.createActivityLog(userId, validatedLog);
      res.status(201).json(activityLog);
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para criação do log" });
    }
  });

  // Goals routes
  app.get("/api/goals", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const goals = await storage.getGoals(userId);
      res.json(goals);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar metas" });
    }
  });

  app.post("/api/goals", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const validatedGoal = insertGoalSchema.parse(req.body);
      const goal = await storage.createGoal(userId, validatedGoal);
      
      // Log da atividade
      await storage.createActivityLog(userId, {
        action: "create",
        entityType: "goal",
        entityId: goal.id,
        message: `Meta "${goal.name}" foi criada`,
        metadata: JSON.stringify({ targetAmount: goal.targetAmount, targetDate: goal.targetDate })
      });
      
      res.status(201).json(goal);
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para criação da meta" });
    }
  });

  app.patch("/api/goals/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      
      // Verify the goal belongs to the authenticated user
      const existingGoal = await storage.getGoal(id);
      if (!existingGoal || existingGoal.userId !== userId) {
        return res.status(404).json({ message: "Meta não encontrada" });
      }
      
      const validatedData = updateGoalSchema.parse(req.body);
      const goal = await storage.updateGoal(id, validatedData);
      if (!goal) {
        return res.status(404).json({ message: "Meta não encontrada" });
      }
      
      // Log da atividade
      await storage.createActivityLog(userId, {
        action: "update",
        entityType: "goal",
        entityId: goal.id,
        message: `Meta "${goal.name}" foi atualizada`,
        metadata: JSON.stringify({ changes: validatedData })
      });
      
      res.json(goal);
    } catch (error) {
      res.status(500).json({ message: "Erro ao atualizar meta" });
    }
  });

  app.delete("/api/goals/:id", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { id } = req.params;
      
      // Verify the goal belongs to the authenticated user
      const goalToDelete = await storage.getGoal(id);
      if (!goalToDelete || goalToDelete.userId !== userId) {
        return res.status(404).json({ message: "Meta não encontrada" });
      }
      
      const deleted = await storage.deleteGoal(id);
      if (!deleted) {
        return res.status(404).json({ message: "Meta não encontrada" });
      }
      
      // Log da atividade
      await storage.createActivityLog(userId, {
        action: "delete",
        entityType: "goal",
        entityId: id,
        message: `Meta "${goalToDelete.name}" foi excluída`,
        metadata: JSON.stringify({ targetAmount: goalToDelete.targetAmount })
      });
      
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Erro ao deletar meta" });
    }
  });

  // User profile routes
  app.get("/api/user", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "Usuário não encontrado" });
      }
      res.json(user);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar dados do usuário" });
    }
  });

  app.put("/api/user/profile", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { firstName, lastName, email } = req.body;
      
      // Basic validation
      if (!firstName || !lastName || !email) {
        return res.status(400).json({ message: "Todos os campos são obrigatórios" });
      }
      
      if (!/\S+@\S+\.\S+/.test(email)) {
        return res.status(400).json({ message: "Email inválido" });
      }
      
      const user = await storage.updateUser(userId, { firstName, lastName, email });
      if (!user) {
        return res.status(404).json({ message: "Usuário não encontrado" });
      }
      
      res.json(user);
    } catch (error) {
      res.status(500).json({ message: "Erro ao atualizar perfil" });
    }
  });

  app.put("/api/user/password", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { currentPassword, newPassword } = req.body;
      
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Senha atual e nova senha são obrigatórias" });
      }
      
      if (newPassword.length < 6) {
        return res.status(400).json({ message: "Nova senha deve ter pelo menos 6 caracteres" });
      }
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "Usuário não encontrado" });
      }
      
      // Verify current password
      const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
      if (!isCurrentPasswordValid) {
        return res.status(400).json({ message: "Senha atual incorreta" });
      }
      
      // Hash new password
      const hashedNewPassword = await bcrypt.hash(newPassword, 10);
      const updatedUser = await storage.updateUser(userId, { password: hashedNewPassword });
      
      res.json({ message: "Senha alterada com sucesso" });
    } catch (error) {
      res.status(500).json({ message: "Erro ao alterar senha" });
    }
  });

  app.post("/api/user/photo", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      
      // Handle multipart form data for file upload
      const multer = require('multer');
      const upload = multer({ 
        storage: multer.memoryStorage(),
        limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
        fileFilter: (req: any, file: any, cb: any) => {
          if (file.mimetype.startsWith('image/')) {
            cb(null, true);
          } else {
            cb(new Error('Apenas imagens são permitidas'), false);
          }
        }
      });
      
      upload.single('photo')(req, res, async (err: any) => {
        if (err) {
          return res.status(400).json({ message: err.message || "Erro no upload da foto" });
        }
        
        const file = (req as any).file;
        if (!file) {
          return res.status(400).json({ message: "Nenhuma foto foi enviada" });
        }
        
        // Convert to base64 for storage (in a real app, you'd upload to a cloud service)
        const photoData = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
        
        const user = await storage.updateUser(userId, { profileImageUrl: photoData });
        if (!user) {
          return res.status(404).json({ message: "Usuário não encontrado" });
        }
        
        res.json({ photoUrl: user.profileImageUrl });
      });
    } catch (error) {
      res.status(500).json({ message: "Erro ao enviar foto" });
    }
  });

  // User Settings endpoints
  app.get("/api/settings", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const settings = await storage.getUserSettings(userId);
      res.json(settings);
    } catch (error) {
      res.status(500).json({ message: "Erro ao carregar configurações" });
    }
  });

  app.put("/api/settings", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const validatedSettings = updateUserSettingsSchema.parse(req.body);
      const settings = await storage.upsertUserSettings(userId, validatedSettings);
      
      // Log activity
      await storage.createActivityLog(userId, {
        action: "update",
        entityType: "settings",
        entityId: settings.id,
        message: "Configurações atualizadas",
      });
      
      res.json(settings);
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para configurações" });
    }
  });

  // Data export endpoint
  app.get("/api/export", isAuthenticated, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { format = 'json' } = req.query;
      
      // Validate format parameter
      const validFormats = ['json', 'excel', 'pdf'];
      if (!validFormats.includes(format as string)) {
        return res.status(400).json({ message: "Formato inválido. Use: json, excel ou pdf" });
      }
      
      const data = await storage.exportUserData(userId);
      const dateStr = new Date().toISOString().split('T')[0];
      
      // Log activity
      await storage.createActivityLog(userId, {
        action: "export",
        entityType: "data",
        entityId: null,
        message: `Dados exportados em formato ${format}`,
      });

      if (format === 'excel') {
        const { ExportService } = await import('./services/exportService');
        const excelBuffer = ExportService.generateExcel(data as any);
        
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="finanfamily-relatorio-${dateStr}.xlsx"`);
        res.setHeader('Cache-Control', 'no-store');
        
        res.send(excelBuffer);
      } else if (format === 'pdf') {
        const { ExportService } = await import('./services/exportService');
        const pdfBuffer = await ExportService.generatePDF(data as any);
        
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="finanfamily-relatorio-${dateStr}.pdf"`);
        res.setHeader('Cache-Control', 'no-store');
        
        res.send(pdfBuffer);
      } else {
        // Default JSON export
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="finanfamily-backup-${dateStr}.json"`);
        res.setHeader('Cache-Control', 'no-store');
        
        res.json(data);
      }
    } catch (error) {
      console.error('Erro na exportação:', error);
      res.status(500).json({ message: "Erro ao exportar dados" });
    }
  });

  // Data import endpoint
  app.post("/api/import", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      const { data } = req.body;
      
      if (!data) {
        return res.status(400).json({ message: "Dados para importação são obrigatórios" });
      }
      
      const success = await storage.importUserData(userId, data);
      
      if (success) {
        // Log activity
        await storage.createActivityLog(userId, {
          action: "import",
          entityType: "data",
          entityId: null,
          message: "Dados importados",
        });
        
        res.json({ message: "Dados importados com sucesso" });
      } else {
        res.status(400).json({ message: "Erro ao importar dados" });
      }
    } catch (error) {
      res.status(500).json({ message: "Erro ao importar dados" });
    }
  });

  app.delete("/api/user", isAuthenticated, validateCSRFToken, async (req, res) => {
    try {
      const userId = getAuthenticatedUserId(req);
      
      // Delete all user data
      await storage.deleteUserData(userId);
      
      // Logout the user
      req.logout((err) => {
        if (err) {
          console.error('Error during logout:', err);
        }
      });
      
      res.json({ message: "Conta excluída com sucesso" });
    } catch (error) {
      res.status(500).json({ message: "Erro ao excluir conta" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
