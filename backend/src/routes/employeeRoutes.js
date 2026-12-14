const express = require("express");
const {
  listEmployees,
  createEmployee,
  updateEmployee
} = require("../controllers/employeeController");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.get("/", listEmployees);
router.post("/", createEmployee);
router.put("/:id", updateEmployee);

module.exports = router;
