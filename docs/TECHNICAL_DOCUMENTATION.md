# Smart Retail Billing System — Technical Documentation

**Program:** Hexavora Internship Program  
**Project Name:** Smart Retail Billing System  
**Architecture:** Full-Stack Web Application (HTML5/CSS3/Vanilla JS + Node.js/Express + MySQL)

---

## 1. Problem Statement

Small and mid-sized retail shops, mini-marts, and supermarkets often rely on manual paper bills, disconnected spreadsheets, or legacy offline POS terminals. This causes slow checkout queues, frequent pricing or tax calculation mistakes, unmonitored stock-outs, lack of employee accountability, and zero visibility into daily store performance.

---

## 2. Project Objectives

- Build an integrated, browser-accessible retail management platform combining POS billing, inventory tracking, employee administration, and audit monitoring.
- Enforce role-based access control (`admin` vs. `cashier`) backed by `bcrypt` password hashing and JWT authentication.
- Guarantee accurate billing calculations and stock deductions using MySQL ACID transactions with row-level locking (`SELECT ... FOR UPDATE`).
- Compute live dashboard metrics directly from database records rather than static placeholders.
- Provide transparent retail analytics that strictly separate deterministic SQL calculations from optional LLM-generated recommendations.

---

## 3. Need for the System

Retail operations require tight synchronization between the checkout counter and the stockroom:
- Every completed sale must immediately deduct inventory so cashiers never sell unavailable stock.
- Historical invoices must remain immutable even when product prices or tax rates change later.
- Administrators need real-time visibility into low-stock items, staff logins, unauthorized access attempts, and daily revenue trends.

---

## 4. Existing System and Proposed Solution

| Aspect | Existing / Manual System | Proposed Smart Retail Billing System |
| :--- | :--- | :--- |
| **Billing & Invoicing** | Manual calculation or standalone billing | Barcode/name lookup, per-product tax, promotional discounts, server-verified totals, printable tax invoices |
| **Inventory Control** | Periodic manual stock counts | Automated stock deduction on sale, low-stock & out-of-stock alerts, full `inventory_logs` ledger |
| **Access Security** | Shared login or no user tracking | Individual `users` & `employees` accounts, `bcrypt` hashing, JWT sessions, RBAC, `audit_logs` |
| **Business Visibility** | End-of-month manual tallying | Real-time KPIs, 7-day revenue trend, best-sellers, and rule-based + AI insights |

---

## 5. Unique Features

1. **Snapshot-Preserving Invoices:** `sale_items` stores `product_name`, `barcode`, `unit_price`, and `tax_rate` at checkout time so future price edits never alter historical bills.
2. **Concurrency-Safe Checkout:** `backend/src/services/salesService.js` locks selected `products` rows with `FOR UPDATE` inside a MySQL transaction to prevent race-condition overselling.
3. **Server-Authoritative Totals:** The backend ignores client-submitted totals and recomputes subtotal, promotional discount (`none` / `percent` / `fixed`), and per-product tax from authoritative MySQL prices.
4. **Transparent AI Architecture:** `insights.html` and `insightsService.js` explicitly label deterministic MySQL aggregations (`SQL Rule-Based`) separately from Gemini API recommendations (`AI-Generated`).
5. **Immutable Security Trail:** Failed logins, logouts, role-violation blocks (`403 Forbidden`), sales, product updates, and employee changes are logged in `audit_logs`.

---

## 6. Technology Stack

- **Frontend:** HTML5, CSS3 (`frontend/css/styles.css`), Modular Vanilla JavaScript (`frontend/js/*.js`)
- **Backend:** Node.js, Express.js (`backend/src/app.js`, `server.js`)
- **Database:** MySQL 8+ with `mysql2/promise` connection pooling (`backend/src/config/db.js`)
- **Security & Utilities:** `bcrypt` (password hashing), `jsonwebtoken` (JWT auth), `dotenv` (environment config), `cors`, `nodemon`
- **Optional AI Integration:** Google Gemini API (`gemini-2.5-flash` via REST `fetch` in `insightsService.js`)

