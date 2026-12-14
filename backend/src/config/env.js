const path = require("path");
const dotenv = require("dotenv");

// Load environment variables from backend/.env into process.env
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const config = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  db: {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "smart_retail_billing",
    ssl: process.env.DB_SSL === "true"
  },
  jwt: {
    secret: process.env.JWT_SECRET || "",
    expiresIn: process.env.JWT_EXPIRES_IN || "8h"
  },
  geminiApiKey: process.env.GEMINI_API_KEY || ""
};

module.exports = config;
