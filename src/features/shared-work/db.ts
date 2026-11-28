import "server-only";
import Database from "better-sqlite3";
import { chmodSync, lstatSync, mkdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { migrateDatabase } from "./db-migrations";

let connection: Database.Database | undefined;

const renderMount = "/var/data";

function isWithin(directory: string, path: string) {
  const location = relative(directory, path);
  return location !== "" && location !== ".." && !location.startsWith(`..${sep}`) && !isAbsolute(location);
}

function databasePath() {
  const configuredPath = process.env.SQLITE_PATH;
  if (process.env.RENDER !== "true") {
    const path = configuredPath || join(process.cwd(), "data", "maydan.sqlite");
    mkdirSync(dirname(path), { recursive: true });
    return path;
  }

  if (!configuredPath || !isAbsolute(configuredPath) || !isWithin(renderMount, configuredPath)) {
    throw new Error("SQLITE_PATH must point to a file under the /var/data disk on Render.");
  }
  if (!statSync(renderMount, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error("The /var/data disk is unavailable on Render.");
  }
  const mount = realpathSync(renderMount);
  const location = join(realpathSync(dirname(configuredPath)), basename(configuredPath));
  if (mount !== renderMount || !isWithin(mount, location)) {
    throw new Error("The SQLite file resolves outside the Render disk.");
  }
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const file = location + suffix;
    const details = lstatSync(file, { throwIfNoEntry: false });
    if (!details) continue;
    if (!details.isFile()) throw new Error("The SQLite file and its journals must be regular files on the Render disk.");
    chmodSync(file, 0o600);
  }
  return location;
}

export function getDb(): Database.Database {
  if (connection) return connection;
  const path = databasePath();

  const database = new Database(path);

  try {
    if (process.env.RENDER === "true") chmodSync(path, 0o600);
    database.pragma("busy_timeout = 5000");
    database.pragma("foreign_keys = ON");
    database.pragma("journal_mode = WAL");
    migrateDatabase(database);
    database.transaction(() => {
      const count = (database.prepare("SELECT COUNT(*) AS n FROM members").get() as { n: number }).n;
      if (count) return;
      const raw = process.env.MAYDAN_INITIAL_MEMBERS_JSON;
      if (!raw) return;
      const initialMembers = JSON.parse(raw) as {id:string;name:string;username:string;email?:string|null;role:string;status:string;last_login?:string|null}[];
      const insert = database.prepare("INSERT INTO members(id,name,username,email,password_hash,role,status,last_login) VALUES(?,?,?,?,NULL,?,?,?)");
      if (!Array.isArray(initialMembers) || !initialMembers.length) throw new Error("MAYDAN_INITIAL_MEMBERS_JSON must contain account records");
      for (const account of initialMembers) {
        if (!/^[0-9a-f-]{36}$/i.test(account.id) || !account.name || !/^[a-z0-9_]{3,32}$/i.test(account.username) ||
            !["owner","employee"].includes(account.role) || !["pending","approved","rejected","suspended","disabled"].includes(account.status)) {
          throw new Error("MAYDAN_INITIAL_MEMBERS_JSON contains an invalid account record");
        }
        insert.run(account.id, account.name, account.username, account.email || null, account.role, account.status, account.last_login || null);
      }
    })();
    connection = database;
    return connection;
  } catch (error) {
    database.close();
    throw error;
  }
}

export type Member = {
  id: string; name: string; username: string; email: string | null; role: "owner" | "employee";
  status: "pending" | "approved" | "rejected" | "suspended" | "disabled"; decided_at: string | null; last_login: string | null;
};
