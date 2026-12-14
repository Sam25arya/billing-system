const express = require("express");
const { createSale, listSales, getSaleById } = require("../controllers/salesController");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth);

router.post("/", requireRole("admin", "cashier"), createSale);
router.get("/", requireRole("admin", "cashier"), listSales);
router.get("/:id", requireRole("admin", "cashier"), getSaleById);

module.exports = router;
