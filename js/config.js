// js/config.js
// Frontend public config. ONLY public values belong here.
// Supabase anon key is designed to be public (RLS enforces data access).
// Do NOT put GROQ_API_KEY or USDA_API_KEY here.
export const PUBLIC_CONFIG = {
  SUPABASE_URL: "https://icpbrbfgckefteerrewj.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImljcGJyYmZnY2tlZnRlZXJyZXdqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNjk5MTEsImV4cCI6MjExMjY0NTkxMX0.Hhvf7CkXbxXNT-vHYbUaOWwDHzLFrJL1Z61ykcaNWyg",
  // Use same-origin /api on Vercel. For local static testing, point to deployed API or vercel dev.
  API_BASE: "", 
  APP_NAME: "MeraKhana AI",
  APP_URL: "https://merakhana.site",
  MAX_IMAGE_BYTES: 5 * 1024 * 1024,
  ALLOWED_IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp", "image/jpg"],
  DEMO_MODE: false, // set true to use local demo data when APIs/keys are not configured
  ADMIN_EMAILS: ["subhandaraz90@gmail.com"]
};


