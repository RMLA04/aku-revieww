import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

declare global {
  // eslint-disable-next-line no-var
  var __akuDbClient: ReturnType<typeof postgres> | undefined;
}

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env.local and fill in your Neon connection string."
  );
}

// Reuse the connection across hot-reloads in dev.
const client =
  global.__akuDbClient ?? postgres(connectionString, { prepare: false });

if (process.env.NODE_ENV !== "production") {
  global.__akuDbClient = client;
}

export const db = drizzle(client, { schema });
