const path = require("path");
const express = require("express");
const cors = require("cors");
const { pool } = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const productRoutes = require("./routes/productRoutes");
const salesRoutes = require("./routes/salesRoutes");
const inventoryRoutes = require("./routes/inventoryRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const employeeRoutes = require("./routes/employeeRoutes");
const auditRoutes = require("./routes/auditRoutes");
const insightsRoutes = require("./routes/insightsRoutes");
const { listCategories } = require("./controllers/productController");
const { requireAuth } = require("./middleware/authMiddleware");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");

const app = express();

// 1. Core Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 2. Health Check Endpoint (verifies both Express and MySQL connectivity)
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1 AS ok");
    return res.status(200).json({
      success: true,
      status: "ok",
      database: "connected",
      service: "Smart Retail Billing System API",
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return res.status(503).json({
      success: false,
      status: "error",
      database: "disconnected",
      message: err.message
    });
  }
});

// 3. API Routes
app.use("/api/auth", authRoutes);
app.get("/api/categories", requireAuth, listCategories);
app.use("/api/products", productRoutes);
app.use("/api/sales", salesRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/audit-logs", auditRoutes);
app.use("/api/insights", insightsRoutes);

// 4. Serve Frontend Static Files
const frontendDir = path.resolve(__dirname, "../../frontend");
app.use(express.static(frontendDir));

// 5. API 404 & Global Error Handling
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
