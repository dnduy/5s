import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import ws from "ws";
import * as schema from "./schema";
import { isNeonUrl } from "./url";

export { isNeonUrl };

export type Schema = typeof schema;
export type Db = NodePgDatabase<Schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

function createDb(): Db {
  const url = process.env.DATABASE_URL;
  if (isNeonUrl(url)) {
    // Neon: Pool qua WebSocket để có transaction tương tác (docs/02 mục 1).
    if (typeof WebSocket === "undefined") neonConfig.webSocketConstructor = ws;
    const pool = new NeonPool({ connectionString: url });
    return drizzleNeon({ client: pool, schema, casing: "snake_case" }) as unknown as Db;
  }
  // Postgres thường (Docker/local, CI): node-postgres, cùng API của Drizzle.
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  return drizzlePg({ client: pool, schema, casing: "snake_case" });
}

const globalForDb = globalThis as unknown as { __db?: Db };
export const db: Db = globalForDb.__db ?? createDb();
if (process.env.NODE_ENV !== "production") globalForDb.__db = db;

/** Chạy fn trong một transaction (mọi chuyển trạng thái + audit đi chung một transaction). */
export function withTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}

export { schema };
