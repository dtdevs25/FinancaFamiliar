import {
  type User, type InsertUser, type UpsertUser,
  type Category, type InsertCategory,
  type Bill, type InsertBill,
  type Income, type InsertIncome,
  type IncomeSource, type InsertIncomeSource,
  type Transaction, type InsertTransaction,
  type Notification, type InsertNotification,
  type Goal, type InsertGoal,
  type ActivityLog, type InsertActivityLog,
  type UserSettings, type InsertUserSettings,
  type RegisterData,
  users, categories, bills, incomes, incomeSources, transactions, notifications, goals, activityLogs, userSettings, googleCalendarTokens
} from "@shared/schema";
import { randomUUID, createHash } from "crypto";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { eq, desc, and, ne, gt, gte, lte, sql, inArray } from "drizzle-orm";
import { db, pool } from "./db";
import bcrypt from "bcrypt";

const FAMILY_IDS = [1, 2];

export function getContextUserIds(currentUserId: string | number): number[] {
  const id = typeof currentUserId === 'string' ? parseInt(currentUserId) : currentUserId;
  if (FAMILY_IDS.includes(id)) {
    return FAMILY_IDS;
  }
  return [id];
}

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
  setPasswordResetToken(email: string, token: string | null, expires: Date | null): Promise<boolean>;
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

  // Income Sources
  getIncomeSources(userId: string): Promise<IncomeSource[]>;
  getIncomeSource(id: string): Promise<IncomeSource | undefined>;
  createIncomeSource(userId: string, source: InsertIncomeSource): Promise<IncomeSource>;
  updateIncomeSource(id: string, source: Partial<InsertIncomeSource>): Promise<IncomeSource | undefined>;
  deleteIncomeSource(id: string): Promise<boolean>;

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
  checkBillNotifications(userId: string): Promise<void>;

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

  // Google Calendar
  saveGoogleToken(tokenData: { userId: number, accessToken: string, refreshToken: string, expiryDate: number, email?: string }): Promise<void>;
  getGoogleToken(userId: string): Promise<any>;
}

export class DatabaseStorage implements IStorage {
  // Session store for authentication - based on blueprint:javascript_auth_all_persistance
  sessionStore: session.Store;

  constructor() {
    const PgStore = connectPgSimple(session);
    this.sessionStore = new PgStore({
      pool,
      tableName: "sessions",
      createTableIfMissing: true,
      pruneSessionInterval: 60 * 15, // Limpar sessões expiradas a cada 15 min
    });
  }

  async seedDefaultUser() {
    // DESABILITADO TEMPORARIAMENTE - A aplicação funcionará sem usuário padrão
    console.log("⚠️ Criação de usuário padrão desabilitada temporariamente");
    console.log("📝 Registre um novo usuário através da interface");
    return;
  }

  async saveGoogleToken(tokenData: { userId: number, accessToken: string, refreshToken: string, expiryDate: number, email?: string }): Promise<void> {
    const existing = await this.getGoogleToken(String(tokenData.userId));
    if (existing) {
      await db
        .update(googleCalendarTokens)
        .set({
          accessToken: tokenData.accessToken,
          refreshToken: tokenData.refreshToken,
          expiryDate: tokenData.expiryDate,
          email: tokenData.email,
          updatedAt: new Date()
        })
        .where(eq(googleCalendarTokens.userId, tokenData.userId));
    } else {
      await db.insert(googleCalendarTokens).values({
        userId: tokenData.userId,
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken,
        expiryDate: tokenData.expiryDate,
        email: tokenData.email
      });
    }
  }

  async getGoogleToken(userId: string): Promise<any> {
    const [token] = await db
      .select()
      .from(googleCalendarTokens)
      .where(eq(googleCalendarTokens.userId, parseInt(userId)));
    return token;
  }

