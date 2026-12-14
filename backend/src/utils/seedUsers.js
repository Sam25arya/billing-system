/**
 * Idempotent User & Employee Seeder (Phase 6)
 * Creates one Admin and one Cashier account with bcrypt-hashed passwords.
 * Run with: npm run seed:users
 */

const bcrypt = require("bcrypt");
const { pool } = require("../config/db");

const SEED_ACCOUNTS = [
  {
    email: "admin@smartretail.com",
    password: "Admin@123",
    role: "admin",
    employeeCode: "EMP-001",
    fullName: "Store Administrator",
    phone: "9000000001",
    position: "Store Manager"
  },
  {
    email: "cashier@smartretail.com",
    password: "Cashier@123",
    role: "cashier",
    employeeCode: "EMP-002",
    fullName: "Front Desk Cashier",
    phone: "9000000002",
    position: "Cashier"
  }
];

async function seedUsers() {
  const connection = await pool.getConnection();
  try {
    for (const account of SEED_ACCOUNTS) {
      const [existing] = await connection.query(
        "SELECT id FROM users WHERE email = ? LIMIT 1",
        [account.email]
      );

      if (existing.length > 0) {
        console.log(`Skipped (already exists): ${account.email}`);
        continue;
      }

      const passwordHash = await bcrypt.hash(account.password, 10);

      await connection.beginTransaction();
      try {
        const [userResult] = await connection.query(
          `INSERT INTO users (email, password_hash, role, is_active)
           VALUES (?, ?, ?, 1)`,
          [account.email, passwordHash, account.role]
        );

        await connection.query(
          `INSERT INTO employees (user_id, employee_code, full_name, phone, position, hire_date, status)
           VALUES (?, ?, ?, ?, ?, CURDATE(), 'active')`,
          [
            userResult.insertId,
            account.employeeCode,
            account.fullName,
            account.phone,
            account.position
          ]
        );

        await connection.commit();
        console.log(`Seeded ${account.role}: ${account.email}`);
      } catch (err) {
        await connection.rollback();
        throw err;
      }
    }
  } finally {
    connection.release();
    await pool.end();
  }
}

seedUsers()
  .then(() => {
    console.log("User seeding finished.");
    process.exit(0);
  })
  .catch((err) => {
    console.error("User seeding failed:", err.message);
    process.exit(1);
  });
