import { config } from "dotenv";

// Load .env.local first (what our setup instructions tell people to
// create), then .env as a fallback for anyone who named it that instead.
// This file must be imported FIRST, before any module that reads
// process.env (like lib/db/index.ts), because import side-effects run in
// source order among sibling imports.
config({ path: ".env.local" });
config({ path: ".env" });
