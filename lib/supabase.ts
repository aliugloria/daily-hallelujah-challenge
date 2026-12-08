"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
let client: SupabaseClient | undefined;

export const isSupabaseConfigured = Boolean(url && publishableKey);

export function getSupabaseClient() {
  if (typeof window === "undefined" || !url || !publishableKey) return null;
  return client ??= createClient(url, publishableKey);
}
