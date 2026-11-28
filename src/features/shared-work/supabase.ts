import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function workClient(remember?: boolean) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;

  const jar = await cookies();
  if (remember !== undefined) jar.set("maydan-remember", remember ? "1" : "0", {
    httpOnly:true, secure:process.env.NODE_ENV==="production", sameSite:"lax", path:"/",
    ...(remember ? {maxAge:31536000} : {}),
  });
  const persistent = remember ?? (jar.get("maydan-remember")?.value !== "0");
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          for (const { name, value, options } of values) jar.set(name, value, persistent || !value ? options : {...options, maxAge:undefined, expires:undefined});
        } catch {
          // Server Components cannot write cookies. The proxy refreshes sessions.
        }
      },
    },
  });
}

