import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";
import type { Frequency } from "./period";

export type Role = "admin" | "child";
export type CompletionStatus = "pending" | "approved" | "rejected" | "cancelled";

export type FamilyRow = {
  id: string;
  name: string;
  timezone: string;
  currency: string;
  created_at: string;
};

export type MemberRow = {
  id: string;
  family_id: string;
  tg_user_id: number;
  role: Role;
  display_name: string;
  created_at: string;
};

export type ChoreRow = {
  id: string;
  family_id: string;
  title: string;
  emoji: string;
  reward: number;
  frequency: Frequency;
  requires_approval: boolean;
  archived: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type AdminMessage = { chat_id: number; message_id: number };

export type CompletionRow = {
  id: string;
  family_id: string;
  chore_id: string;
  child_id: string;
  amount: number;
  status: CompletionStatus;
  period_key: string | null;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  admin_messages: AdminMessage[];
};

export type MoneyRow = {
  id: string;
  family_id: string;
  child_id: string;
  amount: number;
  comment: string | null;
  created_by: string | null;
  created_at: string;
};

let client: SupabaseClient | undefined;

/** Клиент с ключом service_role. Использовать только на сервере. */
export function db(): SupabaseClient {
  client ??= createClient(env.supabaseUrl, env.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

/** Supabase возвращает numeric как число, но страхуемся от строк. */
export const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0));
