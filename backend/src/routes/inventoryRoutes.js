const express = require("express");
const {
  getInventoryLedger,
  getInventoryAlerts
} = require("../controllers/inventoryController");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.get("/", getInventoryLedger);
router.get("/alerts", getInventoryAlerts);

module.exports = router;
