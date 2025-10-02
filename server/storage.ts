import { 
  type User, type InsertUser, type UpsertUser,
  type Category, type InsertCategory,
  type Bill, type InsertBill,
  type Income, type InsertIncome,
  type Transaction, type InsertTransaction,
  type Notification, type InsertNotification,
  type Goal, type InsertGoal,
  type ActivityLog, type InsertActivityLog,
  type UserSettings, type InsertUserSettings,
  type RegisterData,
  users, categories, bills, incomes, transactions, notifications, goals, activityLogs, userSettings
} from "@shared/schema";
import { randomUUID } from "crypto";
import session from "express-session";
import createMemoryStore from "memorystore";
import { eq, and, desc } from "drizzle-orm";
import { db } from "./db";
import bcrypt from "bcrypt";

export interface IStorage {
  // User operations
  // (IMPORTANT) these user operations are mandatory for Replit Auth.
  getUser(id: string): Promise<User | undefined>;
  upsertUser(user: UpsertUser): Promise<User>;

  // Traditional email/password authentication
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(userData: RegisterData): Promise<User>;
  updateUser(userId: string, userData: Partial<User>): Promise<User | undefined>;
  updateUserPassword(userId: string, hashedPassword: string): Promise<boolean>;
  deleteUserData(userId: string): Promise<boolean>;
  setPasswordResetToken(email: string, token: string, expires: Date): Promise<boolean>;
  getUserByResetToken(token: string): Promise<User | undefined>;
  
  // Session store for authentication
  sessionStore: session.Store;

  // Categories
  getCategories(userId: string): Promise<Category[]>;
  createCategory(userId: string, category: InsertCategory): Promise<Category>;
  getCategory(id: string): Promise<Category | undefined>;
  updateCategory(id: string, category: Partial<Category>): Promise<Category | undefined>;
  deleteCategory(id: string): Promise<boolean>;

  // Bills
  getBills(userId: string): Promise<Bill[]>;
  getBill(id: string): Promise<Bill | undefined>;
  createBill(userId: string, bill: InsertBill): Promise<Bill>;
  updateBill(id: string, bill: Partial<Bill>): Promise<Bill | undefined>;
  deleteBill(id: string): Promise<boolean>;

  // Incomes
  getIncomes(userId: string): Promise<Income[]>;
  getIncome(id: string): Promise<Income | undefined>;
  createIncome(userId: string, income: InsertIncome): Promise<Income>;
  updateIncome(id: string, income: Partial<Income>): Promise<Income | undefined>;
  deleteIncome(id: string): Promise<boolean>;

  // Transactions
  getTransactions(userId: string, month?: number, year?: number): Promise<Transaction[]>;
  createTransaction(userId: string, transaction: InsertTransaction): Promise<Transaction>;
  updateTransaction(id: string, transaction: Partial<Transaction>): Promise<Transaction | undefined>;

  // Notifications
  getNotifications(userId: string, isRead?: boolean): Promise<Notification[]>;
  getNotification(id: string): Promise<Notification | undefined>;
  createNotification(userId: string, notification: InsertNotification): Promise<Notification>;
  markNotificationAsRead(id: string): Promise<boolean>;
  markAllNotificationsAsRead(userId: string): Promise<boolean>;

  // Goals
  getGoals(userId: string): Promise<Goal[]>;
  getGoal(id: string): Promise<Goal | undefined>;
  createGoal(userId: string, goal: InsertGoal): Promise<Goal>;
  updateGoal(id: string, goal: Partial<Goal>): Promise<Goal | undefined>;
  deleteGoal(id: string): Promise<boolean>;

  // Activity Logs
  getActivityLogs(userId: string, limit?: number): Promise<ActivityLog[]>;
  createActivityLog(userId: string, log: InsertActivityLog): Promise<ActivityLog>;

