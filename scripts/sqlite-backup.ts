import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  chmod, link, lstat, mkdir, mkdtemp, open, readdir, realpath, rm, stat, statfs,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import Database from "better-sqlite3";

const DAY_MS = 24 * 60 * 60 * 1_000;
const CHECK_MS = 60 * 1_000;
const DEFAULT_QUOTA_BYTES = 128 * 1024 * 1024;
const DISK_RESERVE_BYTES = 32 * 1024 * 1024;
const SNAPSHOT_NAME = /^maydan-(\d{8}T\d{9}Z)-[a-f0-9-]{36}\.sqlite$/;

class BackupError extends Error {}

function databasePath() {
  return resolve(process.env.SQLITE_PATH || join("data", "maydan.sqlite"));
}

function scheduledBackupDirectory() {
  if (process.env.SQLITE_BACKUP_DIR !== undefined) return process.env.SQLITE_BACKUP_DIR;
  if (process.env.RENDER === "true" && databasePath() === "/var/data/maydan.sqlite") {
    return "/var/data/backups";
  }
}

function backupQuota() {
  const quota = Number(process.env.SQLITE_BACKUP_MAX_BYTES || DEFAULT_QUOTA_BYTES);
  if (!Number.isSafeInteger(quota) || quota <= 0) throw new BackupError("invalid_quota");
  return quota;
}

async function pathExists(path: string) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

function isWithin(parent: string, path: string) {
  const location = relative(parent, path);
  return location === "" || (location !== ".." && !location.startsWith(".." + sep) && !isAbsolute(location));
}

async function privateDirectory(path: string) {
  const destination = resolve(path);
  const publicDirectory = resolve("public");
  if (isWithin(publicDirectory, destination)) throw new BackupError("public_destination");

  // Check the existing ancestors before mkdir so a symlink into public cannot
  // create directories there. Recheck the resulting directory before writes.
  let ancestor = destination;
  while (!(await pathExists(ancestor))) ancestor = dirname(ancestor);
  const publicRoot = await pathExists(publicDirectory) ? await realpath(publicDirectory) : publicDirectory;
  if (isWithin(publicRoot, await realpath(ancestor))) throw new BackupError("public_destination");

  await mkdir(destination, { recursive: true, mode: 0o700 });
  const actual = await realpath(destination);
  if (isWithin(publicRoot, actual)) throw new BackupError("public_destination");
  if (process.platform !== "win32" && ((await stat(actual)).mode & 0o077) !== 0) {
    throw new BackupError("destination_permissions_must_be_private");
  }
  return actual;
}

async function snapshotInventory(dir: string) {
  const entries = await readdir(dir, { withFileTypes: true });
  let bytes = 0;
  let latestMillis = 0;
  for (const entry of entries) {
    const match = SNAPSHOT_NAME.exec(entry.name);
    if (!entry.isFile() || !match) continue;
    bytes += (await stat(join(dir, entry.name))).size;
    const stamp = match[1].replace(
      /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z$/,
      "$1-$2-$3T$4:$5:$6.$7Z",
    );
    latestMillis = Math.max(latestMillis, Date.parse(stamp) || 0);
  }
  return { bytes, latestMillis };
}

function backupName() {
  const timestamp = new Date().toISOString().replace(/[-:.]/g, "");
  return `maydan-${timestamp}-${randomUUID()}.sqlite`;
}

async function checkDestinationAvailable(path: string) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    if (await pathExists(path + suffix)) throw new BackupError("destination_exists");
  }
}

function validateSnapshot(path: string) {
  const db = new Database(path, { fileMustExist: true, timeout: 5_000 });
  try {
    // SQLite's online copy can inherit WAL mode. A standalone file is easier
    // to transfer and verify than a database with optional sidecar files.
    if (db.pragma("journal_mode = DELETE", { simple: true }) !== "delete") {
      throw new BackupError("snapshot_journal_mode");
    }
    if (db.pragma("integrity_check(1)", { simple: true }) !== "ok") {
      throw new BackupError("integrity_check_failed");
    }
    if (db.prepare("PRAGMA foreign_key_check").get()) {
      throw new BackupError("foreign_key_check_failed");
    }
    const appTables = db.prepare(
      "SELECT count(*) AS count FROM sqlite_schema WHERE type = 'table' AND name IN ('members', 'orders', 'shared_tasks')",
    ).get() as { count: number };
    if (appTables.count !== 3) throw new BackupError("not_a_maydan_database");
  } finally {
    db.close();
  }
}

