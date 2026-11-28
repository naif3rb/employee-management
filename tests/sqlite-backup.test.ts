import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import test from "node:test";
import Database from "better-sqlite3";

const script = resolve("scripts", "sqlite-backup.ts");

test("backs up live WAL changes and verifies a separate restore", async (context) => {
  const workspace = await mkdtemp(join(tmpdir(), "maydan-backup-test-"));
  const livePath = join(workspace, "synthetic.sqlite");
  const writer = new Database(livePath);
  context.after(async () => {
    writer.close();
    await rm(workspace, { recursive: true, force: true });
  });
  const env = {
    ...process.env,
    SQLITE_PATH: livePath,
    SQLITE_BACKUP_DIR: join(workspace, "snapshots"),
    SQLITE_BACKUP_MAX_BYTES: "1048576",
  };

  function run(args: string[], overrides: Record<string, string> = {}) {
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd: workspace, env: { ...env, ...overrides }, encoding: "utf8", timeout: 10_000,
    });
    if (result.error) throw result.error;
    return result;
  }

  writer.pragma("journal_mode = WAL");
  writer.exec(`
    CREATE TABLE members (id TEXT PRIMARY KEY);
    CREATE TABLE orders (id TEXT PRIMARY KEY, label TEXT NOT NULL);
    CREATE TABLE shared_tasks (id TEXT PRIMARY KEY, order_id TEXT REFERENCES orders(id));
  `);
  writer.pragma("wal_checkpoint(TRUNCATE)");
  writer.prepare("INSERT INTO orders VALUES (?, ?)").run("synthetic-order", "Test fixture with a WAL change");

  const snapshot = run(["create"]);
  assert.equal(snapshot.status, 0, snapshot.stderr);
  const backupPath = snapshot.stdout.trim();
  assert.match(backupPath, /maydan-\d{8}T\d{9}Z-[a-f0-9-]{36}\.sqlite$/);
  assert.deepEqual(await readdir(env.SQLITE_BACKUP_DIR), [basename(backupPath)]);

  const restorePath = join(workspace, "recovery", "restored.sqlite");
  const restored = run(["restore", backupPath, restorePath]);
  assert.equal(restored.status, 0, restored.stderr);
  const recovered = new Database(restorePath, { fileMustExist: true, readonly: true });
  try {
    assert.deepEqual(recovered.prepare("SELECT * FROM orders").all(), [
      { id: "synthetic-order", label: "Test fixture with a WAL change" },
    ]);
    assert.equal(recovered.pragma("integrity_check", { simple: true }), "ok");
    assert.equal(recovered.pragma("journal_mode", { simple: true }), "delete");
  } finally {
    recovered.close();
  }

  const existing = run(["restore", backupPath, restorePath]);
  assert.equal(existing.status, 1);
  assert.match(existing.stderr, /destination_exists/);
  const live = run(["restore", backupPath, livePath]);
  assert.equal(live.status, 1);
  assert.match(live.stderr, /live_database_destination/);
  const orphaned = join(workspace, "recovery", "orphaned.sqlite");
  await writeFile(orphaned + "-wal", "synthetic");
  const withSidecar = run(["restore", backupPath, orphaned]);
  assert.equal(withSidecar.status, 1);
  assert.match(withSidecar.stderr, /destination_exists/);

  const quota = run(["create"], { SQLITE_BACKUP_MAX_BYTES: "1" });
  assert.equal(quota.status, 1);
  assert.match(quota.stderr, /quota_reached/);
  assert.deepEqual(await readdir(env.SQLITE_BACKUP_DIR), [basename(backupPath)]);

  const corrupt = join(workspace, "synthetic-corrupt.sqlite");
  await writeFile(corrupt, "synthetic unreadable database");
  const invalid = run(["restore", corrupt, join(workspace, "recovery", "invalid.sqlite")]);
  assert.equal(invalid.status, 1);
  assert.deepEqual((await readdir(join(workspace, "recovery"))).sort(), ["orphaned.sqlite-wal", "restored.sqlite"]);

  const nextBin = join(workspace, "node_modules", "next", "dist", "bin");
  await mkdir(nextBin, { recursive: true });
  await writeFile(join(nextBin, "next"), "console.info(JSON.stringify(process.argv.slice(2)));");
  const automaticDir = join(workspace, "automatic");
  const automatic = run(["serve", "--port", "5123"], { SQLITE_BACKUP_DIR: automaticDir });
  assert.equal(automatic.status, 0, automatic.stderr);
  assert.match(automatic.stdout, /sqlite_backup_created/);
  assert.match(automatic.stdout, /\["start","--hostname","0\.0\.0\.0","--port","5123"\]/);
  const scheduled = await readdir(automaticDir);
  assert.equal(scheduled.length, 1);
  const restarted = run(["serve"], { SQLITE_BACKUP_DIR: automaticDir });
  assert.equal(restarted.status, 0, restarted.stderr);
  assert.doesNotMatch(restarted.stdout, /sqlite_backup_created/);
  assert.deepEqual(await readdir(automaticDir), scheduled);
});
