import type Database from "better-sqlite3";

export function consumeRecovery(db: Database.Database, digest: string, passwordHash: string) {
  return db.transaction(() => {
    const reset = db.prepare("DELETE FROM password_resets WHERE token_hash=? AND expires_at>? RETURNING member_id")
      .get(digest, new Date().toISOString()) as { member_id: string } | undefined;
    if (!reset) return false;
    db.prepare("UPDATE members SET password_hash=? WHERE id=?").run(passwordHash, reset.member_id);
    db.prepare("DELETE FROM password_resets WHERE member_id=?").run(reset.member_id);
    db.prepare("DELETE FROM sessions WHERE member_id=?").run(reset.member_id);
    db.prepare("INSERT INTO audit_events(event_type,entity_type,entity_id) VALUES('password_reset_completed','member',?)").run(reset.member_id);
    return true;
  }).immediate();
}
