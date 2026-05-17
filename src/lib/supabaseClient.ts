import { createClient } from '@supabase/supabase-js';

const getEnv = (name: string) => {
  if (typeof window !== "undefined" && (window as any).ENV?.[name]) {
    return (window as any).ENV[name];
  }
  return import.meta.env[name] || process.env[name];
};

const SUPABASE_URL = getEnv("VITE_SUPABASE_URL") || "https://placeholder-url.supabase.co";
const SUPABASE_ANON_KEY = getEnv("VITE_SUPABASE_ANON_KEY") || "placeholder-key";

if (!SUPABASE_URL || SUPABASE_URL.includes("placeholder-url")) {
  console.warn("Supabase credentials missing or using placeholders.");
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
    storageKey: 'safebite-auth-token',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
