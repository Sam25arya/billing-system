const { pool } = require("../config/db");

/**
 * Extracts client IP address safely from Express request.
 */
function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim().slice(0, 45);
  }
  return (req.ip || req.socket?.remoteAddress || "unknown").slice(0, 45);
}

/**
 * Writes a security or operational event to the audit_logs table.
 * Uses parameterized queries to prevent SQL injection.
 */
async function logAudit({
  userId = null,
  actorEmail = null,
  action,
  entityType = null,
  entityId = null,
  details = null,
  ipAddress = null,
  status = "success"
}) {
  try {
    const serializedDetails = details ? JSON.stringify(details) : null;
    await pool.query(
      `INSERT INTO audit_logs
        (user_id, actor_email, action, entity_type, entity_id, details, ip_address, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        actorEmail,
        action,
        entityType,
        entityId ? String(entityId) : null,
        serializedDetails,
        ipAddress,
        status
      ]
    );
  } catch (err) {
    console.error("Audit log insert failed:", err.message);
  }
}

module.exports = {
  getClientIp,
  logAudit
};
