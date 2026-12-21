// api/_config.js
// Server-side config. Per project request: keys kept in JS (no .env file).
// Replace placeholder values before deployment. NEVER import this file from frontend code.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RUNTIME_PATH = path.join(__dirname, 'runtime-config.json');
const RUNTIME_KEYS = ['GROQ_API_KEY', 'GROQ_MODEL', 'GROQ_ENDPOINT', 'USDA_API_KEY'];

function readRuntimeConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(RUNTIME_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const runtime = readRuntimeConfig();

export const CONFIG = {
  GROQ_API_KEY: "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",
  GROQ_MODEL: "qwen/qwen3.8-27b",
  GROQ_ENDPOINT: "https://api.groq.com/openai/v1/chat/completions",

  USDA_API_KEY: "6pNfGKD6Mg7pWjLBJF8LcnCgBqfzcWg7gtpCqKph",
  USDA_SEARCH_ENDPOINT: "https://api.nal.usda.gov/fdc/v1/foods/search",
  USDA_FOOD_ENDPOINT: "https://api.nal.usda.gov/fdc/v1/food",

  // Supabase (server-side; service role optional, used only for privileged server tasks if needed)
  SUPABASE_URL: "https://icpbrbfgckefteerrewj.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImljcGJyYmZnY2tlZnRlZXJyZXdqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNjk5MTEsImV4cCI6MjExMjY0NTkxMX0.Hhvf7CkXbxXNT-vHYbUaOWwDHzLFrJL1Z61ykcaNWyg",
  SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImljcGJyYmZnY2tlZnRlZXJyZXdqIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5NzA2OTkxMSwiZXhwIjoyMTEyNjQ1OTExfQ.jyBUT57I9lgUkCKbAVk2a2MAy9OWyUg4XlqpMAwztn4",

  // Open Food Facts (optional packaged-food fallback)
  OFF_SEARCH_ENDPOINT: "https://world.openfoodfacts.org/cgi/search.pl",
  OFF_PRODUCT_ENDPOINT: "https://world.openfoodfacts.org/api/v2/product",
  OFF_USER_AGENT: "AI-Food-Scanner/1.0 (contact: you@example.com)",

  VAPID_PUBLIC_KEY: "BBpbfiej7HMF6CwrcleT4mH41GUZSvAzNqf0DamYNfVWIWGVU3wVnrvPFYwsnb3NdBEmKQHVHsSK61t413vGfkY",
  VAPID_PRIVATE_KEY: "rz2kge4ihR9oD_FHKHK5jqAiFm4PKkB8IQLZe99PNeY",
  VAPID_SUBJECT: "mailto:admin@merakhana.site",
  CRON_SECRET: "DPBVT4N18NRJaa0fF1B1QzoL",

  APP_URL: "https://merakhana.site",
  MAX_IMAGE_BYTES: 5 * 1024 * 1024, // 5MB
  ALLOWED_IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp", "image/jpg"],
  ADMIN_PASSWORD: "787878",
  ADMIN_SESSION_SECRET: "merakhana-admin-local-session-2026"
};

for (const key of RUNTIME_KEYS) {
  if (typeof runtime[key] === 'string' && runtime[key].trim()) CONFIG[key] = runtime[key].trim();
}

export function updateRuntimeConfig(patch = {}) {
  const next = { ...runtime };
  for (const key of RUNTIME_KEYS) {
    const value = patch[key];
    if (typeof value !== 'string' || !value.trim()) continue;
    next[key] = value.trim();
    CONFIG[key] = value.trim();
  }
  try { fs.writeFileSync(RUNTIME_PATH, JSON.stringify(next, null, 2)); } catch { /* read-only FS on Vercel; in-memory update still applies */ }
  return CONFIG;
}
