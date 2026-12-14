const express = require("express");
const {
  getDashboardStats,
  getRevenueTrend,
  getBestSellers,
  getTotalSalesSummary,
  getSalesPerformance
} = require("../controllers/dashboardController");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.get("/stats", getDashboardStats);
router.get("/revenue", getRevenueTrend);
router.get("/best-sellers", getBestSellers);
router.get("/total-sales-summary", getTotalSalesSummary);
router.get("/sales-performance", getSalesPerformance);

module.exports = router;
