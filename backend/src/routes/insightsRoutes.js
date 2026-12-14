const express = require("express");
const {
  getAnalytics,
  createAiRecommendations
} = require("../controllers/insightsController");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.get("/analytics", getAnalytics);
router.post("/ai-recommendations", createAiRecommendations);

module.exports = router;
