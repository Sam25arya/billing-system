const mysql = require("mysql2/promise");
const config = require("./env");

/**
 * MySQL Connection Pool
 * A pool reuses open database connections across concurrent API requests
 * instead of opening and closing a new TCP connection for every query.
 */
const isLocalDb =
  config.db.host === "localhost" || config.db.host === "127.0.0.1";

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  decimalNumbers: true,
  // Required for local MySQL 8+ (caching_sha2_password) without TLS;
  // remote deployments should enable DB_SSL=true instead.
  allowPublicKeyRetrieval: !config.db.ssl && isLocalDb,
  ...(config.db.ssl
    ? { ssl: { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false" } }
    : {})
});

/**
 * Verifies database connectivity on server startup.
 */
async function testDatabaseConnection() {
  const connection = await pool.getConnection();
  try {
    await connection.query("SELECT 1 AS ok");
    console.log(`MySQL connected: ${config.db.database} (${config.db.host}:${config.db.port})`);
  } finally {
    connection.release();
  }
}

module.exports = {
  pool,
  testDatabaseConnection
};
