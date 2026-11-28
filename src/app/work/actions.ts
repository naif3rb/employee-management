"use server";

import { createSession, currentMember, destroyCurrentSession, hashOpaqueToken, hashPassword, makeSecret, ownerBootstrap, requireOwner, verifyPassword, audit } from "@/features/shared-work/auth";
import { getDb } from "@/features/shared-work/db";
import { consumeRecovery } from "@/features/shared-work/recovery";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { googleMapsLink } from "@/features/operations/model";

// One SQLite web instance serves the application. Bound both per-identity and total work.
const attempts = new Map<string, { count: number; until: number }>();
function allowed(action: string, identity: string, limit: number) {
  const now = Date.now();
  for (const key of [action, action + ":" + hashOpaqueToken(identity)]) {
    let slot = attempts.get(key);
    if (!slot || slot.until <= now) {
      if (attempts.size >= 2048) {
        for (const [old, record] of attempts) if (record.until <= now) attempts.delete(old);
        if (attempts.size >= 2048 && !slot) return false;
      }
      slot = { count: 0, until: now + 60_000 };
      attempts.set(key, slot);
    }
    if (++slot.count > (key === action ? limit * 20 : limit)) return false;
  }
  return true;
}

function field(form: FormData, name: string) { return String(form.get(name) ?? "").trim(); }
function memberRow(id: string) {
  return getDb().prepare("SELECT id,name,username,email,role,status,decided_at,last_login FROM members WHERE id=?").get(id) as {
    id:string;name:string;username:string;email:string|null;role:"owner"|"employee";status:string;decided_at:string|null;last_login:string|null
  }|undefined;
}

export async function signIn(form: FormData) {
  const login = field(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!allowed("login", login, 12)) redirect("/work?notice=limited");
  const member = getDb().prepare("SELECT id,password_hash,role,status FROM members WHERE username=? COLLATE NOCASE OR email=? COLLATE NOCASE")
    .get(login, login) as {id:string;password_hash:string|null;role:string;status:string}|undefined;
  const valid = member?.role === "owner" && !member.password_hash
    ? ownerBootstrap(password)
    : verifyPassword(password, member?.password_hash ?? null);
  if (!member || !valid) redirect("/work?notice=login");
  if (member.status === "disabled") redirect("/work?notice=account_status");
  getDb().prepare("UPDATE members SET last_login=CURRENT_TIMESTAMP WHERE id=?").run(member.id);
  await createSession(member.id, form.has("remember"));
  redirect("/work");
}

export async function signOut() {
  await destroyCurrentSession();
  redirect("/work");
}

export async function assignTask(form: FormData) {
  const owner = await requireOwner();
  if (!owner) redirect("/work");
  const title = field(form, "title");
  const map = field(form, "map");
  const mapUrl = googleMapsLink(map);
  const worker = getDb().prepare("SELECT id FROM members WHERE id=? AND role='employee' AND status='approved'").get(field(form, "worker"));
  if (!title || title.length > 150 || !worker || (map && !mapUrl)) redirect("/work?notice=invalid");
  const id = crypto.randomUUID();
  getDb().prepare("INSERT INTO shared_tasks(id,title,worker_id,deadline,map_url) VALUES(?,?,?,?,?)")
    .run(id, title, field(form, "worker"), field(form, "deadline") || null, mapUrl ?? null);
  audit(owner.id, "task_assigned", "shared_task", id, { worker_id: field(form, "worker") });
  revalidatePath("/work");
  redirect("/work?notice=assigned");
}

export async function advanceTask(form: FormData) {
  const employee = await currentMember();
  if (!employee || employee.role !== "employee" || employee.status !== "approved") redirect("/work");
  const taskId = field(form, "task"), expected = field(form, "status");
  const next: Record<string,string> = { assigned: "accepted", accepted: "in_progress", returned: "in_progress", in_progress: "pending_review" };
  const status = next[expected];
  if (!status) redirect("/work?notice=save");
  const updated = getDb().prepare("UPDATE shared_tasks SET status=?,started_at=CASE WHEN ?='in_progress' THEN COALESCE(started_at,CURRENT_TIMESTAMP) ELSE started_at END WHERE id=? AND worker_id=? AND status=?")
    .run(status, status, taskId, employee.id, expected);
  if (!updated.changes) redirect("/work?notice=save");
  audit(employee.id, "task_status_changed", "shared_task", taskId, { from: expected, to: status });
  revalidatePath("/work");
  redirect("/work");
}

