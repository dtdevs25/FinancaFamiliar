import { db } from "../db";
import { bills, incomes, googleCalendarTokens } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { googleCalendarService } from "./googleCalendar";
import { storage } from "../storage";
import { addMonths, subMonths, startOfMonth, endOfMonth, addDays } from "date-fns";
import * as fs from 'fs';
import * as path from 'path';

const LOG_FILE = path.join(process.cwd(), 'server', 'sync_debug.log');

function logToFile(message: string, ...args: any[]) {
    const timestamp = new Date().toISOString();
    let formattedMessage = message;
    if (args.length > 0) {
        try {
            formattedMessage += ' ' + args.map(a =>
                a instanceof Error ? a.stack || a.message :
                    typeof a === 'object' ? JSON.stringify(a) : String(a)
            ).join(' ');
        } catch (e) {
            formattedMessage += ' [Error serializing args]';
        }
    }
    const logLine = `[${timestamp}] ${formattedMessage}\n`;
    console.log(message, ...args);
    try {
        fs.appendFileSync(LOG_FILE, logLine);
    } catch (e) {
        console.error("Failed to write to log file", e);
    }
}

// Helper to ensure dates are treated as UTC Noon to clearly fall within the intended day regardless of small offsets
const COLORS = {
    PAID: '10', // Green
    OVERDUE: '11', // Red
    DUE_SOON: '6', // Orange
    INCOME: '9'  // Blueberry (Blue)
};

const getSafeDate = (input: Date | string | null | undefined): Date => {
    if (!input) return new Date(); // Fallback to now

    let dateStr = '';

    if (typeof input === 'string') {
        // If it's a full ISO string, take the date part
        dateStr = input.split('T')[0];
    } else if (input instanceof Date) {
        // If it's a Date object, convert to YYYY-MM-DD
        // Use getFullYear() (Local) or getUTCFullYear()? 
        // If we assume the DB stores "Local Midnight represented as UTC Date" or "UTC Midnight", 
        // getting the ISO string date part is usually safest if the server is UTC.
        dateStr = input.toISOString().split('T')[0];
    }

    // Parse YYYY-MM-DD manually to create UTC Noon
    if (dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
        const [y, m, d] = dateStr.split('-').map(Number);
        return new Date(Date.UTC(y, m - 1, d, 12, 0, 0, 0));
    }

    // Fallback
    const d = new Date(input);
    d.setHours(12, 0, 0, 0);
    return d;
};

