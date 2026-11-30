import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { localClient } from "./local-client";

/**
 * O painel fala com o banco do servidor.
 * Sem DATABASE_URL o dev usa SQLite. No Render, DATABASE_URL aponta para o Postgres.
 * Na Vercel o navegador chama https://futraiz.onrender.com.
 */
export const isLocalDb = true;

export const db = localClient as unknown as SupabaseClient<Database>;
