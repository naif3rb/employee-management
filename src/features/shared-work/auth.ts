import "server-only";
import { cookies } from "next/headers";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { getDb, type Member } from "./db";

const COOKIE = "maydan-session";
const DAY = 24 * 60 * 60 * 1000;

export function hashPassword(password: string) {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function verifyPassword(password: string, encoded: string | null) {
  if (!encoded) return false;
  const [scheme, saltHex, hashHex] = encoded.split(":");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const makeSecret = () => randomBytes(32).toString("base64url");

export async function currentMember(): Promise<Member | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  return (getDb().prepare(`SELECT m.id,m.name,m.username,m.email,m.role,m.status,m.decided_at,m.last_login
    FROM sessions s JOIN members m ON m.id=s.member_id
    WHERE s.token_hash=? AND s.expires_at > ?`).get(digest(token), new Date().toISOString()) as Member | undefined) ?? null;
}

export async function createSession(memberId: string, remember: boolean) {
  const token = makeSecret();
  const expiresAt = new Date(Date.now() + (remember ? 30 * DAY : DAY)).toISOString();
  getDb().prepare("INSERT INTO sessions(id,member_id,token_hash,expires_at) VALUES(?,?,?,?)")
    .run(crypto.randomUUID(), memberId, digest(token), expiresAt);
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
    ...(remember ? { maxAge: 30 * 24 * 60 * 60 } : {}),
  });
}

export async function destroyCurrentSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) getDb().prepare("DELETE FROM sessions WHERE token_hash=?").run(digest(token));
  jar.delete(COOKIE);
}

export async function requireOwner() {
  const member = await currentMember();
  if (!member || member.role !== "owner" || member.status !== "approved") return null;
  return member;
}

export async function requireEmployee() {
  const member = await currentMember();
  if (!member || member.role !== "employee" || member.status !== "approved") return null;
  return member;
}

export function ownerBootstrap(password: string) {
  const member = getDb().prepare("SELECT id,password_hash,role FROM members WHERE role='owner' LIMIT 1").get() as {id:string;password_hash:string|null;role:string}|undefined;
  if (!member) return false;
  if (member.password_hash) return verifyPassword(password, member.password_hash);
  const configured = process.env.MAYDAN_OWNER_INITIAL_PASSWORD;
  if (!configured || password !== configured) return false;
  getDb().prepare("UPDATE members SET password_hash=? WHERE id=? AND password_hash IS NULL").run(hashPassword(password), member.id);
  return true;
}

export function audit(actorId: string | null, eventType: string, entityType: string, entityId: string | null, details: Record<string, unknown> = {}) {
  getDb().prepare("INSERT INTO audit_events(actor_id,event_type,entity_type,entity_id,details) VALUES(?,?,?,?,?)")
    .run(actorId, eventType, entityType, entityId, JSON.stringify(details));
}

export const hashOpaqueToken = digest;