export const calendarSyncService = {
    async syncAllUsers() {
        console.log("Starting full calendar sync...");
        // 1. Get all users with google tokens
        const allTokens = await db.select().from(googleCalendarTokens);

        for (const token of allTokens) {
            if (!token.accessToken) continue;
            try {
                await this.syncUser(token.userId, token);
            } catch (e) {
                console.error(`Failed to sync user ${token.userId}:`, e);
            }
        }
        console.log("Full calendar sync completed.");
    },

    async syncUser(userId: number, tokenData?: any) {
        if (!tokenData) {
            tokenData = await storage.getGoogleToken(String(userId));
        }
        if (!tokenData) return;

        const { accessToken, refreshToken } = tokenData;

        try {
            // 1. Sync Bills
            await this.syncBills(userId, accessToken, refreshToken);

            // 2. Sync Incomes
            await this.syncIncomes(userId, accessToken, refreshToken);

            // Log success to DB
            await storage.createActivityLog(String(userId), {
                action: 'update',
                entityType: 'calendar',
                entityId: null,
                message: 'Sincronização com Google Calendar realizada com sucesso',
                metadata: JSON.stringify({ source: 'cron_job', status: 'success' })
            });

        } catch (error) {
            logToFile(`Error syncing user ${userId}:`, error);

            // Log error to DB
            await storage.createActivityLog(String(userId), {
                action: 'update',
                entityType: 'calendar',
                entityId: null,
                message: 'Falha na sincronização com Google Calendar',
                metadata: JSON.stringify({ source: 'cron_job', status: 'error', error: String(error) })
            });
        }
    },

    async syncBills(userId: number, accessToken: string, refreshToken: string) {
        logToFile(`[CalendarSync] Starting bills sync for user ${userId}`);
        const userBills = await storage.getBills(String(userId));
        const transactions = await storage.getTransactions(String(userId));
        logToFile(`[CalendarSync] Found ${userBills.length} bills and ${transactions.length} transactions to sync.`);

        // Get existing events to prevent duplicates/link orphans
        const now = new Date();
        const startRange = subMonths(now, 3);
        const endRange = addMonths(now, 12);

        let calendarEvents: any[] = [];
        try {
            calendarEvents = await googleCalendarService.listEvents(accessToken, refreshToken, startRange, endRange);
        } catch (e) {
            logToFile("Failed to list existing bill events", e);
            // Continue tentatively? Or return? 
            // Better to continue and fail on creation if duplication, but listing is better.
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayStr = today.toISOString().split('T')[0];

        let successCount = 0;
        let failCount = 0;

        for (const bill of userBills) {
            try {
                // Determine status for color and reminders
                let colorId = COLORS.DUE_SOON; // Default
                let reminders: { useDefault: boolean, overrides: { method: string, minutes: number }[] } = { useDefault: false, overrides: [] };

                let dueDate: Date;

                if (bill.isRecurring && bill.dueDay) {
                    const d = new Date();
                    dueDate = new Date(Date.UTC(d.getFullYear(), d.getMonth(), bill.dueDay, 12, 0, 0, 0));
                } else {
                    dueDate = getSafeDate(bill.dueDate);
                }

                // Check Overdue Status
                let isPaid = bill.isPaid;
                if (bill.isRecurring) {
                    const month = dueDate.getMonth() + 1;
                    const year = dueDate.getFullYear();
                    const paymentTx = transactions.find(t =>
                        t.billId === bill.id &&
                        t.month === month &&
                        t.year === year &&
                        t.isPaid
                    );
                    isPaid = !!paymentTx;
                }

                const dueStr = dueDate.toISOString().split('T')[0];
                const isOverdue = !isPaid && dueStr < todayStr;

                if (isPaid) {
                    colorId = COLORS.PAID;
                    reminders = { useDefault: false, overrides: [] };
                } else if (isOverdue) {
                    colorId = COLORS.OVERDUE;
                    reminders = {
                        useDefault: false,
                        overrides: [
                            { method: 'popup', minutes: 10 },
                            { method: 'popup', minutes: 60 * 12 }
                        ]
                    };
                } else {
                    colorId = COLORS.DUE_SOON;
                    reminders = {
                        useDefault: false,
                        overrides: [
                            { method: 'popup', minutes: 14 * 60 }
                        ]
                    };
                }

                const recurrence = bill.isRecurring ? ['RRULE:FREQ=MONTHLY'] : undefined;

                const eventData = {
                    summary: `Pagar: ${bill.name} - R$ ${Number(bill.amount).toFixed(2)}`,
                    description: bill.description || "Finança Familiar",
                    start: dueDate,
                    allDay: true,
                    colorId,
                    reminders,
                    recurrence,
                    extendedProperties: {
                        private: {
                            appBillId: String(bill.id),
                            type: 'bill'
                        }
                    }
                };

                // Get My Event ID from Sync Metadata (or legacy fallback)
                let myEventId: string | undefined = (bill.syncMetadata as Record<string, string>)?.[String(userId)];

                // Legacy Migration Fallback: If no syncMetadata but we have googleEventId, AND this is the creator (userId matches), assume it's theirs.
                // However, with family mode, we safer just check if googleEventId exists and treat it as a candidate if we found no specific meta.
                // BUT, if we have multiple users, we don't want to steal the ID if it's not on the calendar.
                // We rely on "existingEvent" lookup below to confirm validity.

                // Check for existing event on THIS calendar matching our App ID
                const existingEvent = calendarEvents.find((ev: any) =>
                    ev.extendedProperties?.private?.appBillId === String(bill.id) &&
                    ev.extendedProperties?.private?.type === 'bill'
                );

                const performCreate = async () => {
                    logToFile(`[CalendarSync] Creating event for bill ${bill.id} on User ${userId} calendar...`);
                    const newEvent = await googleCalendarService.createEvent(accessToken, refreshToken, eventData);
                    if (newEvent.id) {
                        const currentMeta = (bill.syncMetadata as Record<string, string>) || {};
                        await db.update(bills)
                            .set({
                                syncMetadata: { ...currentMeta, [String(userId)]: newEvent.id }
                            })
                            .where(eq(bills.id, bill.id));
                        logToFile(`[CalendarSync] Created event for bill ${bill.id}: ${newEvent.id}`);
                    } else {
                        logToFile(`[CalendarSync] Failed to create event for bill ${bill.id}, no ID returned.`);
                    }
                };

                // Logic:
                // 1. If we have a stored ID for THIS user, try to update.
                // 2. If update fails (404), recreate.
                // 3. If no stored ID, but found event on calendar (orphan), link and update.
                // 4. Else create.

                if (myEventId || existingEvent) {
                    const targetEventId = myEventId || existingEvent.id;

                    try {
                        await googleCalendarService.updateEvent(accessToken, refreshToken, targetEventId, eventData);

                        // If we recovered an orphan or migrated legacy, save to syncMetadata
                        if (!myEventId) {
                            const currentMeta = (bill.syncMetadata as Record<string, string>) || {};
                            await db.update(bills)
                                .set({
                                    syncMetadata: { ...currentMeta, [String(userId)]: targetEventId }
                                })
                                .where(eq(bills.id, bill.id));
                            logToFile(`[CalendarSync] Linked orphan/legacy event ${targetEventId} to bill ${bill.id} for user ${userId}`);
                        }

                    } catch (e: any) {
                        const errString = String(e);
                        if (!errString.includes('quota') && !errString.includes('Rate Limit')) {
                            logToFile(`[CalendarSync] Update failed for bill ${bill.id} (Event: ${targetEventId}) for user ${userId}. Assuming deleted. Recreating...`);

                            // Clear bad ID from metadata
                            const currentMeta = (bill.syncMetadata as Record<string, string>) || {};
                            const { [String(userId)]: removed, ...rest } = currentMeta;
                            await db.update(bills)
                                .set({ syncMetadata: rest })
                                .where(eq(bills.id, bill.id));

                            await performCreate();
                        } else {
                            logToFile(`[CalendarSync] Quota limit reached syncing bill ${bill.id}`, e);
                        }
                    }
                } else {
                    await performCreate();
                }
                successCount++;

            } catch (err) {
                logToFile(`[CalendarSync] Error processing bill ${bill.id}:`, err);
                failCount++;
            }
        }
        // Cleanup: Remove events from Google Calendar that are no longer in our DB
        const processedBillIds = new Set(userBills.map(b => String(b.id)));
        for (const ev of calendarEvents) {
            const remoteBillId = ev.extendedProperties?.private?.appBillId;
            const remoteType = ev.extendedProperties?.private?.type;

            if (remoteType === 'bill' && remoteBillId && !processedBillIds.has(remoteBillId)) {
                logToFile(`[CalendarSync] Deleting orphan bill event ${ev.id} (Bill ID: ${remoteBillId})`);
                try {
                    const calendar = await googleCalendarService.getCalendarClient(accessToken, refreshToken);
                    await calendar.events.delete({
                        calendarId: 'primary',
                        eventId: ev.id
                    });
                } catch (e) {
                    logToFile(`[CalendarSync] Failed to delete orphan event ${ev.id}`, e);
                }
            }
        }

        logToFile(`[CalendarSync] Bills sync finished. Success: ${successCount}, Failed: ${failCount}`);
    },

    async syncIncomes(userId: number, accessToken: string, refreshToken: string) {
        logToFile(`[CalendarSync] Starting incomes sync for user ${userId}`);
        const userIncomes = await storage.getIncomes(String(userId));
        logToFile(`[CalendarSync] Found ${userIncomes.length} incomes to sync`);

        // Get existing events to prevent duplicates
        const now = new Date();
        const startRange = subMonths(now, 3);
        const endRange = addMonths(now, 12);

        let calendarEvents: any[] = [];
        try {
            calendarEvents = await googleCalendarService.listEvents(accessToken, refreshToken, startRange, endRange);
        } catch (e) {
            logToFile("Failed to list existing income events", e);
            return;
        }

        for (const income of userIncomes) {
            if (!income.date && !income.isRecurring) continue;

            let incomeDates: Date[] = [];

            if (income.isRecurring && income.receiptDay) {
                // Force Day
                const d = new Date();
                // UTC Construction
                const utcDate = new Date(Date.UTC(d.getFullYear(), d.getMonth(), income.receiptDay, 12, 0, 0, 0));
                incomeDates.push(utcDate);

            } else if (income.date) {
                incomeDates.push(getSafeDate(income.date)); // Fallback to safe parser
            }

            const eventData = {
                summary: `Receita: ${income.description} - R$ ${Number(income.amount).toFixed(2)}`,
                description: "Finança Familiar - Receita",
                start: incomeDates[0],
                allDay: true,
                colorId: COLORS.INCOME,
                reminders: { useDefault: false, overrides: [] },
                recurrence: income.isRecurring ? ['RRULE:FREQ=MONTHLY'] : undefined,
                extendedProperties: {
                    private: {
                        appIncomeId: String(income.id),
                        type: 'income'
                    }
                }
            };

            // Sync Metadata Logic for Incomes
            let myEventId: string | undefined = (income.syncMetadata as Record<string, string>)?.[String(userId)];

            // Check for existing event on THIS calendar matching our App ID
            let existingEvent: any;
            try {
                existingEvent = calendarEvents.find((ev: any) =>
                    ev.extendedProperties?.private?.appIncomeId === String(income.id) &&
                    ev.extendedProperties?.private?.type === 'income'
                );
            } catch (e) { existingEvent = null; }

            const performCreate = async () => {
                try {
                    const newEvent = await googleCalendarService.createEvent(accessToken, refreshToken, eventData);
                    if (newEvent.id) {
                        const currentMeta = (income.syncMetadata as Record<string, string>) || {};
                        await db.update(incomes)
                            .set({
                                syncMetadata: { ...currentMeta, [String(userId)]: newEvent.id }
                            })
                            .where(eq(incomes.id, income.id));
                    }
                } catch (e) {
                    logToFile(`Error creating income event ${income.id}`, e);
                }
            };

            try {
                if (myEventId || existingEvent) {
                    const targetEventId = myEventId || existingEvent.id;
                    await googleCalendarService.updateEvent(accessToken, refreshToken, targetEventId, eventData);

                    if (!myEventId) {
                        const currentMeta = (income.syncMetadata as Record<string, string>) || {};
                        await db.update(incomes)
                            .set({
                                syncMetadata: { ...currentMeta, [String(userId)]: targetEventId }
                            })
                            .where(eq(incomes.id, income.id));
                    }
                } else {
                    // Create
                    await performCreate();
                }
            } catch (e: any) {
                const errString = String(e);
                if (!errString.includes('quota') && !errString.includes('Rate Limit')) {
                    // Assume deleted, recreate
                    const currentMeta = (income.syncMetadata as Record<string, string>) || {};
                    const { [String(userId)]: removed, ...rest } = currentMeta;
                    await db.update(incomes)
                        .set({ syncMetadata: rest })
                        .where(eq(incomes.id, income.id));
                    await performCreate();
                } else {
                    logToFile(`Error syncing income ${income.id}`, e);
                }
            }
        }

        // Cleanup: Remove income events from Google Calendar that are no longer in our DB
        const processedIncomeIds = new Set(userIncomes.map(i => String(i.id)));
        for (const ev of calendarEvents) {
            const remoteIncomeId = ev.extendedProperties?.private?.appIncomeId;
            const remoteType = ev.extendedProperties?.private?.type;

            if (remoteType === 'income' && remoteIncomeId && !processedIncomeIds.has(remoteIncomeId)) {
                logToFile(`[CalendarSync] Deleting orphan income event ${ev.id} (Income ID: ${remoteIncomeId})`);
                try {
                    const calendar = await googleCalendarService.getCalendarClient(accessToken, refreshToken);
                    await calendar.events.delete({
                        calendarId: 'primary',
                        eventId: ev.id
                    });
                } catch (e) {
                    logToFile(`[CalendarSync] Failed to delete orphan income event ${ev.id}`, e);
                }
            }
        }
    }
};
