import Database from "better-sqlite3";

// This is the schema shipped before migration tracking was introduced. Keep it
// unchanged so new files and existing production files share the same baseline.
export const sqliteBaselineSchema = `
CREATE TABLE members (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT UNIQUE COLLATE NOCASE, password_hash TEXT, role TEXT NOT NULL CHECK(role IN ('owner','employee')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','suspended','disabled')),
  decided_at TEXT, decided_by TEXT, last_login TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX sessions_member_idx ON sessions(member_id);
CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT REFERENCES members(id), event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL, entity_id TEXT, details TEXT NOT NULL DEFAULT '{}',
  is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE customers (
  id TEXT PRIMARY KEY, customer_code TEXT NOT NULL UNIQUE, legal_name TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK(entity_type IN ('company','institution','government','other')),
  status TEXT NOT NULL DEFAULT 'active', is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE customer_contacts (
  id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), name TEXT NOT NULL,
  title TEXT, email TEXT, phone TEXT, is_primary INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE projects (
  id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), project_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', site_address TEXT, city TEXT, map_url TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(customer_id,id)
);
CREATE TABLE warehouses (
  id TEXT PRIMARY KEY, warehouse_code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, city TEXT, address TEXT,
  active INTEGER NOT NULL DEFAULT 1, is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE products (
  id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'piece', serial_tracked INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE orders (
  id TEXT PRIMARY KEY, order_number TEXT NOT NULL UNIQUE, customer_id TEXT NOT NULL REFERENCES customers(id),
  project_id TEXT, operations_status TEXT NOT NULL DEFAULT 'new', installation_status TEXT NOT NULL DEFAULT 'not_scheduled',
  payment_status TEXT NOT NULL DEFAULT 'unpaid', stock_status TEXT NOT NULL DEFAULT 'not_reserved',
  door_count INTEGER, starts_on TEXT, deadline TEXT, site_address TEXT, map_url TEXT, instructions TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(customer_id,project_id) REFERENCES projects(customer_id,id)
);
CREATE TABLE order_items (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), product_id TEXT NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK(quantity>0), installed_quantity INTEGER NOT NULL DEFAULT 0 CHECK(installed_quantity BETWEEN 0 AND quantity),
  is_demo INTEGER NOT NULL DEFAULT 0, UNIQUE(order_id,product_id), UNIQUE(order_id,id)
);
CREATE TABLE shared_tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, worker_id TEXT NOT NULL REFERENCES members(id), order_id TEXT REFERENCES orders(id),
  instructions TEXT, deadline TEXT, map_url TEXT, status TEXT NOT NULL DEFAULT 'assigned',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, arrived_at TEXT, started_at TEXT, reviewed_at TEXT, UNIQUE(order_id,id)
);
CREATE INDEX shared_tasks_worker_idx ON shared_tasks(worker_id, created_at DESC);
CREATE TABLE task_allocations (
  order_id TEXT NOT NULL, task_id TEXT NOT NULL, item_id TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
  PRIMARY KEY(task_id,item_id), FOREIGN KEY(order_id,task_id) REFERENCES shared_tasks(order_id,id),
  FOREIGN KEY(order_id,item_id) REFERENCES order_items(order_id,id)
);
CREATE TABLE order_agreements(order_id TEXT PRIMARY KEY REFERENCES orders(id), total_cents INTEGER NOT NULL CHECK(total_cents>=0));
CREATE TABLE order_payments(
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES order_agreements(order_id), amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
  paid_on TEXT NOT NULL, method TEXT NOT NULL, reference TEXT, notes TEXT
);
CREATE TABLE order_doors(id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), label TEXT NOT NULL, UNIQUE(order_id,label));
CREATE TABLE product_units(id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id), serial TEXT NOT NULL, UNIQUE(product_id,serial));
CREATE TABLE installations(
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), task_id TEXT NOT NULL REFERENCES shared_tasks(id),
  item_id TEXT NOT NULL, door_id TEXT NOT NULL REFERENCES order_doors(id), unit_id TEXT REFERENCES product_units(id),
  evidence_path TEXT, notes TEXT, recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','approved','returned')),
  FOREIGN KEY(task_id,item_id) REFERENCES task_allocations(task_id,item_id)
);
CREATE UNIQUE INDEX installed_unit_once ON installations(unit_id) WHERE unit_id IS NOT NULL AND status<>'returned';
CREATE TABLE field_reports(
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES shared_tasks(id), kind TEXT NOT NULL, description TEXT NOT NULL,
  quantity INTEGER CHECK(quantity IS NULL OR quantity>0), evidence_path TEXT,
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE stock_positions(
  id TEXT PRIMARY KEY, warehouse_id TEXT REFERENCES warehouses(id), worker_id TEXT REFERENCES members(id),
  product_id TEXT NOT NULL REFERENCES products(id), item_id TEXT REFERENCES order_items(id), bucket TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity>=0), CHECK((warehouse_id IS NULL) <> (worker_id IS NULL)),
  UNIQUE(warehouse_id,worker_id,product_id,item_id,bucket)
);
CREATE TABLE inventory_movements(
  id TEXT PRIMARY KEY, warehouse_id TEXT REFERENCES warehouses(id), worker_id TEXT REFERENCES members(id),
  product_id TEXT NOT NULL REFERENCES products(id), order_id TEXT REFERENCES orders(id), item_id TEXT REFERENCES order_items(id),
  task_id TEXT REFERENCES shared_tasks(id), unit_id TEXT REFERENCES product_units(id), quantity INTEGER NOT NULL CHECK(quantity>0),
  movement_type TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, source_position TEXT REFERENCES stock_positions(id),
  destination_position TEXT REFERENCES stock_positions(id), notes TEXT, is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE stock_deliveries(
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES shared_tasks(id), item_id TEXT NOT NULL REFERENCES order_items(id),
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id), quantity INTEGER NOT NULL CHECK(quantity>0),
  transfer_position TEXT NOT NULL REFERENCES stock_positions(id), received_at TEXT,
  UNIQUE(task_id,item_id,id)
);
`;

