import { sql } from "drizzle-orm";
import { pgTable, text, varchar, decimal, integer, date, boolean, timestamp, jsonb, index, bigint } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Validadores de segurança customizados
const secureText = z.string()
  .min(1, "Campo obrigatório")
  .max(255, "Texto muito longo")
  .trim()
  .regex(/^[^<>]*$/, "Caracteres inválidos detectados");

const secureEmail = z.string()
  .email("Email inválido")
  .max(254, "Email muito longo")
  .toLowerCase()
  .trim();

const secureName = z.string()
  .min(1, "Nome obrigatório")
  .max(50, "Nome muito longo")
  .trim()
  .regex(/^[a-zA-ZÀ-ÿ\s'-]+$/, "Nome contém caracteres inválidos");

const secureAmount = z.string()
  .regex(/^\d+(\.\d{1,2})?$/, "Valor inválido")
  .refine((val) => {
    const num = parseFloat(val);
    return num >= 0 && num <= 999999.99;
  }, "Valor deve estar entre 0 e 999.999,99");

const strongPassword = z.string()
  .min(8, "Senha deve ter pelo menos 8 caracteres")
  .max(128, "Senha muito longa")
  .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/,
    "Senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 caractere especial");

// Session storage table.
// (IMPORTANT) This table is mandatory for Replit Auth, don't drop it.
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// User storage table.
// Updated to support both Replit Auth and traditional email/password authentication
export const users = pgTable("users", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  email: varchar("email").unique().notNull(),
  password: varchar("password"), // For traditional auth, null for Replit auth
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  isEmailVerified: boolean("is_email_verified").default(false),
  passwordResetToken: varchar("password_reset_token"),
  passwordResetExpires: timestamp("password_reset_expires"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const categories = pgTable("categories", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  color: text("color").notNull().default("#3B82F6"),
  icon: text("icon").notNull().default("fas fa-tag"),
  type: text("type").notNull(),
});

export const bills = pgTable("bills", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  categoryId: integer("category_id").references(() => categories.id),
  name: text("name").notNull(),
  description: text("description"),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  dueDay: integer("due_day"), // Day of month (1-31) for recurring
  dueDate: date("due_date"), // Specific date for one-time
  isPaid: boolean("is_paid").default(false),
  isRecurring: boolean("is_recurring").default(true),
  // Campos para sistema de parcelas
  isInstallment: boolean("is_installment").default(false),
  totalInstallments: integer("total_installments"),
  currentInstallment: integer("current_installment"),
  originalAmount: decimal("original_amount", { precision: 10, scale: 2 }), // Valor total original
  // Campos de pagamento
  paymentDate: date("payment_date"),
  paymentMethod: text("payment_method"), // "pix", "credit", "debit", "cash", etc.
  paymentSource: text("payment_source"), // "Cartão de Crédito Dani", "Conta Corrente João", etc.
  // Campos de controle de recorrência
  recurringStartDate: date("recurring_start_date"),
  recurringEndDate: date("recurring_end_date"),
  // Campos de Cartão de Crédito / Vale Benefício (fatura ou saldo pré-pago + lançamentos filhos)
  isCreditCard: boolean("is_credit_card").default(false),
  cardType: text("card_type"), // "credit" (fatura) | "benefit" (VR/VA pré-pago com saldo)
  parentBillId: integer("parent_bill_id"),
  monthlyOverrides: jsonb("monthly_overrides").$type<Record<string, number>>().default({}), // { "YYYY-MM": valorDeposito } para VR independente por mês
  googleEventId: text("google_event_id"), // Deprecated in favor of sync_metadata, kept for migration
  syncMetadata: jsonb("sync_metadata").$type<Record<string, string>>().default({}), // Stores { userId: googleEventId }
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const incomeSources = pgTable("income_sources", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  color: text("color").notNull().default("#10B981"), // Green default
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export const incomes = pgTable("incomes", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  source: text("source").notNull(), // Mantendo por compatibilidade, mas será preenchido com o nome da fonte
  incomeSourceId: integer("income_source_id").references(() => incomeSources.id),
  description: text("description").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  receiptDay: integer("receipt_day"), // Day of month for recurring income
  isRecurring: boolean("is_recurring").default(true),
  date: date("date"), // For one-time incomes
  syncMetadata: jsonb("sync_metadata").$type<Record<string, string>>().default({}), // Stores { userId: googleEventId }
  createdAt: timestamp("created_at").defaultNow(),
});

export const transactions = pgTable("transactions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  billId: integer("bill_id").references(() => bills.id),
  incomeId: integer("income_id").references(() => incomes.id),
  type: text("type").notNull(), // "expense" or "income"
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  date: date("date").notNull(),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  isPaid: boolean("is_paid").default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  message: text("message").notNull(),
  type: text("type").notNull(), // "warning", "info", "success", "error"
  isRead: boolean("is_read").default(false),
  relatedId: integer("related_id"), // Reference to bill/income/transaction
  createdAt: timestamp("created_at").defaultNow(),
});

export const goals = pgTable("goals", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  categoryId: integer("category_id").references(() => categories.id),
  name: text("name").notNull(),
  description: text("description"),
  type: text("type").notNull(), // "savings" (economia), "expense_limit" (limite de gasto), "income_target" (meta de receita)
  targetAmount: decimal("target_amount", { precision: 10, scale: 2 }).notNull(),
  currentAmount: decimal("current_amount", { precision: 10, scale: 2 }).default("0"),
  period: text("period").notNull(), // "monthly", "yearly", "custom"
  targetDate: date("target_date"), // Para metas com prazo específico
  isActive: boolean("is_active").default(true),
  color: text("color").default("#3B82F6"),
  icon: text("icon").default("fas fa-bullseye"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const activityLogs = pgTable("activity_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  action: text("action").notNull(), // "create", "update", "delete", "payment"
  entityType: text("entity_type").notNull(), // "bill", "income", "category", "goal"
  entityId: integer("entity_id"), // Reference to the affected entity
  message: text("message").notNull(), // Human-readable description
  metadata: text("metadata"), // JSON string for additional data
  createdAt: timestamp("created_at").defaultNow(),
});

export const userSettings = pgTable("user_settings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  notifications: jsonb("notifications").default({
    emailReminders: true,
    pushNotifications: true,
    weeklyReports: false,
    billReminders: true,
    overdueAlerts: true,
  }),
  privacy: jsonb("privacy").default({
    dataSharing: false,
    analytics: true,
    cookieConsent: true,
  }),
  integrations: jsonb("integrations").default({
    openaiApiKey: "",
    sendgridApiKey: "",
    webhookUrl: "",
  }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const googleCalendarTokens = pgTable("google_calendar_tokens", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").notNull().references(() => users.id),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  expiryDate: bigint("expiry_date", { mode: "number" }).notNull(),
  email: varchar("email"), // To show which account is connected
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Insert schemas for authentication
export const insertUserSchema = createInsertSchema(users).pick({
  email: true,
  firstName: true,
  lastName: true,
  profileImageUrl: true,
});

// Schemas for traditional email/password authentication
export const registerSchema = z.object({
  email: secureEmail,
  password: strongPassword,
  firstName: secureName,
  lastName: secureName,
});

export const loginSchema = z.object({
  email: secureEmail,
  password: z.string().min(1, "Senha é obrigatória").max(128, "Senha muito longa"),
});

export const forgotPasswordSchema = z.object({
  email: secureEmail,
});

export const resetPasswordSchema = z.object({
  token: z.string()
    .min(32, "Token inválido")
    .max(128, "Token inválido")
    .regex(/^[a-f0-9]+$/, "Token com formato inválido"),
  password: strongPassword,
});

export const insertCategorySchema = createInsertSchema(categories).pick({
  name: true,
  color: true,
  icon: true,
  type: true,
});

export const insertBillSchema = createInsertSchema(bills).pick({
  categoryId: true,
  name: true,
  description: true,
  amount: true,
  dueDay: true,
  dueDate: true, // Adicionado
  isRecurring: true,
  isInstallment: true,
  totalInstallments: true,
  currentInstallment: true,
  originalAmount: true,
  recurringStartDate: true,
  recurringEndDate: true,
  isCreditCard: true,
  cardType: true,
  parentBillId: true,
});

export const updateBillSchema = createInsertSchema(bills).pick({
  categoryId: true,
  name: true,
  description: true,
  amount: true,
  dueDay: true,
  isRecurring: true,
  isPaid: true,
  isInstallment: true,
  totalInstallments: true,
  currentInstallment: true,
  originalAmount: true,
  paymentDate: true,
  paymentMethod: true,
  paymentSource: true,
  recurringStartDate: true,
  recurringEndDate: true,
  isCreditCard: true,
  cardType: true,
  parentBillId: true,
  monthlyOverrides: true,
}).partial().extend({
  paymentDate: z.string().nullable().optional(),
  paymentMethod: z.string().nullable().optional(),
  paymentSource: z.string().nullable().optional(),
  recurringStartDate: z.string().nullable().optional(),
  recurringEndDate: z.string().nullable().optional(),
  monthlyOverrides: z.record(z.string(), z.number()).optional(),
});

export function getBenefitDepositForMonth(
  bill: { amount?: string | number | null; monthlyOverrides?: Record<string, number> | null },
  month: number,
  year: number
): number {
  const key = `${year}-${String(month + 1).padStart(2, "0")}`;
  const overrides = bill.monthlyOverrides;
  if (overrides && typeof overrides[key] === "number" && isFinite(overrides[key])) {
    return Math.max(0, overrides[key]);
  }
  return Math.max(0, Number(bill.amount || 0));
}

export const insertIncomeSourceSchema = createInsertSchema(incomeSources).pick({
  name: true,
  color: true,
  isActive: true,
});

export const insertIncomeSchema = createInsertSchema(incomes).pick({
  source: true,
  incomeSourceId: true,
  description: true,
  amount: true,
  receiptDay: true,
  isRecurring: true,
  date: true,
});

export const insertTransactionSchema = createInsertSchema(transactions).pick({
  billId: true,
  incomeId: true,
  type: true,
  amount: true,
  date: true,
  month: true,
  year: true,
  isPaid: true,
});

export const insertNotificationSchema = createInsertSchema(notifications).pick({
  title: true,
  message: true,
  type: true,
  relatedId: true,
});

export const insertGoalSchema = createInsertSchema(goals).pick({
  categoryId: true,
  name: true,
  description: true,
  type: true,
  targetAmount: true,
  period: true,
  targetDate: true,
  color: true,
  icon: true,
});

export const insertActivityLogSchema = createInsertSchema(activityLogs).pick({
  action: true,
  entityType: true,
  entityId: true,
  message: true,
  metadata: true,
});

export const insertUserSettingsSchema = createInsertSchema(userSettings).pick({
  notifications: true,
  privacy: true,
  integrations: true,
});

export const updateUserSettingsSchema = createInsertSchema(userSettings).pick({
  notifications: true,
  privacy: true,
  integrations: true,
}).partial();

export const updateGoalSchema = createInsertSchema(goals).pick({
  categoryId: true,
  name: true,
  description: true,
  type: true,
  targetAmount: true,
  currentAmount: true,
  period: true,
  targetDate: true,
  isActive: true,
  color: true,
  icon: true,
}).partial();

// Types
export type InsertUser = z.infer<typeof insertUserSchema>;
export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;

export type InsertCategory = z.infer<typeof insertCategorySchema>;
export type Category = typeof categories.$inferSelect;

export type InsertBill = z.infer<typeof insertBillSchema>;
export type Bill = typeof bills.$inferSelect;

export type InsertIncome = z.infer<typeof insertIncomeSchema>;
export type Income = typeof incomes.$inferSelect;

export type InsertIncomeSource = z.infer<typeof insertIncomeSourceSchema>;
export type IncomeSource = typeof incomeSources.$inferSelect;

export type InsertTransaction = z.infer<typeof insertTransactionSchema>;
export type Transaction = typeof transactions.$inferSelect;

export type InsertNotification = z.infer<typeof insertNotificationSchema>;
export type Notification = typeof notifications.$inferSelect;

export type InsertGoal = z.infer<typeof insertGoalSchema>;
export type Goal = typeof goals.$inferSelect;

export type InsertActivityLog = z.infer<typeof insertActivityLogSchema>;
export type ActivityLog = typeof activityLogs.$inferSelect;

export type InsertUserSettings = z.infer<typeof insertUserSettingsSchema>;
export type UserSettings = typeof userSettings.$inferSelect;

// Types for authentication
export type RegisterData = z.infer<typeof registerSchema>;
export type LoginData = z.infer<typeof loginSchema>;
export type ForgotPasswordData = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordData = z.infer<typeof resetPasswordSchema>;
