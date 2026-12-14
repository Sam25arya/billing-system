# Smart Retail Billing System

Enterprise-grade retail billing, inventory, employee, audit, and AI-assisted insights platform built with HTML5/CSS3/JavaScript, Node.js/Express, and MySQL.

## Project Structure

- `backend/` — Node.js + Express REST API, JWT authentication, MySQL integration
- `frontend/` — Plain HTML5, CSS3, and modular JavaScript UI
- `database/` — MySQL schema (`schema.sql`) and seed scripts (`seed.sql`)
- `docs/` — Complete technical documentation ([TECHNICAL_DOCUMENTATION.md](./docs/TECHNICAL_DOCUMENTATION.md))

## Quick Start (Local Setup)

1. **Create database & seed catalog** in MySQL 8+:
   - Run `database/schema.sql`
   - Run `database/seed.sql`
2. **Configure environment variables:**
   ```powershell
   cd backend
   npm install
   Copy-Item .env.example .env
   ```
   Update `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `JWT_SECRET` (plus optional `GEMINI_API_KEY`) in `backend/.env`.
3. **Seed starter users (`bcrypt` hashed):**
   ```powershell
   npm run seed:users
   ```
   - Admin: `admin@smartretail.com` / `Admin@123`
   - Cashier: `cashier@smartretail.com` / `Cashier@123`
4. **Start the application:**
   ```powershell
   npm run dev
   ```
   Open `http://localhost:5000` in your browser.
5. **Run API integration smoke tests** (while server is running):
   ```powershell
   npm run test:api
   ```

## Development Phases Completed

1. Reference analysis & requirement gathering
2. Project folder structure & database design
3. Frontend design & dashboard development
4. Backend setup & REST API development
5. MySQL database integration
6. Authentication & role-based access
7. Billing & checkout implementation
8. Inventory, employee & audit functionality
9. Smart AI insights
10. Testing, debugging & deployment readiness
11. Technical documentation & final demonstration

<img width="5604" height="6348" alt="sam25arya-billing-system-diagram" src="https://github.com/user-attachments/assets/400eb041-47dd-4760-b2e2-ad0eb5ab5ed5" />

