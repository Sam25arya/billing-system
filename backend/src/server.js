const config = require("./config/env");
const { testDatabaseConnection } = require("./config/db");
const app = require("./app");

async function startServer() {
  try {
    await testDatabaseConnection();
  } catch (err) {
    console.error("MySQL startup connection failed:", err.message);
    console.error("Check DB_HOST, DB_USER, DB_PASSWORD, and DB_NAME in backend/.env");
  }

  app.listen(config.port, () => {
    console.log(`Smart Retail Billing Server running at http://localhost:${config.port}`);
    console.log(`Health check: http://localhost:${config.port}/api/health`);
  });
}

startServer();
