// Robust environment loader. The shared .env lives at the repo root.
// Works whether the server is launched from the repo root (Bun auto-loads .env)
// or from backend/ (we manually parse ../../.env relative to this file).
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

function parseEnvFile(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  const text = readFileSync(path, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // Strip surrounding quotes if present (do NOT shell-evaluate — URLs contain & and ?).
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function loadRootEnv(): void {
  if (process.env.DATABASE_URL) return; // already loaded by Bun / shell
  const here = dirname(fileURLToPath(import.meta.url)); // backend/src
  const candidates = [
    resolve(here, "../../.env"), // repo root
    resolve(here, "../.env"), // backend/.env (fallback)
    resolve(process.cwd(), ".env"),
  ];
  for (const path of candidates) {
    if (existsSync(path)) {
      const parsed = parseEnvFile(path);
      for (const [k, v] of Object.entries(parsed)) {
        if (process.env[k] === undefined) process.env[k] = v;
      }
      if (process.env.DATABASE_URL) return;
    }
  }
}

loadRootEnv();

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name}. Ensure the repo-root .env is present.`,
    );
  }
  return value;
}

export const env = {
  DATABASE_URL: required("DATABASE_URL"),
  DIRECT_URL: process.env.DIRECT_URL || process.env.DATABASE_URL!,
  SMTP_HOST: process.env.SMTP_HOST || "",
  SMTP_PORT: parseInt(process.env.SMTP_PORT || "587", 10),
  SMTP_USER: process.env.SMTP_USER || "",
  SMTP_PASS: process.env.SMTP_PASS || "",
  EMAIL_FROM: process.env.EMAIL_FROM || "no-reply@example.com",
  APP_URL: (process.env.APP_URL || "http://localhost:5173").replace(/\/$/, ""),
  PORT: parseInt(process.env.BACKEND_PORT || "4000", 10),
  JWT_SECRET:
    process.env.JWT_SECRET ||
    // Stable per-install fallback derived from the DB URL so sessions survive restarts
    "notion-clone-dev-secret-" + (process.env.DATABASE_URL || "").slice(-16),
};
