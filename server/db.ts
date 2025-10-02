import pkg from 'pg';
const { Pool } = pkg;
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from "@shared/schema";

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// Log database connection info for debugging
console.log('🔍 Database URL:', process.env.DATABASE_URL.replace(/:[^:@]+@/, ':***@'));

export const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL,
  ssl: false // CapRover PostgreSQL doesn't support SSL
});
export const db = drizzle(pool, { schema });
