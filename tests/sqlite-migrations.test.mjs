import assert from "node:assert/strict";
import { mkdtempSync, rmSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { migrateDatabase, sqliteBaselineSchema } from "../src/features/shared-work/db-migrations.ts";

function version(database) {
  return database.pragma("user_version", { simple: true });
}

function withDatabase(filename, check) {
  const database = new Database(filename);
  try {
    database.pragma("foreign_keys = ON");
    check(database);
  } finally {
    database.close();
  }
}

test("initializes an empty SQLite file to schema version 1", () => {
  withDatabase(":memory:", (database) => {
    assert.equal(version(database), 0);
    migrateDatabase(database);
    assert.equal(version(database), 1);
    const statement = database.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = ?");
    assert.equal(statement.get("stock_deliveries")?.name, "stock_deliveries");
  });
});

test("adopts the unversioned baseline and preserves records after reopening", () => {
  const directory = mkdtempSync(join(tmpdir(), "maydan-migration-test-"));
  const filename = join(directory, "synthetic.sqlite");
  try {
    withDatabase(filename, (database) => {
      database.exec(sqliteBaselineSchema);
      database.prepare(`
        INSERT INTO customers(id, customer_code, legal_name, entity_type, is_demo)
        VALUES ('synthetic-customer', 'TEST-MIGRATION', 'Synthetic migration customer', 'company', 1)
      `).run();
      assert.equal(version(database), 0);
      migrateDatabase(database);
      assert.equal(version(database), 1);
    });
    withDatabase(filename, (database) => {
      migrateDatabase(database);
      assert.equal(version(database), 1);
      const customer = database.prepare("SELECT legal_name, is_demo FROM customers WHERE id = ?").get("synthetic-customer");
      assert.deepEqual(customer, { legal_name: "Synthetic migration customer", is_demo: 1 });
    });
  } finally {
    rmSync(filename, { force: true });
    rmdirSync(directory);
  }
});

test("refuses schema drift without modifying an unversioned SQLite file", () => {
  withDatabase(":memory:", (database) => {
    database.exec(sqliteBaselineSchema);
    database.exec("DROP INDEX sessions_member_idx");
    assert.throws(() => migrateDatabase(database), /baseline mismatch/);
    assert.equal(version(database), 0);
    assert.equal(database.prepare("SELECT name FROM sqlite_schema WHERE name = 'sessions_member_idx'").get(), undefined);
  });
});

test("refuses a database schema from a newer application release", () => {
  withDatabase(":memory:", (database) => {
    database.pragma("user_version = 100000");
    assert.throws(() => migrateDatabase(database), /Unsupported SQLite schema version/);
    assert.equal(version(database), 100000);
  });
});

test("does not record adoption when existing foreign keys are invalid", () => {
  withDatabase(":memory:", (database) => {
    database.exec(sqliteBaselineSchema);
    database.pragma("foreign_keys = OFF");
    database.prepare(`
      INSERT INTO customer_contacts(id, customer_id, name, is_demo)
      VALUES ('synthetic-contact', 'missing-synthetic-customer', 'Synthetic contact', 1)
    `).run();
    database.pragma("foreign_keys = ON");
    assert.throws(() => migrateDatabase(database), /invalid foreign keys/);
    assert.equal(version(database), 0);
  });
});
