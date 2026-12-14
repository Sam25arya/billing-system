/**
 * End-to-End REST API Smoke Test (Phase 10)
 * Run while the server is running: npm run test:api
 */

const assert = require("assert");

const BASE_URL = process.env.TEST_BASE_URL || "http://127.0.0.1:5000";

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runTests() {
  const results = [];

  async function test(name, fn) {
    try {
      await fn();
      results.push({ name, passed: true });
      console.log(`PASS: ${name}`);
    } catch (err) {
      const detail = err.cause?.code ? `${err.message} (${err.cause.code})` : err.message;
      results.push({ name, passed: false, error: detail });
      console.error(`FAIL: ${name} -> ${detail}`);
    }
  }

  let adminToken = "";
  let cashierToken = "";
  let createdProductId = null;
  let firstCategoryId = null;

  await test("1. Health check connects to MySQL", async () => {
    const { status, data } = await request("/api/health");
    assert.strictEqual(status, 200);
    assert.strictEqual(data.database, "connected");
  });

  await test("2. Unauthenticated request to /api/products returns 401", async () => {
    const { status } = await request("/api/products");
    assert.strictEqual(status, 401);
  });

  await test("3. Invalid password login returns 401", async () => {
    const { status } = await request("/api/auth/login", {
      method: "POST",
      body: { email: "admin@smartretail.com", password: "wrong_password" }
    });
    assert.strictEqual(status, 401);
  });

  await test("4. Admin login returns JWT and admin role", async () => {
    const { status, data } = await request("/api/auth/login", {
      method: "POST",
      body: { email: "admin@smartretail.com", password: "Admin@123" }
    });
    assert.strictEqual(status, 200);
    assert.ok(data.token);
    assert.strictEqual(data.user.role, "admin");
    adminToken = data.token;
  });

  await test("5. Cashier login returns JWT and cashier role", async () => {
    const { status, data } = await request("/api/auth/login", {
      method: "POST",
      body: { email: "cashier@smartretail.com", password: "Cashier@123" }
    });
    assert.strictEqual(status, 200);
    assert.ok(data.token);
    assert.strictEqual(data.user.role, "cashier");
    cashierToken = data.token;
  });

  await test("6. Cashier blocked from Admin dashboard (403 Forbidden)", async () => {
    const { status } = await request("/api/dashboard/stats", {
      token: cashierToken
    });
    assert.strictEqual(status, 403);
  });

  await test("7. Admin can load dashboard stats", async () => {
    const { status, data } = await request("/api/dashboard/stats", {
      token: adminToken
    });
    assert.strictEqual(status, 200);
    assert.strictEqual(typeof data.stats.totalProducts, "number");
  });

  await test("8. Categories & Products load from MySQL", async () => {
    const catRes = await request("/api/categories", { token: adminToken });
    assert.strictEqual(catRes.status, 200);
    assert.ok(catRes.data.categories.length > 0);
    firstCategoryId = catRes.data.categories[0].id;

    const prodRes = await request("/api/products", { token: cashierToken });
    assert.strictEqual(prodRes.status, 200);
    assert.ok(Array.isArray(prodRes.data.products));
  });

  await test("9. Admin Product CRUD (Create -> Update -> Delete)", async () => {
    const uniqueBarcode = `TEST-${Date.now()}`;
    const createRes = await request("/api/products", {
      method: "POST",
      token: adminToken,
      body: {
        name: "Smoke Test Item",
        barcode: uniqueBarcode,
        categoryId: firstCategoryId,
        costPrice: 40,
        sellingPrice: 60,
        taxRate: 5,
        stockQty: 15,
        minStockThreshold: 5,
        status: "active"
      }
    });
    assert.strictEqual(createRes.status, 201);
    createdProductId = createRes.data.product.id;

    const updateRes = await request(`/api/products/${createdProductId}`, {
      method: "PUT",
      token: adminToken,
      body: {
        name: "Smoke Test Item Updated",
        barcode: uniqueBarcode,
        categoryId: firstCategoryId,
        costPrice: 40,
        sellingPrice: 65,
        taxRate: 5,
        stockQty: 20,
        minStockThreshold: 5,
        status: "active"
      }
    });
    assert.strictEqual(updateRes.status, 200);
    assert.strictEqual(updateRes.data.product.stock_qty, 20);

    const deleteRes = await request(`/api/products/${createdProductId}`, {
      method: "DELETE",
      token: adminToken
    });
    assert.strictEqual(deleteRes.status, 200);
  });

  await test("10. Checkout rejects empty cart with 400", async () => {
    const { status } = await request("/api/sales", {
      method: "POST",
      token: cashierToken,
      body: { items: [], paymentMethod: "cash" }
    });
    assert.strictEqual(status, 400);
  });

  await test("11. Admin can load Smart Insights SQL analytics", async () => {
    const { status, data } = await request("/api/insights/analytics", {
      token: adminToken
    });
    assert.strictEqual(status, 200);
    assert.strictEqual(data.analytics.methodology, "SQL_RULE_BASED");
  });

  await test("12. Admin can list employees", async () => {
    const { status, data } = await request("/api/employees", {
      token: adminToken
    });
    assert.strictEqual(status, 200);
    assert.ok(data.employees.length >= 2);
  });

  await test("13. Admin can list audit logs", async () => {
    const { status, data } = await request("/api/audit-logs", {
      token: adminToken
    });
    assert.strictEqual(status, 200);
    assert.ok(data.logs.length > 0);
  });

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Smoke test runner error:", err.message);
  process.exit(1);
});