---

## 7. System Architecture

```text
[Browser: HTML5 / CSS3 / Modular JS]
   │  fetch() + JSON + Authorization: Bearer <JWT>
   ▼
[Express REST API (backend/src/)]
   ├── middleware/authMiddleware.js  (JWT verification + RBAC + 403 audit logging)
   ├── controllers/*                 (Input validation + HTTP responses)
   ├── services/salesService.js      (ACID checkout transactions)
   ├── services/insightsService.js   (SQL analytics + optional Gemini API)
   └── utils/auditLogger.js          (Centralized security event writer)
   │  Parameterized SQL queries via mysql2 pool
   ▼
[MySQL Database: smart_retail_billing]
```

Express also serves `frontend/` as static files from the same origin, simplifying local setup and single-service cloud deployment.

---

## 8. Database Design

Defined in `database/schema.sql` across 9 normalized InnoDB tables:

1. **`users`** — Authentication credentials (`email` unique, `password_hash`, `role` ENUM `'admin' | 'cashier'`, `is_active`, `last_login_at`).
2. **`employees`** — Staff profile linked 1:1 to `users` (`employee_code` unique, `full_name`, `phone`, `position`, `hire_date`, `status`).
3. **`categories`** — Product category lookup (`name` unique, `description`).
4. **`products`** — Catalog & stock (`barcode` unique, `category_id` FK, `cost_price`, `selling_price`, `tax_rate`, `stock_qty`, `min_stock_threshold`, `status`). Profit margin is computed dynamically rather than stored redundantly.
5. **`customers`** — Optional retail customer records (`name`, `phone` unique).
6. **`sales`** — Invoice header (`invoice_number` unique, `customer_id` FK, `cashier_id` FK, `subtotal`, `discount_type`, `discount_value`, `discount_amount`, `tax_amount`, `total_amount`, `payment_method`, `status`).
7. **`sale_items`** — Invoice line items with price and tax snapshots (`sale_id` FK, `product_id` FK, `quantity`, `unit_price`, `tax_rate`, `tax_amount`, `line_total`).
8. **`inventory_logs`** — Stock movement ledger (`initial`, `restock`, `sale`, `adjustment`, `void_restore`) tracking `previous_stock` and `new_stock`.
9. **`audit_logs`** — Security and operational trail (`user_id`, `actor_email`, `action`, `entity_type`, `entity_id`, `details` JSON, `ip_address`, `status`).

---

## 9. API Communication