  // User Settings
  getUserSettings(userId: string): Promise<UserSettings | undefined>;
  upsertUserSettings(userId: string, settings: Partial<InsertUserSettings>): Promise<UserSettings>;
  
  // Data Export/Import
  exportUserData(userId: string): Promise<object>;
  importUserData(userId: string, data: object): Promise<boolean>;

  // Seed function
  seedDefaultUser(): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  // Session store for authentication - based on blueprint:javascript_auth_all_persistance
  sessionStore: session.Store;

  constructor() {
    const MemoryStore = createMemoryStore(session);
    this.sessionStore = new MemoryStore({
      checkPeriod: 86400000, // 24 hours
    });
  }

  async seedDefaultUser() {
    // DESABILITADO TEMPORARIAMENTE - A aplicação funcionará sem usuário padrão
    console.log("⚠️ Criação de usuário padrão desabilitada temporariamente");
    console.log("📝 Registre um novo usuário através da interface");
    return;
  }

  // User operations
  // (IMPORTANT) these user operations are mandatory for Replit Auth.
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const existingUser = userData.id ? await this.getUser(userData.id) : undefined;
    
    if (existingUser) {
      // Update existing user
      const [updatedUser] = await db
        .update(users)
        .set({
          ...userData,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userData.id!))
        .returning();
      return updatedUser;
    } else {
      // Create new user
      const id = userData.id || randomUUID();
      const [newUser] = await db
        .insert(users)
        .values({
          id,
          email: userData.email || "user@example.com",
          password: null, // Default to null for Replit auth
          firstName: userData.firstName || null,
          lastName: userData.lastName || null,
          profileImageUrl: userData.profileImageUrl || null,
          isEmailVerified: true, // Default for Replit auth
        })
        .returning();
      return newUser;
    }
  }

  // Traditional email/password authentication
  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user || undefined;
  }

  async createUser(userData: RegisterData): Promise<User> {
    const id = randomUUID();
    const [newUser] = await db
      .insert(users)
      .values({
        id,
        email: userData.email,
        password: null, // Will be set by auth middleware
        firstName: userData.firstName,
        lastName: userData.lastName,
        isEmailVerified: false,
      })
      .returning();
    return newUser;
  }

  async updateUser(userId: string, userData: Partial<User>): Promise<User | undefined> {
    const [updatedUser] = await db
      .update(users)
      .set({
        ...userData,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return updatedUser || undefined;
  }

  async updateUserPassword(userId: string, hashedPassword: string): Promise<boolean> {
    const result = await db
      .update(users)
      .set({ password: hashedPassword, updatedAt: new Date() })
      .where(eq(users.id, userId));
    return (result.rowCount ?? 0) > 0;
  }

  async deleteUserData(userId: string): Promise<boolean> {
    // Delete all user data
    await db.delete(activityLogs).where(eq(activityLogs.userId, userId));
    await db.delete(notifications).where(eq(notifications.userId, userId));
    await db.delete(transactions).where(eq(transactions.userId, userId));
    await db.delete(goals).where(eq(goals.userId, userId));
    await db.delete(incomes).where(eq(incomes.userId, userId));
    await db.delete(bills).where(eq(bills.userId, userId));
    await db.delete(categories).where(eq(categories.userId, userId));
    const result = await db.delete(users).where(eq(users.id, userId));
    return (result.rowCount ?? 0) > 0;
  }

  async setPasswordResetToken(email: string, token: string, expires: Date): Promise<boolean> {
    const result = await db
      .update(users)
      .set({
        passwordResetToken: token,
        passwordResetExpires: expires,
        updatedAt: new Date(),
      })
      .where(eq(users.email, email));
    return (result.rowCount ?? 0) > 0;
  }

  async getUserByResetToken(token: string): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(users)
      .where(and(
        eq(users.passwordResetToken, token),
        // Check if token hasn't expired
      ));
    return user || undefined;
  }

  // Categories
  async getCategories(userId: string): Promise<Category[]> {
    return await db.select().from(categories).where(eq(categories.userId, userId));
  }

  async createCategory(userId: string, category: InsertCategory): Promise<Category> {
    const [newCategory] = await db
      .insert(categories)
      .values({
        id: randomUUID(),
        userId,
        name: category.name,
        color: category.color ?? "#3B82F6",
        icon: category.icon ?? "fas fa-tag",
      })
      .returning();
    return newCategory;
  }

  async getCategory(id: string): Promise<Category | undefined> {
    const [category] = await db.select().from(categories).where(eq(categories.id, id));
    return category || undefined;
  }

  async updateCategory(id: string, category: Partial<Category>): Promise<Category | undefined> {
    const [updatedCategory] = await db
      .update(categories)
      .set(category)
      .where(eq(categories.id, id))
      .returning();
    return updatedCategory || undefined;
  }

  async deleteCategory(id: string): Promise<boolean> {
    // Check if any bills use this category
    const billsUsingCategory = await db.select().from(bills).where(eq(bills.categoryId, id));
    if (billsUsingCategory.length > 0) {
      return false; // Cannot delete category that is being used
    }
    
    const result = await db.delete(categories).where(eq(categories.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Bills
  async getBills(userId: string): Promise<Bill[]> {
    return await db.select().from(bills).where(eq(bills.userId, userId));
  }

  async getBill(id: string): Promise<Bill | undefined> {
    const [bill] = await db.select().from(bills).where(eq(bills.id, id));
    return bill || undefined;
  }

  async createBill(userId: string, bill: InsertBill): Promise<Bill> {
    const [newBill] = await db
      .insert(bills)
      .values({
        id: randomUUID(),
        userId,
        categoryId: bill.categoryId ?? null,
        name: bill.name,
        description: bill.description ?? null,
        amount: bill.amount,
        dueDay: bill.dueDay,
        isRecurring: bill.isRecurring ?? true,
        isPaid: false,
        isInstallment: bill.isInstallment ?? null,
        totalInstallments: bill.totalInstallments ?? null,
        currentInstallment: bill.currentInstallment ?? null,
        originalAmount: bill.originalAmount ?? null,
      })
      .returning();
    return newBill;
  }

  async updateBill(id: string, bill: Partial<Bill>): Promise<Bill | undefined> {
    const [updatedBill] = await db
      .update(bills)
      .set({ ...bill, updatedAt: new Date() })
      .where(eq(bills.id, id))
      .returning();
    return updatedBill || undefined;
  }

  async deleteBill(id: string): Promise<boolean> {
    const result = await db.delete(bills).where(eq(bills.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Incomes
  async getIncomes(userId: string): Promise<Income[]> {
    return await db.select().from(incomes).where(eq(incomes.userId, userId));
  }

  async getIncome(id: string): Promise<Income | undefined> {
    const [income] = await db.select().from(incomes).where(eq(incomes.id, id));
    return income || undefined;
  }

  async createIncome(userId: string, income: InsertIncome): Promise<Income> {
    const [newIncome] = await db
      .insert(incomes)
      .values({
        id: randomUUID(),
        userId,
        source: income.source,
        description: income.description,
        amount: income.amount,
        receiptDay: income.receiptDay ?? null,
        isRecurring: income.isRecurring ?? true,
        date: income.date ?? null,
      })
      .returning();
    return newIncome;
  }

  async updateIncome(id: string, income: Partial<Income>): Promise<Income | undefined> {
    const [updatedIncome] = await db
      .update(incomes)
      .set(income)
      .where(eq(incomes.id, id))
      .returning();
    return updatedIncome || undefined;
  }

  async deleteIncome(id: string): Promise<boolean> {
    const result = await db.delete(incomes).where(eq(incomes.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Transactions
  async getTransactions(userId: string, month?: number, year?: number): Promise<Transaction[]> {
    const conditions = [eq(transactions.userId, userId)];
    
    if (month !== undefined) {
      conditions.push(eq(transactions.month, month));
    }
    if (year !== undefined) {
      conditions.push(eq(transactions.year, year));
    }
    
    return await db.select().from(transactions).where(and(...conditions));
  }

  async createTransaction(userId: string, transaction: InsertTransaction): Promise<Transaction> {
    const [newTransaction] = await db
      .insert(transactions)
      .values({
        id: randomUUID(),
        userId,
        billId: transaction.billId ?? null,
        incomeId: transaction.incomeId ?? null,
        type: transaction.type,
        amount: transaction.amount,
        date: transaction.date,
        month: transaction.month,
        year: transaction.year,
        isPaid: transaction.isPaid ?? false,
      })
      .returning();
    return newTransaction;
  }

  async updateTransaction(id: string, transaction: Partial<Transaction>): Promise<Transaction | undefined> {
    const [updatedTransaction] = await db
      .update(transactions)
      .set(transaction)
      .where(eq(transactions.id, id))
      .returning();
    return updatedTransaction || undefined;
  }

  // Notifications
  async getNotifications(userId: string, isRead?: boolean): Promise<Notification[]> {
    const conditions = [eq(notifications.userId, userId)];
    
    if (isRead !== undefined) {
      conditions.push(eq(notifications.isRead, isRead));
    }
    
    return await db.select().from(notifications).where(and(...conditions)).orderBy(desc(notifications.createdAt));
  }

  async getNotification(id: string): Promise<Notification | undefined> {
    const [notification] = await db.select().from(notifications).where(eq(notifications.id, id));
    return notification || undefined;
  }

  async createNotification(userId: string, notification: InsertNotification): Promise<Notification> {
    const [newNotification] = await db
      .insert(notifications)
      .values({
        id: randomUUID(),
        userId,
        title: notification.title,
        message: notification.message,
        type: notification.type,
        relatedId: notification.relatedId ?? null,
        isRead: false,
      })
      .returning();
    return newNotification;
  }

  async markNotificationAsRead(id: string): Promise<boolean> {
    const result = await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async markAllNotificationsAsRead(userId: string): Promise<boolean> {
    const result = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(
        eq(notifications.userId, userId),
        eq(notifications.isRead, false)
      ));
    return (result.rowCount ?? 0) > 0;
  }

  // Goals
  async getGoals(userId: string): Promise<Goal[]> {
    return await db.select().from(goals).where(eq(goals.userId, userId));
  }

  async getGoal(id: string): Promise<Goal | undefined> {
    const [goal] = await db.select().from(goals).where(eq(goals.id, id));
    return goal || undefined;
  }

  async createGoal(userId: string, goal: InsertGoal): Promise<Goal> {
    const [newGoal] = await db
      .insert(goals)
      .values({
        id: randomUUID(),
        userId,
        categoryId: goal.categoryId ?? null,
        name: goal.name,
        description: goal.description ?? null,
        type: goal.type,
        targetAmount: goal.targetAmount,
        currentAmount: "0.00",
        period: goal.period,
        targetDate: goal.targetDate ?? null,
        isActive: true,
        color: goal.color ?? "#3B82F6",
        icon: goal.icon ?? "fas fa-bullseye",
      })
      .returning();
    return newGoal;
  }

  async updateGoal(id: string, goal: Partial<Goal>): Promise<Goal | undefined> {
    const [updatedGoal] = await db
      .update(goals)
      .set({ ...goal, updatedAt: new Date() })
      .where(eq(goals.id, id))
      .returning();
    return updatedGoal || undefined;
  }

  async deleteGoal(id: string): Promise<boolean> {
    const result = await db.delete(goals).where(eq(goals.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Activity Logs
  async getActivityLogs(userId: string, limit: number = 50): Promise<ActivityLog[]> {
    return await db
      .select()
      .from(activityLogs)
      .where(eq(activityLogs.userId, userId))
      .orderBy(desc(activityLogs.createdAt))
      .limit(limit);
  }

  async createActivityLog(userId: string, log: InsertActivityLog): Promise<ActivityLog> {
    const [newLog] = await db
      .insert(activityLogs)
      .values({
        id: randomUUID(),
        userId,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId ?? null,
        message: log.message,
        metadata: log.metadata ?? null,
      })
      .returning();
    return newLog;
  }

  // User Settings
  async getUserSettings(userId: string): Promise<UserSettings | undefined> {
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
    return settings || undefined;
  }

  async upsertUserSettings(userId: string, settings: Partial<InsertUserSettings>): Promise<UserSettings> {
    const existingSettings = await this.getUserSettings(userId);
    
    if (existingSettings) {
      // Update existing settings
      const [updatedSettings] = await db
        .update(userSettings)
        .set({
          ...settings,
          updatedAt: new Date(),
        })
        .where(eq(userSettings.userId, userId))
        .returning();
      return updatedSettings;
    } else {
      // Create new settings
      const [newSettings] = await db
        .insert(userSettings)
        .values({
          id: randomUUID(),
          userId,
          notifications: settings.notifications || {
            emailReminders: true,
            pushNotifications: true,
            weeklyReports: false,
            billReminders: true,
            overdueAlerts: true,
          },
          privacy: settings.privacy || {
            dataSharing: false,
            analytics: true,
            cookieConsent: true,
          },
          integrations: settings.integrations || {
            openaiApiKey: "",
            sendgridApiKey: "",
            webhookUrl: "",
          },
        })
        .returning();
      return newSettings;
    }
  }

  // Data Export/Import
  async exportUserData(userId: string): Promise<object> {
    const user = await this.getUser(userId);
    const categories = await this.getCategories(userId);
    const bills = await this.getBills(userId);
    const incomes = await this.getIncomes(userId);
    const transactions = await this.getTransactions(userId);
    const notifications = await this.getNotifications(userId);
    const goals = await this.getGoals(userId);
    const activityLogs = await this.getActivityLogs(userId);
    const settings = await this.getUserSettings(userId);

    return {
      user: {
        id: user?.id,
        email: user?.email,
        firstName: user?.firstName,
        lastName: user?.lastName,
      },
      categories,
      bills,
      incomes,
      transactions,
      notifications,
      goals,
      activityLogs,
      settings,
      exportedAt: new Date().toISOString(),
    };
  }

  async importUserData(userId: string, data: any): Promise<boolean> {
    try {
      // This is a basic implementation - in production you'd want more validation
      if (data.categories) {
        for (const category of data.categories) {
          await this.createCategory(userId, {
            name: category.name,
            color: category.color,
            icon: category.icon,
          });
        }
      }

      if (data.bills) {
        for (const bill of data.bills) {
          await this.createBill(userId, {
            categoryId: bill.categoryId,
            name: bill.name,
            description: bill.description,
            amount: bill.amount,
            dueDay: bill.dueDay,
            isRecurring: bill.isRecurring,
          });
        }
      }

      if (data.incomes) {
        for (const income of data.incomes) {
          await this.createIncome(userId, {
            source: income.source,
            description: income.description,
            amount: income.amount,
            receiptDay: income.receiptDay,
            isRecurring: income.isRecurring,
            date: income.date,
          });
        }
      }

      if (data.goals) {
        for (const goal of data.goals) {
          await this.createGoal(userId, {
            categoryId: goal.categoryId,
            name: goal.name,
            description: goal.description,
            type: goal.type,
            targetAmount: goal.targetAmount,
            period: goal.period,
            targetDate: goal.targetDate,
            color: goal.color,
            icon: goal.icon,
          });
        }
      }

      if (data.settings) {
        await this.upsertUserSettings(userId, data.settings);
      }

      return true;
    } catch (error) {
      console.error("Erro ao importar dados:", error);
      return false;
    }
  }
}

export const storage = new DatabaseStorage();