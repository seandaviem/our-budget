import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "./schema";

/**
 * The driver-agnostic database type. The app runs on Neon or node-postgres and
 * tests run on PGlite; all three share this shape, so data-access code takes a
 * `Db` and never imports a specific driver.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