type SchemaObject = {
  type: string;
  name: string;
  sql: string;
};

function schemaObjects(database: Database.Database): SchemaObject[] {
  return database.prepare(
    "SELECT type, name, sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY type, name",
  ).all() as SchemaObject[];
}

function schemaSignature(objects: SchemaObject[]): string {
  return JSON.stringify(objects.map(({ type, name, sql }) => [type, name, sql.replaceAll("\r\n", "\n")]));
}

function applyBaseline(database: Database.Database) {
  const objects = schemaObjects(database);
  if (objects.length === 0) {
    database.exec(sqliteBaselineSchema);
    return;
  }

  // A version 0 database may already hold records. Recognize the deployed DDL
  // before marking it as applied, rather than silently accepting missing objects.
  const reference = new Database(":memory:");
  try {
    reference.exec(sqliteBaselineSchema);
    if (schemaSignature(objects) !== schemaSignature(schemaObjects(reference))) {
      throw new Error("SQLite baseline mismatch. Check the schema or restore a verified backup before migrating.");
    }
  } finally {
    reference.close();
  }
}

const migrations = [applyBaseline];

export function migrateDatabase(database: Database.Database) {
  database.transaction(() => {
    const version = database.pragma("user_version", { simple: true }) as number;
    if (version < 0 || version > migrations.length) {
      throw new Error(`Unsupported SQLite schema version ${version}. This application supports versions 0 through ${migrations.length}.`);
    }

    for (let index = version; index < migrations.length; index += 1) {
      migrations[index](database);
      if (database.prepare("PRAGMA foreign_key_check").get()) {
        throw new Error(`SQLite migration ${index + 1} left invalid foreign keys.`);
      }
      database.pragma(`user_version = ${index + 1}`);
    }
  }).immediate();
}
