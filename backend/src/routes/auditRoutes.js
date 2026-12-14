const express = require("express");
const { listAuditLogs } = require("../controllers/auditController");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", requireAuth, requireRole("admin"), listAuditLogs);

module.exports = router;
