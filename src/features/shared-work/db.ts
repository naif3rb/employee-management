import "server-only";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

let connection: Database.Database | undefined;

export function getDb(): Database.Database {
  if (connection) return connection;
  const path = process.env.SQLITE_PATH || join(process.cwd(), "data", "maydan.sqlite");
  mkdirSync(dirname(path), { recursive: true });

  const database = new Database(path);

  try {
    database.pragma("busy_timeout = 5000");
    database.pragma("foreign_keys = ON");
    database.pragma("journal_mode = WAL");
    database.exec(`
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT UNIQUE COLLATE NOCASE, password_hash TEXT, role TEXT NOT NULL CHECK(role IN ('owner','employee')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','suspended','disabled')),
  decided_at TEXT, decided_by TEXT, last_login TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS sessions_member_idx ON sessions(member_id);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT REFERENCES members(id), event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL, entity_id TEXT, details TEXT NOT NULL DEFAULT '{}',
  is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY, customer_code TEXT NOT NULL UNIQUE, legal_name TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK(entity_type IN ('company','institution','government','other')),
  status TEXT NOT NULL DEFAULT 'active', is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS customer_contacts (
  id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), name TEXT NOT NULL,
  title TEXT, email TEXT, phone TEXT, is_primary INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), project_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', site_address TEXT, city TEXT, map_url TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(customer_id,id)
);
CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY, warehouse_code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, city TEXT, address TEXT,
  active INTEGER NOT NULL DEFAULT 1, is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'piece', serial_tracked INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, order_number TEXT NOT NULL UNIQUE, customer_id TEXT NOT NULL REFERENCES customers(id),
  project_id TEXT, operations_status TEXT NOT NULL DEFAULT 'new', installation_status TEXT NOT NULL DEFAULT 'not_scheduled',
  payment_status TEXT NOT NULL DEFAULT 'unpaid', stock_status TEXT NOT NULL DEFAULT 'not_reserved',
  door_count INTEGER, starts_on TEXT, deadline TEXT, site_address TEXT, map_url TEXT, instructions TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(customer_id,project_id) REFERENCES projects(customer_id,id)
);
CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), product_id TEXT NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK(quantity>0), installed_quantity INTEGER NOT NULL DEFAULT 0 CHECK(installed_quantity BETWEEN 0 AND quantity),
  is_demo INTEGER NOT NULL DEFAULT 0, UNIQUE(order_id,product_id), UNIQUE(order_id,id)
);
CREATE TABLE IF NOT EXISTS shared_tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, worker_id TEXT NOT NULL REFERENCES members(id), order_id TEXT REFERENCES orders(id),
  instructions TEXT, deadline TEXT, map_url TEXT, status TEXT NOT NULL DEFAULT 'assigned',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, arrived_at TEXT, started_at TEXT, reviewed_at TEXT, UNIQUE(order_id,id)
);
CREATE INDEX IF NOT EXISTS shared_tasks_worker_idx ON shared_tasks(worker_id, created_at DESC);
CREATE TABLE IF NOT EXISTS task_allocations (
  order_id TEXT NOT NULL, task_id TEXT NOT NULL, item_id TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
  PRIMARY KEY(task_id,item_id), FOREIGN KEY(order_id,task_id) REFERENCES shared_tasks(order_id,id),
  FOREIGN KEY(order_id,item_id) REFERENCES order_items(order_id,id)
);
CREATE TABLE IF NOT EXISTS order_agreements(order_id TEXT PRIMARY KEY REFERENCES orders(id), total_cents INTEGER NOT NULL CHECK(total_cents>=0));
CREATE TABLE IF NOT EXISTS order_payments(
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES order_agreements(order_id), amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
  paid_on TEXT NOT NULL, method TEXT NOT NULL, reference TEXT, notes TEXT
);
CREATE TABLE IF NOT EXISTS order_doors(id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), label TEXT NOT NULL, UNIQUE(order_id,label));
CREATE TABLE IF NOT EXISTS product_units(id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id), serial TEXT NOT NULL, UNIQUE(product_id,serial));
CREATE TABLE IF NOT EXISTS installations(
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), task_id TEXT NOT NULL REFERENCES shared_tasks(id),
  item_id TEXT NOT NULL, door_id TEXT NOT NULL REFERENCES order_doors(id), unit_id TEXT REFERENCES product_units(id),
  evidence_path TEXT, notes TEXT, recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','approved','returned')),
  FOREIGN KEY(task_id,item_id) REFERENCES task_allocations(task_id,item_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS installed_unit_once ON installations(unit_id) WHERE unit_id IS NOT NULL AND status<>'returned';
CREATE TABLE IF NOT EXISTS field_reports(
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES shared_tasks(id), kind TEXT NOT NULL, description TEXT NOT NULL,
  quantity INTEGER CHECK(quantity IS NULL OR quantity>0), evidence_path TEXT,
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS stock_positions(
  id TEXT PRIMARY KEY, warehouse_id TEXT REFERENCES warehouses(id), worker_id TEXT REFERENCES members(id),
  product_id TEXT NOT NULL REFERENCES products(id), item_id TEXT REFERENCES order_items(id), bucket TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity>=0), CHECK((warehouse_id IS NULL) <> (worker_id IS NULL)),
  UNIQUE(warehouse_id,worker_id,product_id,item_id,bucket)
);
CREATE TABLE IF NOT EXISTS inventory_movements(
  id TEXT PRIMARY KEY, warehouse_id TEXT REFERENCES warehouses(id), worker_id TEXT REFERENCES members(id),
  product_id TEXT NOT NULL REFERENCES products(id), order_id TEXT REFERENCES orders(id), item_id TEXT REFERENCES order_items(id),
  task_id TEXT REFERENCES shared_tasks(id), unit_id TEXT REFERENCES product_units(id), quantity INTEGER NOT NULL CHECK(quantity>0),
  movement_type TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, source_position TEXT REFERENCES stock_positions(id),
  destination_position TEXT REFERENCES stock_positions(id), notes TEXT, is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS stock_deliveries(
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES shared_tasks(id), item_id TEXT NOT NULL REFERENCES order_items(id),
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id), quantity INTEGER NOT NULL CHECK(quantity>0),
  transfer_position TEXT NOT NULL REFERENCES stock_positions(id), received_at TEXT,
  UNIQUE(task_id,item_id,id)
);
`);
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
