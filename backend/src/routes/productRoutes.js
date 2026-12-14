const express = require("express");
const {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct
} = require("../controllers/productController");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

const router = express.Router();

// Read routes available to both admin and cashier
router.get("/", requireAuth, listProducts);
router.get("/:id", requireAuth, getProductById);

// Write routes restricted to administrators
router.post("/", requireAuth, requireRole("admin"), createProduct);
router.put("/:id", requireAuth, requireRole("admin"), updateProduct);
router.delete("/:id", requireAuth, requireRole("admin"), deleteProduct);

module.exports = router;
