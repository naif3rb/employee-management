import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import { test } from "node:test";
import Database from "better-sqlite3";

const fixtureOwner = {
  id: randomUUID(),
  name: "Synthetic Owner",
  username: "owner_fixture",
  email: "owner@example.test",
  role: "owner",
  status: "approved",
};
const ownerPassword = "SyntheticOwner-Password-24";
const employeePassword = "SyntheticWorker-Password-24";

async function startApplication(databasePath) {
  const child = spawn(process.execPath, [
    resolve("node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "0",
  ], {
    env: {
      ...process.env,
      SQLITE_PATH: databasePath,
      MAYDAN_INITIAL_MEMBERS_JSON: JSON.stringify([fixtureOwner]),
      MAYDAN_OWNER_INITIAL_PASSWORD: ownerPassword,
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  const exited = once(child, "close");
  try {
    const endpoint = await new Promise((resolve, reject) => {
      function collect(chunk) {
        output += chunk;
        const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/);
        if (match && output.includes("Ready in")) resolve(match[0]);
      }
      child.stdout.on("data", collect);
      child.stderr.on("data", collect);
      child.once("error", reject);
      child.once("close", (code) => reject(new Error(`Next exited before startup (${code})\n${output}`)));
      const timer = setTimeout(() => reject(new Error(`Next startup failed\n${output}`)), 20_000);
      timer.unref();
    });
    return {
      endpoint,
      output: () => output,
      stop: async () => {
        child.kill();
        await exited;
      },
    };
  } catch (error) {
    child.kill();
    await exited;
    throw error;
  }
}

function attribute(tag, name) {
  return tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
}

function actionForm(html, match) {
  const form = [...html.matchAll(/<form\b[^>]*>(.*?)<\/form>/gs)].find(([, body]) => match(body));
  assert.ok(form, "Expected the action form to be rendered");
  const hidden = new Map();
  for (const [input] of form[1].matchAll(/<input\b[^>]*>/g)) {
    const name = attribute(input, "name");
    if (name && attribute(input, "type") === "hidden") hidden.set(name, attribute(input, "value") ?? "");
  }
  assert.ok([...hidden.keys()].some((name) => name.startsWith("$ACTION_")), "Expected Next.js action fields");
  return hidden;
}

function client(endpoint) {
  let session = "";
  const request = (path, init = {}) => fetch(new URL(path, endpoint), {
    ...init,
    headers: {
      ...(session ? { cookie: session } : {}),
      ...(init.method === "POST" ? { origin: endpoint } : {}),
    },
    redirect: "manual",
    signal: AbortSignal.timeout(8_000),
  });

  return {
    get session() { return session; },
    set session(value) { session = value; },
    async page(path) {
      const response = await request(path);
      assert.equal(response.status, 200, path);
      return response.text();
    },
    async submit(path, hidden, input) {
      const body = new FormData();
      for (const [name, value] of hidden) body.set(name, value);
      for (const [name, value] of Object.entries(input)) body.set(name, value);
      const response = await request(path, { method: "POST", body });
      const cookie = response.headers.getSetCookie().find((entry) => entry.startsWith("maydan-session="));
      if (cookie) session = cookie.split(";")[0];
      await response.text();
      assert.equal(response.status, 303, `Expected an action redirect for ${path}`);
      return { location: response.headers.get("location"), cookie };
    },
    async form(path, match, input) {
      return this.submit(path, actionForm(await this.page(path), match), input);
    },
  };
}

const named = (name) => (form) => form.includes(`name="${name}"`);
const withValue = (name, value) => (form) => [...form.matchAll(/<input\b[^>]*>/g)]
  .some(([tag]) => attribute(tag, "name") === name && attribute(tag, "value") === value);

async function login(account, identifier, password, remember = false) {
  return account.form("/work", named("remember"), {
    email: identifier,
    password,
    ...(remember ? { remember: "on" } : {}),
  });
}

async function removeFixture(directory, databasePath) {
  for (const path of [databasePath, `${databasePath}-wal`, `${databasePath}-shm`]) {
    await unlink(path).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  await rmdir(directory);
}

test("synthetic SQLite sessions and supported order flow", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "maydan-e2e-"));
  const databasePath = join(directory, "synthetic.sqlite");
  let app;
  let reader;
  try {
    app = await startApplication(databasePath);
    const anonymous = client(app.endpoint);
    const owner = client(app.endpoint);
    const worker = client(app.endpoint);
    const otherWorker = client(app.endpoint);
    const health = await fetch(`${app.endpoint}/api/v1/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).database, "ready");
    reader = new Database(databasePath, { readonly: true, fileMustExist: true });

    const register = async (username, name, email = "") => {
      return anonymous.form("/register", named("username"), {
        username, name, email, password: employeePassword, confirm: employeePassword,
      });
    };
    const members = "/work?section=members";
    const accountByUsername = (username) => reader.prepare(
      "SELECT id,username,email,role,status,decided_by,password_hash FROM members WHERE username=?",
    ).get(username);
    const review = (person, name, status, decision) => owner.form(
      members,
      (form) => withValue("id", person.id)(form) && named("decision")(form),
      { name, status, decision },
    );

    assert.equal((await register("worker_fixture", "Synthetic Worker")).location, "/work?notice=registered");
    assert.equal((await register("other_fixture", "Synthetic Partner", "partner@example.test")).location, "/work?notice=registered");
    assert.equal((await register("WORKER_FIXTURE", "Synthetic Duplicate")).location, "/register?error=failed");
    assert.equal((await register("invalid_fixture", "اسم غير لاتيني")).location, "/register?error=invalid");
    const workerRow = accountByUsername("worker_fixture");
    const otherRow = accountByUsername("other_fixture");
    assert.equal(workerRow.email, null);
    assert.equal(workerRow.role, "employee");
    assert.equal(workerRow.status, "pending");
    assert.match(workerRow.password_hash, /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);
    assert.equal((await login(worker, "WORKER_FIXTURE", employeePassword)).location, "/work");
    assert.match(await worker.page(members), /بانتظار الموافقة/);
    assert.doesNotMatch(await worker.page(members), /طلبات التسجيل وإدارة الموظفين/);

    assert.equal((await login(owner, fixtureOwner.email, "Invalid fixture password")).location, "/work?notice=login");
    const ownerSignIn = await login(owner, fixtureOwner.email, ownerPassword, true);
    assert.equal(ownerSignIn.location, "/work");
    assert.match(ownerSignIn.cookie, /HttpOnly/i);
    assert.match(ownerSignIn.cookie, /Secure/i);
    assert.match(ownerSignIn.cookie, /SameSite=lax/i);
    assert.match(ownerSignIn.cookie, /Max-Age=2592000/i);
    assert.match(await owner.page(members), /Synthetic Worker/);
    assert.equal((await review(workerRow, "Synthetic Worker", "pending", "approved")).location, members + "&notice=saved");
    assert.equal((await review(otherRow, "Synthetic Partner", "pending", "rejected")).location, members + "&notice=saved");
    assert.equal((await review(otherRow, "Synthetic Partner", "rejected", "approved")).location, members + "&notice=saved");
    assert.equal(accountByUsername("worker_fixture").decided_by, fixtureOwner.id);
    assert.equal((await login(otherWorker, "PARTNER@EXAMPLE.TEST", employeePassword)).location, "/work");
    assert.match(await worker.page("/work?section=finance"), /مهامي/);
    assert.doesNotMatch(await worker.page("/work?section=finance"), /المالية والتحصيل/);
    assert.doesNotMatch(await anonymous.page(members), /Synthetic Worker/);

    const ownerEntry = (section, fields) => owner.form("/work?section=" + section, named("request"), fields);
    assert.equal((await ownerEntry("customers", { name: "Synthetic Customer Co", code: "FIXTURE-CO", type: "company" })).location, "/work?section=customers&notice=saved");
    assert.equal((await ownerEntry("products", { name: "Synthetic Fixture Part", code: "FIXTURE-PART", category: "Fixtures", unit: "piece" })).location, "/work?section=products&notice=saved");
    assert.equal((await ownerEntry("warehouses", { name: "Synthetic Warehouse", code: "FIXTURE-WH" })).location, "/work?section=warehouses&notice=saved");
    const customer = reader.prepare("SELECT id FROM customers").pluck().get();
    const product = reader.prepare("SELECT id FROM products").pluck().get();
    const warehouse = reader.prepare("SELECT id FROM warehouses").pluck().get();
    const orders = "/work?section=orders";
    const orderForm = actionForm(await owner.page(orders), named("doors"));
    const orderFields = {
      customer, doors: "1", product, quantity: "2", total: "100.00",
      deposit: "20.00", method: "نقدي", start: "2026-11-28", due: "2026-11-30",
    };
    assert.equal((await owner.submit(orders, orderForm, orderFields)).location, orders + "&notice=saved");
    assert.equal((await owner.submit(orders, orderForm, orderFields)).location, orders + "&notice=saved");
    assert.equal(reader.prepare("SELECT COUNT(*) FROM orders").pluck().get(), 1);
    assert.equal(reader.prepare("SELECT COUNT(*) FROM order_payments").pluck().get(), 1);
    const item = reader.prepare("SELECT id FROM order_items").pluck().get();
    assert.equal((await owner.form(orders, withValue("action", "assign"), {
      item, worker: workerRow.id, qty: "2", title: "Synthetic Installation Task",
    })).location, orders + "&notice=saved");
    assert.match(await worker.page("/work"), /Synthetic Installation Task/);
    assert.doesNotMatch(await otherWorker.page("/work"), /Synthetic Installation Task/);

    const inventory = "/work?section=inventory_movements";
    const receipt = actionForm(await owner.page(inventory), withValue("mode", "receive"));
    const addStock = { warehouse, product, quantity: "5" };
    for (let i = 0; i < 2; i++) {
      assert.equal((await owner.submit(inventory, receipt, addStock)).location, inventory + "&notice=saved");
    }
    const task = reader.prepare("SELECT id FROM shared_tasks").pluck().get();
    const dispatch = actionForm(await owner.page(inventory), withValue("mode", "send"));
    const sendStock = { warehouse, assignment: task + "/" + item, quantity: "2" };
    for (let i = 0; i < 2; i++) {
      assert.equal((await owner.submit(inventory, dispatch, sendStock)).location, inventory + "&notice=saved");
    }
    assert.doesNotMatch(await otherWorker.page("/work"), /تأكيد استلام العهدة/);
    const accept = actionForm(await worker.page("/work"), withValue("mode", "accept"));
    for (let i = 0; i < 2; i++) {
      assert.equal((await worker.submit("/work", accept, {})).location, "/work?section=tasks&notice=saved");
    }
    assert.equal(reader.prepare("SELECT quantity FROM stock_positions WHERE bucket='available'").pluck().get(), 3);
    assert.equal(reader.prepare("SELECT quantity FROM stock_positions WHERE bucket='custody'").pluck().get(), 2);
    assert.equal(reader.prepare("SELECT COUNT(*) FROM inventory_movements").pluck().get(), 4);

    for (const stage of ["assigned", "accepted", "in_progress"]) {
      assert.equal((await worker.form("/work", withValue("status", stage), {})).location, "/work");
    }
    const work = "/work?section=tasks";
    assert.equal((await owner.form(work, withValue("task", task), { decision: "approve" })).location, work + "&notice=saved");
    assert.equal(reader.prepare("SELECT operations_status FROM orders").pluck().get(), "completed");
    assert.equal(reader.prepare("SELECT payment_status FROM orders").pluck().get(), "partial");
    const finance = "/work?section=finance";
    const payment = actionForm(await owner.page(finance), named("command"));
    const settle = { amount: "80.00", date: "2026-11-29", method: "نقدي", reference: "SYNTHETIC" };
    for (let i = 0; i < 2; i++) {
      assert.equal((await owner.submit(finance, payment, settle)).location, finance + "&notice=saved");
    }
    assert.equal(reader.prepare("SELECT SUM(amount_cents) FROM order_payments").pluck().get(), 10000);
    assert.equal(reader.prepare("SELECT COUNT(*) FROM order_payments").pluck().get(), 2);
    assert.equal(reader.prepare("SELECT payment_status FROM orders").pluck().get(), "paid");

    const previousSession = worker.session;
    assert.ok(previousSession);
    assert.equal((await review(workerRow, "Synthetic Worker", "approved", "suspended")).location, members + "&notice=saved");
    assert.match(await worker.page("/work"), /دخول حساب العمل/);
    assert.equal((await login(worker, workerRow.username, employeePassword)).location, "/work");
    assert.match(await worker.page("/work"), /الحساب موقوف مؤقتًا/);
    assert.equal((await review(workerRow, "Synthetic Worker", "suspended", "approved")).location, members + "&notice=saved");
    assert.equal((await owner.form(members, (form) => withValue("id", workerRow.id)(form) && form.includes("إنهاء الجلسات"), {})).location, members + "&notice=saved");
    assert.match(await worker.page("/work"), /دخول حساب العمل/);

    const loginForm = actionForm(await anonymous.page("/work"), named("remember"));
    for (let attempt = 1; attempt <= 13; attempt++) {
      const response = await anonymous.submit("/work", loginForm, { email: "rate_fixture", password: "incorrect" });
      assert.equal(response.location, attempt <= 12 ? "/work?notice=login" : "/work?notice=limited");
    }

    await app.stop();
    app = await startApplication(databasePath);
    const restartedOwner = client(app.endpoint);
    restartedOwner.session = owner.session;
    assert.match(await restartedOwner.page(finance), /SYNTHETIC/);
    assert.equal(reader.prepare("PRAGMA integrity_check").pluck().get(), "ok");
    assert.deepEqual(reader.prepare("PRAGMA foreign_key_check").all(), []);
  } catch (error) {
    if (app) t.diagnostic(app.output());
    throw error;
  } finally {
    reader?.close();
    await app?.stop();
    await removeFixture(directory, databasePath);
  }
});