| Group | Method & Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /api/health` | Public | Verifies Express + MySQL connectivity |
| **Auth** | `POST /api/auth/login` | Public | Verifies credentials, returns JWT + user |
| **Auth** | `POST /api/auth/logout`, `GET /api/auth/me` | Authenticated | Logs out / returns verified current user |
| **Catalog** | `GET /api/categories` | Authenticated | Lists product categories |
| **Products** | `GET /api/products`, `GET /api/products/:id` | Authenticated | Search, filter, and inspect catalog items |
| **Products** | `POST /api/products`, `PUT /api/products/:id`, `DELETE /api/products/:id` | Admin | Create, update, or safely delete products |
| **Billing** | `POST /api/sales`, `GET /api/sales`, `GET /api/sales/:id` | Admin, Cashier | Transactional checkout & invoice retrieval |
| **Inventory** | `GET /api/inventory`, `GET /api/inventory/alerts` | Admin | Inventory ledger & low/out-of-stock alerts |
| **Dashboard** | `GET /api/dashboard/stats`, `/revenue`, `/best-sellers` | Admin | Live KPIs, 7-day trend, top products |
| **Employees** | `GET /api/employees`, `POST /api/employees`, `PUT /api/employees/:id` | Admin | Manage staff accounts and roles |
| **Audit** | `GET /api/audit-logs` | Admin | Filterable security & activity logs |
| **Insights** | `GET /api/insights/analytics`, `POST /api/insights/ai-recommendations` | Admin | SQL analytics & optional Gemini AI advice |

---

## 10. Application Workflow

1. **Sign In (`frontend/index.html`):** Employee submits email and password; backend validates `bcrypt` hash and returns a JWT. Admins route to `dashboard.html`; Cashiers route to `billing.html`.
2. **Billing Checkout (`billing.html` + `billing.js`):** Staff searches products by name or barcode, adds quantities up to available stock, applies optional customer details and promotional discounts, and clicks **Complete Checkout**.
3. **Database Transaction (`salesService.js`):** Backend locks product rows, verifies stock, calculates totals/taxes, creates the `INV-...` record, deducts stock, logs `inventory_logs`, and returns the finalized invoice for printing (`window.print()`).
4. **Administration:** Admins monitor live KPIs (`dashboard.html`), manage SKUs and thresholds (`inventory.html`), manage staff (`employees.html`), review security events (`audit.html`), and run analytics (`insights.html`).

---

## 11. AI Tools Used

- **Runtime AI Feature (Module 5):** Optional integration with Google's **Gemini API (`gemini-2.5-flash`)** inside `backend/src/services/insightsService.js` to convert aggregated, non-PII 30-day store metrics into structured restocking and promotion recommendations. When `GEMINI_API_KEY` is not set in `backend/.env`, the system explicitly reports that AI is unconfigured and continues serving deterministic SQL analytics.
- **Development Assistance:** Built step-by-step with AI technical mentorship across architecture, SQL schema design, REST API implementation, frontend modularization, and debugging.

---

## 12. Implementation and Testing

### Automated API Smoke Test (`backend/src/utils/smokeTest.js`)
Executed via `npm run test:api` against the running local Express server (`http://127.0.0.1:5000`) and MySQL 8+ (`smart_retail_billing`):

- **Result:** `13/13 passed`
- **Verified Behaviors:**
  1. `GET /api/health` returns `200` with `database: "connected"`
  2. Unauthenticated `/api/products` blocked with `401`
  3. Invalid password login rejected with `401`
  4. Admin & Cashier logins return valid JWTs and roles
  5. Cashier blocked from `/api/dashboard/stats` with `403 Forbidden`
  6. Admin dashboard stats, categories, and products load from MySQL
  7. Admin Product `POST` → `PUT` → `DELETE` round-trip succeeds and cleans up
  8. Empty cart checkout rejected with `400`
  9. Smart Insights SQL analytics, Employees list, and Audit Logs endpoints return `200`

### Browser End-to-End Verification
- Verified Admin and Cashier login flows, Cashier RBAC redirection, live Product Inventory CRUD, Billing checkout stock deduction, and Smart Insights unconfigured-key fallback.

---

## 13. Real-World Applications

- **Neighborhood Supermarkets & Mini-Marts:** Barcode-assisted billing, per-item GST/VAT support, and instant low-stock alerts.
- **Pharmacies & Specialty Stores:** Role separation between store owners (`admin`) and counter staff (`cashier`) with audit accountability.
- **Multi-Shift Retail Counters:** Concurrency-safe transactions preventing two cashiers from overselling the last unit in stock.

---

## 14. Future Scope

- Hardware barcode scanner & thermal receipt printer (ESC/POS) integration.
- Invoice void/refund workflow utilizing the `voided` sale status and `void_restore` inventory log type already prepared in `database/schema.sql`.
- Multi-branch store support with branch-level inventory transfers.
- Supplier purchase orders linked directly to low-stock reorder suggestions.
- Automated daily backup and CSV/PDF report exports.

---

## 15. Conclusion

The **Smart Retail Billing System** delivers a complete, normalized, and modular full-stack retail platform. By combining MySQL ACID transactions, `bcrypt` + JWT security, role-based access control, audit logging, live analytics, and transparent AI integration, the system solves real operational challenges faced by retail businesses while maintaining clean, maintainable engineering standards.