async function makeValidatedCopy(source: string, destination: string, maxBytes?: number) {
  await checkDestinationAvailable(destination);
  if (!(await pathExists(source))) throw new BackupError("source_not_ready");
  const workingDirectory = await mkdtemp(join(dirname(destination), ".maydan-copy-"));
  const temporary = join(workingDirectory, "snapshot.sqlite");
  try {
    const db = new Database(source, { readonly: true, fileMustExist: true, timeout: 5_000 });
    try {
      await db.backup(temporary);
    } finally {
      db.close();
    }
    await chmod(temporary, 0o600);
    validateSnapshot(temporary);
    const fileSize = (await stat(temporary)).size;
    if (maxBytes !== undefined && fileSize > maxBytes) throw new BackupError("quota_reached");
    const handle = await open(temporary, "r+");
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
    // A hard link publishes a verified file atomically and fails if a target
    // already exists, unlike a replacing rename on POSIX.
    await link(temporary, destination);
  } finally {
    await rm(workingDirectory, { recursive: true, force: true });
  }
}

async function createBackup(directory: string, onlyIfDue: boolean) {
  const source = databasePath();
  if (!(await pathExists(source))) throw new BackupError("source_not_ready");
  const dir = await privateDirectory(directory);
  const quota = backupQuota();
  const inventory = await snapshotInventory(dir);
  if (onlyIfDue && Date.now() - inventory.latestMillis < DAY_MS) return;
  const remaining = quota - inventory.bytes;
  const dbFileSize = (await stat(source)).size;
  if (remaining <= 0 || remaining < dbFileSize) throw new BackupError("quota_reached");
  const filesystem = await statfs(dir);
  if (filesystem.bavail * filesystem.bsize < dbFileSize + DISK_RESERVE_BYTES) {
    throw new BackupError("disk_space_reserved");
  }
  const destination = join(dir, backupName());
  await makeValidatedCopy(source, destination, remaining);
  return destination;
}

async function restoreBackup(source: string, destination: string) {
  const output = resolve(destination);
  if (relative(databasePath(), output) === "") throw new BackupError("live_database_destination");
  const path = join(await privateDirectory(dirname(output)), basename(output));
  const liveDirectory = dirname(databasePath());
  if (await pathExists(liveDirectory) &&
      relative(join(await realpath(liveDirectory), basename(databasePath())), path) === "") {
    throw new BackupError("live_database_destination");
  }
  await makeValidatedCopy(resolve(source), path);
  return path;
}

function failureCode(error: unknown) {
  if (error instanceof BackupError) return error.message;
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" && /^[A-Z_0-9]+$/.test(code) ? code : "unexpected_error";
}

function serve(nextArgs: string[]) {
  const child = spawn(
    process.execPath,
    [resolve("node_modules", "next", "dist", "bin", "next"), "start", "--hostname", "0.0.0.0", ...nextArgs],
    { stdio: "inherit" },
  );
  const directory = scheduledBackupDirectory();
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let lastFailure: string | undefined;

  async function check() {
    if (!directory || stopped) return;
    try {
      const backup = await createBackup(directory, true);
      if (backup) console.info("sqlite_backup_created");
      lastFailure = undefined;
    } catch (error) {
      const failure = failureCode(error);
      if (failure !== "source_not_ready" && failure !== lastFailure) {
        console.error(`sqlite_backup_failed ${failure}`);
      }
      lastFailure = failure;
    } finally {
      if (!stopped) timer = setTimeout(() => void check(), CHECK_MS).unref();
    }
  }

  function stop(signal: NodeJS.Signals) {
    stopped = true;
    clearTimeout(timer);
    child.kill(signal);
  }

  const onInterrupt = () => stop("SIGINT");
  const onTerminate = () => stop("SIGTERM");
  process.once("SIGINT", onInterrupt);
  process.once("SIGTERM", onTerminate);
  child.once("error", () => console.error("next_start_failed"));
  child.once("close", (code, signal) => {
    stopped = true;
    clearTimeout(timer);
    process.off("SIGINT", onInterrupt);
    process.off("SIGTERM", onTerminate);
    process.exitCode = code ?? (signal === "SIGINT" ? 130 : signal === "SIGTERM" ? 143 : 1);
  });
  void check();
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "serve") {
    serve(args);
  } else if (command === "create" && args.length <= 1) {
    const result = await createBackup(args[0] || scheduledBackupDirectory() || "backups", false);
    console.info(result);
  } else if (command === "restore" && args.length === 2) {
    console.info(await restoreBackup(args[0], args[1]));
  } else {
    console.error("Usage: node scripts/sqlite-backup.ts serve [Next.js options] | create [directory] | restore <backup> <new-database>");
    process.exitCode = 2;
  }
}

void main().catch((error: unknown) => {
  console.error(`sqlite_backup_failed ${failureCode(error)}`);
  process.exitCode = 1;
});