export async function register(form: FormData) {
  const username = field(form, "username").toLowerCase();
  const name = field(form, "name");
  const password = String(form.get("password") ?? "");
  const email = field(form, "email").toLowerCase() || null;
  if (!allowed("register", username, 8)) redirect("/register?error=limited");
  if (!/^[a-z0-9_]{3,32}$/.test(username) || !/^[A-Za-z]+([ .'-]+[A-Za-z]+)+$/.test(name) ||
      name.length > 100 || password.length < 10 || password !== form.get("confirm") ||
      (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) redirect("/register?error=invalid");
  try {
    const id = crypto.randomUUID();
    getDb().prepare("INSERT INTO members(id,name,username,email,password_hash,role,status) VALUES(?,?,?,?,?,'employee','pending')")
      .run(id, name, username, email, hashPassword(password));
    audit(id, "registration_requested", "member", id, { username });
  } catch {
    redirect("/register?error=failed");
  }
  redirect("/work?notice=registered");
}

export async function reviewEmployee(form: FormData) {
  const owner = await requireOwner();
  if (!owner) redirect("/work");
  const id = field(form, "id"), expected = field(form, "status"), decision = field(form, "decision");
  const employee = memberRow(id);
  const name = field(form, "name");
  if (!employee || employee.role !== "employee" || employee.status !== expected || !name || name.length > 100) redirect("/work?section=members&notice=save");
  const valid = decision === expected || (expected === "pending" && ["approved","rejected"].includes(decision)) ||
    (expected === "approved" && ["suspended","disabled"].includes(decision)) ||
    (["rejected","suspended","disabled"].includes(expected) && decision === "approved");
  if (!valid) redirect("/work?section=members&notice=save");
  getDb().transaction(() => {
    getDb().prepare("UPDATE members SET name=?,status=?,decided_at=CASE WHEN status<>? THEN CURRENT_TIMESTAMP ELSE decided_at END,decided_by=CASE WHEN status<>? THEN ? ELSE decided_by END WHERE id=? AND status=?")
      .run(name, decision, decision, decision, owner.id, id, expected);
    if (decision !== expected && decision !== "approved") getDb().prepare("DELETE FROM sessions WHERE member_id=?").run(id);
    audit(owner.id, decision === expected ? "member_updated" : "account_review", "member", id, { from: expected, to: decision });
  })();
  revalidatePath("/work");
  redirect("/work?section=members&notice=saved");
}

export async function endSessions(form: FormData) {
  const owner = await requireOwner();
  if (!owner) redirect("/work");
  const id = field(form, "id");
  const person = memberRow(id);
  if (person?.role !== "employee") redirect("/work?section=members&notice=save");
  getDb().prepare("DELETE FROM sessions WHERE member_id=?").run(id);
  audit(owner.id, "sessions_ended", "member", id);
  redirect("/work?section=members&notice=saved");
}

export async function recoveryLink(_previous: string, form: FormData) {
  const owner = await requireOwner();
  if (!owner) return "تعذّر إصدار الرابط";
  const id = field(form, "id");
  const person = memberRow(id);
  if (person?.role !== "employee") return "تعذّر إصدار الرابط";
  const token = makeSecret();
  getDb().transaction(() => {
    getDb().prepare("DELETE FROM password_resets WHERE member_id=?").run(id);
    getDb().prepare("DELETE FROM sessions WHERE member_id=?").run(id);
    getDb().prepare("INSERT INTO password_resets(token_hash,member_id,expires_at) VALUES(?,?,?)")
      .run(hashOpaqueToken(token), id, new Date(Date.now() + 20 * 60_000).toISOString());
    audit(owner.id, "password_reset_issued", "member", id);
  })();
  return `/reset-password#token=${encodeURIComponent(token)}`;
}

export async function resetPassword(form: FormData) {
  const password = String(form.get("password") ?? "");
  const token = field(form,"token");
  if (!allowed("reset", token, 8)) return "محاولات كثيرة. حاول بعد دقيقة.";
  if (password.length < 10 || password !== form.get("confirm") || !token) return "تحقق من كلمة المرور والرابط";
  if (!consumeRecovery(getDb(), hashOpaqueToken(token), hashPassword(password))) return "الرابط غير صالح أو انتهت صلاحيته";
  revalidatePath("/work");
  redirect("/work?notice=reset");
}
