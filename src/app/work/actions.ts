"use server";

import { accountAdmin } from "@/features/auth/admin";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { googleMapsLink } from "@/features/operations/model";
import { workClient } from "@/features/shared-work/supabase";

function field(form: FormData, name: string) {
  return String(form.get(name) ?? "").trim();
}

export async function signIn(form: FormData) {
  const client = await workClient(form.has("remember"));
  if (!client) redirect("/work?notice=setup");
  const login = field(form, "email").toLowerCase();
  const email = login.includes("@") ? login : (await accountAdmin()?.rpc("account_email", { login_name: login }))?.data;
  if (!email) redirect("/work?notice=login");
  const { error } = await client.auth.signInWithPassword({
    email,
    password: String(form.get("password") ?? ""),
  });
  redirect(error ? "/work?notice=login" : "/work");
}

export async function signOut() {
  const client = await workClient();
  await client?.auth.signOut({ scope: "local" });
  redirect("/work");
}

export async function assignTask(form: FormData) {
  const client = await workClient();
  if (!client) redirect("/work?notice=setup");
  const title = field(form, "title");
  const map = field(form, "map");
  const mapUrl = googleMapsLink(map);
  if (!title || (map && !mapUrl)) redirect("/work?notice=invalid");

  const { error } = await client.from("shared_tasks").insert({
    title,
    worker_id: field(form, "worker"),
    deadline: field(form, "deadline") || null,
    map_url: mapUrl ?? null,
  });
  revalidatePath("/work");
  redirect(error ? "/work?notice=save" : "/work?notice=assigned");
}

export async function advanceTask(form: FormData) {
  const client = await workClient();
  if (!client) redirect("/work?notice=setup");
  const { error } = await client.rpc("advance_shared_task", {
    task_id: field(form, "task"),
    expected: field(form, "status"),
  });
  revalidatePath("/work");
  redirect(error ? "/work?notice=save" : "/work");
}


export async function register(form: FormData) {
  const username = field(form, "username").toLowerCase();
  const full_name = field(form, "name");
  const password = String(form.get("password") ?? "");
  const email = field(form, "email").toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(username) || !/^[A-Za-z]+([ .'-]+[A-Za-z]+)+$/.test(full_name) ||
      full_name.length > 100 || password.length < 10 || password !== form.get("confirm") ||
      email.endsWith("@accounts.invalid")) redirect("/register?error=invalid");
  const admin = accountAdmin();
  const client = await workClient();
  if (!admin || !client) redirect("/register?error=setup");
  const data = { username, full_name };
  const result = email
    ? await client.auth.signUp({ email, password, options: { data } })
    : await admin.auth.admin.createUser({
        email: crypto.randomUUID() + "@accounts.invalid", password, email_confirm: true, user_metadata: data,
      });
  if (result.error) redirect("/register?error=failed");
  redirect("/work?notice=" + (email ? "verify" : "registered"));
}

export async function reviewEmployee(form: FormData) {
  const client = await workClient();
  const result = await client?.rpc("review_employee", {
    target: field(form,"id"), expected: field(form,"status"), decision: field(form,"decision"),
    display_name: field(form,"name") || null,
  });
  redirect(result && !result.error ? "/work?section=members" : "/work?section=members&notice=save");
}

export async function endSessions(form: FormData) {
  const client = await workClient();
  const result = await client?.rpc("end_employee_sessions",{target:field(form,"id")});
  redirect(result && !result.error ? "/work?section=members" : "/work?section=members&notice=save");
}

export async function recoveryLink(_previous: string, form: FormData) {
  const client = await workClient();
  const {data} = await client?.auth.getUser() ?? {};
  const admin = accountAdmin();
  if (!data?.user || !admin || !client) return "تعذّر إصدار الرابط";
  const {data:owner} = await client.from("members").select("role").eq("id",data.user.id).single();
  if (owner?.role !== "owner") return "تعذّر إصدار الرابط";
  const id = field(form,"id");
  const {data:employee} = await client.from("members").select("role").eq("id",id).single();
  if(employee?.role !== "employee") return "تعذّر إصدار الرابط";
  const {data:account} = await admin.auth.admin.getUserById(id);
  if(!account.user?.email) return "تعذّر إصدار الرابط";
  const ended = await client.rpc("end_employee_sessions",{target:id});
  if(ended.error) return "تعذّر إنهاء الجلسات";
  const result = await admin.auth.admin.generateLink({type:"recovery",email:account.user.email});
  if(result.error) return "تعذّر إصدار الرابط";
  return "/reset-password#token=" + encodeURIComponent(result.data.properties.hashed_token);
}

export async function forgot(form: FormData) {
  const client = await workClient();
  const email = field(form,"email");
  if (!email.endsWith("@accounts.invalid")) await client?.auth.resetPasswordForEmail(email, {
    redirectTo: new URL("/reset-password",process.env.SITE_URL || "https://employee-management-0ou4.onrender.com").href,
  });
  redirect("/forgot-password?sent=1");
}

export async function resetPassword(form: FormData) {
  const client = await workClient();
  const password = String(form.get("password") ?? "");
  if (!client || password.length < 10 || password !== form.get("confirm")) return "تحقق من تطابق كلمتي المرور وطولهما";
  const token = field(form,"token");
  const code = field(form,"code");
  const verified = token ? await client.auth.verifyOtp({type:"recovery",token_hash:token})
    : code ? await client.auth.exchangeCodeForSession(code) : null;
  if(!verified || verified.error) return "الرابط غير صالح أو انتهت صلاحيته";
  const changed = await client.auth.updateUser({password});
  if(changed.error) return "تعذر تغيير كلمة المرور. اطلب رابطًا جديدًا";
  await client.auth.signOut({scope:"global"});
  redirect("/work");
}

