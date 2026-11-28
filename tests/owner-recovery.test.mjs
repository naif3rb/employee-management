import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { migrateDatabase } from "../src/features/shared-work/db-migrations.ts";
import { consumeRecovery } from "../src/features/shared-work/recovery.ts";

test("operator-issued owner recovery expires, rotates, revokes sessions and cannot be replayed", t => {
  const dir = mkdtempSync(join(tmpdir(), "maydan-owner-"));
  const path = join(dir, "test.sqlite");
  const db = new Database(path);
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  migrateDatabase(db);
  const email = "owner@example.test";
  db.prepare("INSERT INTO members(id,name,username,email,role,status) VALUES('1','Test Owner','owner',?,'owner','approved')").run(email);
  db.exec("INSERT INTO sessions VALUES('session','1','hash','2099','2026')");
  function issue() {
    const link = execFileSync(process.execPath, ["scripts/owner-recovery.mjs", email], {
      env: { ...process.env, SQLITE_PATH: path }, encoding: "utf8"
    }).trim();
    assert.match(link, /^\/reset-password#token=[\w-]{43}$/);
    return createHash("sha256").update(link.split("=")[1]).digest("hex");
  }
  const first = issue();
  const second = issue();
  assert.equal(consumeRecovery(db, first, "unused"), false);
  db.exec("UPDATE password_resets SET expires_at='2000'");
  assert.equal(consumeRecovery(db, second, "unused"), false);
  const fresh = issue();
  assert.equal(consumeRecovery(db, fresh, "new-hash"), true);
  assert.equal(consumeRecovery(db, fresh, "other-hash"), false);
  assert.equal(db.prepare("SELECT password_hash FROM members").pluck().get(), "new-hash");
  assert.equal(db.prepare("SELECT count(*) FROM sessions").pluck().get(), 0);
});
