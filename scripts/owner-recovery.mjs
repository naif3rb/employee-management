import Database from "better-sqlite3";
import { createHash, randomBytes } from "node:crypto";

const path = process.env.SQLITE_PATH;
const email = process.argv[2];
if (!path || !email) throw new Error("Set SQLITE_PATH and pass the owner email.");
const db = new Database(path, { fileMustExist: true });
try {
  const token = randomBytes(32).toString("base64url");
  db.transaction(() => {
    const member = db.prepare("SELECT id FROM members WHERE role='owner' AND status='approved' AND email=? COLLATE NOCASE").get(email);
    if (!member) throw new Error("Active owner account not found.");
    db.prepare("DELETE FROM password_resets WHERE member_id=?").run(member.id);
    db.prepare("INSERT INTO password_resets(token_hash,member_id,expires_at) VALUES(?,?,?)")
      .run(createHash("sha256").update(token).digest("hex"), member.id, new Date(Date.now()+20*60_000).toISOString());
    db.prepare("INSERT INTO audit_events(event_type,entity_type,entity_id) VALUES('owner_recovery_issued','member',?)").run(member.id);
  }).immediate();
  console.log("/reset-password#token=" + token);
} finally {
  db.close();
}