  // User operations
  // (IMPORTANT) these user operations are mandatory for Replit Auth.
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, parseInt(id)));
    return user || undefined;
  }

  async upsertUser(userData: UpsertUser & { id?: number }): Promise<User> {
    const existingUser = userData.id ? await this.getUser(String(userData.id)) : undefined;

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

      const [newUser] = await db
        .insert(users)
        .values({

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

    const [newUser] = await db
      .insert(users)
      .values({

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
      .where(eq(users.id, parseInt(userId)))
      .returning();
    return updatedUser || undefined;
  }

  async updateUserPassword(userId: string, hashedPassword: string): Promise<boolean> {
    const result = await db
      .update(users)
      .set({ password: hashedPassword, updatedAt: new Date() })
      .where(eq(users.id, parseInt(userId)));
    return (result.rowCount ?? 0) > 0;
  }

  async deleteUserData(userId: string): Promise<boolean> {
    const id = parseInt(userId);
    // Delete all user data
    await db.delete(activityLogs).where(eq(activityLogs.userId, id));
    await db.delete(notifications).where(eq(notifications.userId, id));
    await db.delete(transactions).where(eq(transactions.userId, id));
    await db.delete(goals).where(eq(goals.userId, id));
    await db.delete(incomes).where(eq(incomes.userId, id));
    await db.delete(bills).where(eq(bills.userId, id));
    await db.delete(categories).where(eq(categories.userId, id));
    const result = await db.delete(users).where(eq(users.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  private hashResetToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  async setPasswordResetToken(email: string, token: string | null, expires: Date | null): Promise<boolean> {
    const hashedToken = token ? this.hashResetToken(token) : null;
    const result = await db
      .update(users)
      .set({
        passwordResetToken: hashedToken,
        passwordResetExpires: expires,
        updatedAt: new Date(),
      })
      .where(eq(users.email, email));
    return (result.rowCount ?? 0) > 0;
  }

  async getUserByResetToken(token: string): Promise<User | undefined> {
    if (!token) return undefined;
    const hashedToken = this.hashResetToken(token);
    const [user] = await db
      .select()
      .from(users)
      .where(and(
        eq(users.passwordResetToken, hashedToken),
        gt(users.passwordResetExpires, new Date())
      ));
    return user || undefined;
  }

  // Maintenance
  // Maintenance
  async syncSequences(): Promise<void> {
    try {
      // Ensure google_calendar_tokens table exists (Manual Migration for Production)
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS google_calendar_tokens (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id),
          access_token TEXT NOT NULL,
          refresh_token TEXT NOT NULL,
          expiry_date BIGINT NOT NULL,
          email VARCHAR,
          created_at TIMESTAMP DEFAULT NOW(),
          updated_at TIMESTAMP DEFAULT NOW()
        );
      `);

      // Ensure google_event_id column exists in bills (Manual Migration)
      await db.execute(sql`
        ALTER TABLE bills 
        ADD COLUMN IF NOT EXISTS google_event_id TEXT;
      `);

      // Ensure sync_metadata column exists in bills (Manual Migration for Multi-user Sync)
      await db.execute(sql`
        ALTER TABLE bills 
        ADD COLUMN IF NOT EXISTS sync_metadata JSONB DEFAULT '{}';
      `);

      // Ensure credit card columns exist in bills (Manual Migration for Credit Card Statements)
      await db.execute(sql`
        ALTER TABLE bills
        ADD COLUMN IF NOT EXISTS is_credit_card BOOLEAN DEFAULT false;
      `);
      await db.execute(sql`
        ALTER TABLE bills
        ADD COLUMN IF NOT EXISTS card_type TEXT;
      `);
      await db.execute(sql`
        ALTER TABLE bills
        ADD COLUMN IF NOT EXISTS parent_bill_id INTEGER REFERENCES bills(id) ON DELETE CASCADE;
      `);
      await db.execute(sql`
        ALTER TABLE bills
        ADD COLUMN IF NOT EXISTS monthly_overrides JSONB DEFAULT '{}';
      `);

      // Ensure sync_metadata column exists in incomes (Manual Migration for Multi-user Sync)
      await db.execute(sql`
        ALTER TABLE incomes 
        ADD COLUMN IF NOT EXISTS sync_metadata JSONB DEFAULT '{}';
      `);

      const tables = ["users", "categories", "bills", "income_sources", "incomes"];
      for (const table of tables) {
        // Log current max id
        const result = await db.execute(sql`SELECT MAX(id) as max_id FROM ${sql.identifier(table)}`);
        const maxId = result.rows[0]?.max_id || 0;
        console.log(`[Database] Syncing sequence for ${table}. Max ID found: ${maxId}`);

        // Set sequence to Max ID + 10 to safely skip any potential conflict
        await db.execute(sql`
          SELECT setval(
            pg_get_serial_sequence('${sql.raw(table)}', 'id'), 
            COALESCE((SELECT MAX(id) FROM ${sql.identifier(table)}), 0) + 10, 
            false
          )
        `);
      }
      console.log("[Database] Sequences synchronized successfully");
    } catch (error) {
      console.error("[Database] Error synchronizing sequences:", error);
    }
  }

  // Categories
  async getCategories(userId: string): Promise<Category[]> {
    const userIds = getContextUserIds(userId);
    return await db.select().from(categories).where(inArray(categories.userId, userIds));
  }

  async createCategory(userId: string, category: InsertCategory): Promise<Category> {
    const [newCategory] = await db
      .insert(categories)
      .values({
        userId: parseInt(userId),
        name: category.name,
        type: category.type,
        color: category.color ?? "#3B82F6",
        icon: category.icon ?? "fas fa-tag",
      })
      .returning();
    return newCategory;
  }

  async getCategory(id: string): Promise<Category | undefined> {
    const [category] = await db.select().from(categories).where(eq(categories.id, parseInt(id)));
    return category || undefined;
  }

  async updateCategory(id: string, category: Partial<Category>): Promise<Category | undefined> {
    const [updatedCategory] = await db
      .update(categories)
      .set(category)
      .where(eq(categories.id, parseInt(id)))
      .returning();
    return updatedCategory || undefined;
  }

  async deleteCategory(id: string): Promise<boolean> {
    const parsedId = parseInt(id);
    // Check if any bills use this category
    const billsUsingCategory = await db.select().from(bills).where(eq(bills.categoryId, parsedId));
    if (billsUsingCategory.length > 0) {
      return false; // Cannot delete category that is being used
    }

    const result = await db.delete(categories).where(eq(categories.id, parsedId));
    return (result.rowCount ?? 0) > 0;
  }

  // Bills
  async getBills(userId: string): Promise<Bill[]> {
    const userIds = getContextUserIds(userId);
    return await db.select().from(bills).where(inArray(bills.userId, userIds));
  }

  async getBill(id: string): Promise<Bill | undefined> {
    const [bill] = await db.select().from(bills).where(eq(bills.id, parseInt(id)));
    return bill || undefined;
  }

  async createBill(userId: string, bill: InsertBill): Promise<Bill> {
    const [newBill] = await db
      .insert(bills)
      .values({
        userId: parseInt(userId),
        categoryId: bill.categoryId ?? null,
        name: bill.name,
        description: bill.description ?? null,
        amount: bill.amount,
        dueDay: bill.dueDay ?? null,
        dueDate: bill.dueDate ?? null,
        isRecurring: bill.isRecurring ?? true,
        isPaid: false,
        isInstallment: bill.isInstallment ?? null,
        totalInstallments: bill.totalInstallments ?? null,
        currentInstallment: bill.currentInstallment ?? null,
        originalAmount: bill.originalAmount ?? null,
        recurringStartDate: bill.recurringStartDate ?? null,
        recurringEndDate: bill.recurringEndDate ?? null,
        isCreditCard: bill.isCreditCard ?? false,
        cardType: bill.cardType ?? (bill.isCreditCard ? "credit" : null),
        parentBillId: bill.parentBillId ?? null,
      })
      .returning();
    return newBill;
  }

  async updateBill(id: string, bill: Partial<Bill>): Promise<Bill | undefined> {
    const updateData = { ...bill, updatedAt: new Date() };

    // When a bill is updated by the user, we clear the sync metadata
    // to force the calendar sync service to re-evaluate and update the event on Google.
    // We only skip this if syncMetadata is explicitly being set (which happens in the sync service).
    if (bill.syncMetadata === undefined) {
      (updateData as any).syncMetadata = {};
      (updateData as any).googleEventId = null;
    }

    const [updatedBill] = await db
      .update(bills)
      .set(updateData)
      .where(eq(bills.id, parseInt(id)))
      .returning();
    return updatedBill || undefined;
  }

  async deleteBill(id: string): Promise<boolean> {
    const result = await db.delete(bills).where(eq(bills.id, parseInt(id)));
    return (result.rowCount ?? 0) > 0;
  }

  // Incomes
  async getIncomes(userId: string): Promise<Income[]> {
    const userIds = getContextUserIds(userId);
    return await db.select().from(incomes).where(inArray(incomes.userId, userIds));
  }

  async getIncome(id: string): Promise<Income | undefined> {
    const [income] = await db.select().from(incomes).where(eq(incomes.id, parseInt(id)));
    return income || undefined;
  }

  async createIncome(userId: string, income: InsertIncome): Promise<Income> {
    const [newIncome] = await db
      .insert(incomes)
      .values({
        userId: parseInt(userId),
        source: income.source,
        incomeSourceId: income.incomeSourceId ?? null,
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
    const updateData = { ...income };

    // Reset sync metadata on update to force re-sync
    if (income.syncMetadata === undefined) {
      (updateData as any).syncMetadata = {};
    }

    const [updatedIncome] = await db
      .update(incomes)
      .set(updateData)
      .where(eq(incomes.id, parseInt(id)))
      .returning();
    return updatedIncome || undefined;
  }

  async deleteIncome(id: string): Promise<boolean> {
    const result = await db.delete(incomes).where(eq(incomes.id, parseInt(id)));
    return (result.rowCount ?? 0) > 0;
  }

  // Income Sources Implementations
  async getIncomeSources(userId: string): Promise<IncomeSource[]> {
    const userIds = getContextUserIds(userId);
    return await db.select().from(incomeSources).where(inArray(incomeSources.userId, userIds));
  }

  async getIncomeSource(id: string): Promise<IncomeSource | undefined> {
    const [source] = await db.select().from(incomeSources).where(eq(incomeSources.id, parseInt(id)));
    return source;
  }

  async createIncomeSource(userId: string, source: InsertIncomeSource): Promise<IncomeSource> {
    const [newSource] = await db
      .insert(incomeSources)
      .values({
        userId: parseInt(userId),
        name: source.name,
        color: source.color ?? "#10B981",
        isActive: source.isActive ?? true
      })
      .returning();
    return newSource;
  }

  async updateIncomeSource(id: string, source: Partial<InsertIncomeSource>): Promise<IncomeSource | undefined> {
    const [updated] = await db
      .update(incomeSources)
      .set(source)
      .where(eq(incomeSources.id, parseInt(id)))
      .returning();
    return updated || undefined;
  }

  async deleteIncomeSource(id: string): Promise<boolean> {
    const parsedId = parseInt(id);
    // Verifica se existem receitas usando esta fonte
    const usedInIncomes = await db.select().from(incomes).where(eq(incomes.incomeSourceId, parsedId));

    if (usedInIncomes.length > 0) {
      // Se estiver em uso, apenas desativa em vez de deletar
      await db.update(incomeSources).set({ isActive: false }).where(eq(incomeSources.id, parsedId));
      return true;
    }

    const result = await db.delete(incomeSources).where(eq(incomeSources.id, parsedId));
    return (result.rowCount ?? 0) > 0;
  }

  // Transactions
  async getTransactions(userId: string, month?: number, year?: number): Promise<Transaction[]> {
    const userIds = getContextUserIds(userId);
    const conditions = [inArray(transactions.userId, userIds)];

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
        userId: parseInt(userId),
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
      .where(eq(transactions.id, parseInt(id)))
      .returning();
    return updatedTransaction || undefined;
  }

  // Notifications
  async getNotifications(userId: string, isRead?: boolean): Promise<Notification[]> {
    const userIds = getContextUserIds(userId);
    const conditions = [inArray(notifications.userId, userIds)];

    if (isRead !== undefined) {
      conditions.push(eq(notifications.isRead, isRead));
    }

    return await db.select().from(notifications).where(and(...conditions)).orderBy(desc(notifications.createdAt));
  }

  async getNotification(id: string): Promise<Notification | undefined> {
    const [notification] = await db.select().from(notifications).where(eq(notifications.id, parseInt(id)));
    return notification || undefined;
  }

  async createNotification(userId: string, notification: InsertNotification): Promise<Notification> {
    const [newNotification] = await db
      .insert(notifications)
      .values({
        userId: parseInt(userId),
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
      .where(eq(notifications.id, parseInt(id)));
    return (result.rowCount ?? 0) > 0;
  }

  async markAllNotificationsAsRead(userId: string): Promise<boolean> {
    const userIds = getContextUserIds(userId);
    const result = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(
        inArray(notifications.userId, userIds),
        eq(notifications.isRead, false)
      ));
    return (result.rowCount ?? 0) > 0;
  }

  // Goals
  async getGoals(userId: string): Promise<Goal[]> {
    const userIds = getContextUserIds(userId);
    return await db.select().from(goals).where(inArray(goals.userId, userIds));
  }

  async getGoal(id: string): Promise<Goal | undefined> {
    const [goal] = await db.select().from(goals).where(eq(goals.id, parseInt(id)));
    return goal || undefined;
  }

  async createGoal(userId: string, goal: InsertGoal): Promise<Goal> {
    const [newGoal] = await db
      .insert(goals)
      .values({
        userId: parseInt(userId),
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
      .where(eq(goals.id, parseInt(id)))
      .returning();
    return updatedGoal || undefined;
  }

  async deleteGoal(id: string): Promise<boolean> {
    const result = await db.delete(goals).where(eq(goals.id, parseInt(id)));
    return (result.rowCount ?? 0) > 0;
  }

  // Activity Logs
  async getActivityLogs(userId: string, limit: number = 50): Promise<ActivityLog[]> {
    return await db
      .select()
      .from(activityLogs)
      .where(inArray(activityLogs.userId, getContextUserIds(userId)))
      .orderBy(desc(activityLogs.createdAt))
      .limit(limit);
  }

  async createActivityLog(userId: string, log: InsertActivityLog): Promise<ActivityLog> {
    const [newLog] = await db
      .insert(activityLogs)
      .values({
        userId: parseInt(userId),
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
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, parseInt(userId)));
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
        .where(eq(userSettings.userId, parseInt(userId)))
        .returning();
      return updatedSettings;
    } else {
      // Create new settings
      const [newSettings] = await db
        .insert(userSettings)
        .values({
          userId: parseInt(userId),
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
            type: category.type,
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

  // Memory cache to prevent duplicate notifications during concurrent requests
  private notificationCheckCache = new Set<string>();

  async checkBillNotifications(userId: string): Promise<void> {
    try {
      const bills = await this.getBills(userId);
      const today = new Date();
      const currentDay = today.getDate();

      // Only check active bills
      const activeBills = bills.filter(b => !b.isPaid);

      for (const bill of activeBills) {
        if (bill.dueDay === null) continue; // Skip if no due day defined (handle one-time bills separately if needed)
        const daysUntilDue = bill.dueDay - currentDay;
        // Check only relevant window: -5 to +3 days
        if (daysUntilDue > 3 || daysUntilDue < -5) continue;

        let title = "";
        let message = "";
        let type: "info" | "warning" | "error" = "info";

        if (daysUntilDue === 0) {
          title = "Conta vence hoje!";
          message = `A conta "${bill.name}" vence hoje.`;
          type = "warning";
        } else if (daysUntilDue > 0) {
          title = "Conta próxima do vencimento";
          message = `A conta "${bill.name}" vence em ${daysUntilDue} dia(s).`;
          type = "info";
        } else {
          title = "Conta em atraso";
          message = `A conta "${bill.name}" está atrasada há ${Math.abs(daysUntilDue)} dia(s).`;
          type = "error";
        }

        // Check if we already notified about this specific state (checking title match + unread)
        // ideally we would store "last_notified_at" on bill, but checking notification table is easier for now
        
        const cacheKey = `${userId}-${bill.id}-${title}-${message}`;
        if (this.notificationCheckCache.has(cacheKey)) continue;
        this.notificationCheckCache.add(cacheKey);
        
        // Remove from cache after 1 minute to prevent it from growing indefinitely
        setTimeout(() => this.notificationCheckCache.delete(cacheKey), 60000);

        const existing = await db
          .select()
          .from(notifications)
          .where(and(
            eq(notifications.userId, parseInt(userId)),
            eq(notifications.relatedId, bill.id),
            eq(notifications.title, title),
            eq(notifications.message, message)
          ))
          .limit(1);

        if (existing.length === 0) {
          await this.createNotification(userId, {
            title,
            message,
            type: type as any,
            relatedId: bill.id
          });
        }
      }
    } catch (error) {
      console.error("Error checking bill notifications:", error);
    }
  }
}

export const storage = new DatabaseStorage();
