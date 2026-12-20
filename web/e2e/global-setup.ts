import { loadEnvConfig } from "@next/env";

/** Loads .env.local the same way Next does, so tests and the server share settings. */
export default function globalSetup() {
  loadEnvConfig(process.cwd());
  for (const key of ["DATABASE_URL", "BETTER_AUTH_SECRET"]) {
    if (!process.env[key]) throw new Error(`${key} must be set for end-to-end tests`);
  }
}
