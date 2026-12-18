import { migrate } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { Pool } from "@neondatabase/serverless";
import * as schema from "./schema";

// Both drivers expose the same query builder; callers use this type only.
export type Db = ReturnType<typeof drizzleNeon<typeof schema>>;

let cached: Db | undefined;

export function getDb(): Db {
  if (cached) return cached;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  cached = drizzleNeon({ client: new Pool({ connectionString: url }), schema });
  return cached;
}

/** In-memory Postgres with the generated migrations applied. Tests only; needs no network. */
export async function createTestDb(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm"); // migration 0012's trigram index needs it
  const { vector } = await import("@electric-sql/pglite-pgvector"); // migration 0013's halfvec column and HNSW index need it
  const db = drizzlePglite({ client: new PGlite({ extensions: { pg_trgm, vector } }), schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  // In tests `$client` is a PGlite, not a Neon Pool, and raw `db.execute()` results differ
  // (rowCount vs affectedRows). App code must use the query builder, never $client or raw result fields.
  return db as unknown as Db;
}
