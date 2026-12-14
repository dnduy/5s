import { migrate as migrateNeon } from "drizzle-orm/neon-serverless/migrator";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import pg from "pg";
import ws from "ws";
import path from "node:path";
import { isNeonUrl } from "./url";

/** Áp toàn bộ migration trong thư mục drizzle/ lên url. */
export async function runMigrations(url: string): Promise<void> {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  if (isNeonUrl(url)) {
    neonConfig.webSocketConstructor = ws;
    const pool = new NeonPool({ connectionString: url });
    try {
      await migrateNeon(drizzleNeon({ client: pool }), { migrationsFolder });
    } finally {
      await pool.end();
    }
    return;
  }
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await migratePg(drizzlePg({ client: pool }), { migrationsFolder });
  } finally {
    await pool.end();
  }
}

/** Xóa sạch schema (chỉ gọi sau assertSafeToReset). */
export async function dropAll(url: string): Promise<void> {
  if (isNeonUrl(url)) {
    neonConfig.webSocketConstructor = ws;
    const pool = new NeonPool({ connectionString: url });
    try {
      await pool.query("drop schema if exists drizzle cascade; drop schema public cascade; create schema public;");
    } finally {
      await pool.end();
    }
    return;
  }
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await pool.query("drop schema if exists drizzle cascade; drop schema public cascade; create schema public;");
  } finally {
    await pool.end();
  }
}
