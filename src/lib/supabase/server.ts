import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

type Environment = Record<string, string | undefined>;

export function readSupabaseConfig(env: Environment) {
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key || key.startsWith("sb_publishable_")) return null;
  try {
    const parsed = new URL(url);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    if ((parsed.protocol !== "https:" && !(local && parsed.protocol === "http:")) ||
      parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/") return null;
    return { url: parsed.origin, key };
  } catch {
    return null;
  }
}

export function createServerSupabaseClient(env: Environment = process.env) {
  const config = readSupabaseConfig(env);
  if (!config) return null;
  try {
    return createClient<Database>(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  } catch {
    return null;
  }
}

let client: SupabaseClient<Database> | null = null;

export function getSupabaseAdmin() {
  // Lazy initialization keeps builds and the manual calculator usable without configuration.
  return client ??= createServerSupabaseClient();
}
