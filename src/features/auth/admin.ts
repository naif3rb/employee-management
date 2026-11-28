import "server-only";
import { createClient } from "@supabase/supabase-js";

export function accountAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return key && url ? createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) : null;
}
