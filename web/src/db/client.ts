import "server-only";
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool as PgPool } from "pg";
import ws from "ws";
import { serverEnv } from "@/lib/env";
import * as schema from "./schema";
import type { Db } from "./types";

/**
 * One database client per server instance.
 *
 * Neon hosts use Neon's serverless driver over WebSockets (it supports
 * transactions, which Better Auth needs). Anything else, such as a local
 * Postgres or the CI service container, uses node-postgres.
 */
function createDb(): Db {
  const url = serverEnv().DATABASE_URL;
  if (new URL(url).hostname.endsWith(".neon.tech")) {
    neonConfig.webSocketConstructor = ws;
    return drizzleNeon({ client: new NeonPool({ connectionString: url }), schema }) as unknown as Db;
  }
  return drizzlePg({ client: new PgPool({ connectionString: url, max: 5 }), schema }) as unknown as Db;
}

const globalForDb = globalThis as unknown as { __db?: Db };

export const db: Db = globalForDb.__db ?? createDb();

if (process.env.NODE_ENV !== "production") globalForDb.__db = db;
