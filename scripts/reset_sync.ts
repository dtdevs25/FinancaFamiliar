
import { db } from "../server/db";
import { bills } from "../shared/schema";
import { sql } from "drizzle-orm";

import { calendarSyncService } from "../server/services/calendarSync";

async function resetSync() {
    console.log("Resetting Google Calendar Sync State...");
    try {
        await db.update(bills).set({ googleEventId: null });
        console.log("Successfully cleared google_event_id from all bills.");

        console.log("Triggering Sync for all users...");
        await calendarSyncService.syncAllUsers();
        console.log("Sync Completed.");

    } catch (error) {
        console.error("Error resetting sync state:", error);
    }
    process.exit(0);
}

resetSync();
