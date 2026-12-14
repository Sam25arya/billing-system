const { pool } = require("../config/db");

/**
 * GET /api/audit-logs (Admin only)
 * Supports ?search=, ?status= (success|failure), ?actionPrefix= (AUTH|SALE|PRODUCT|EMPLOYEE), ?limit=
 */
async function listAuditLogs(req, res, next) {
  try {
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();
    const actionPrefix = String(req.query.actionPrefix || "").trim().toUpperCase();
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 250);

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push("(actor_email LIKE ? OR action LIKE ? OR entity_type LIKE ?)");
      const likeTerm = `%${search}%`;
      params.push(likeTerm, likeTerm, likeTerm);
    }

    if (status === "success" || status === "failure") {
      conditions.push("status = ?");
      params.push(status);
    }

    if (["AUTH", "SALE", "PRODUCT", "EMPLOYEE", "UNAUTHORIZED"].includes(actionPrefix)) {
      conditions.push("action LIKE ?");
      params.push(`${actionPrefix}%`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [logs] = await pool.query(
      `SELECT id, user_id, actor_email, action, entity_type, entity_id,
              details, ip_address, status, created_at
       FROM audit_logs
       ${whereClause}
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
      [...params, limit]
    );

    const [[summary]] = await pool.query(
      `SELECT
         COUNT(*) AS total_events,
         SUM(CASE WHEN action = 'AUTH_LOGIN_SUCCESS' THEN 1 ELSE 0 END) AS login_success,
         SUM(CASE WHEN status = 'failure' THEN 1 ELSE 0 END) AS auth_failures,
         SUM(CASE WHEN action LIKE 'SALE_%' OR action LIKE 'PRODUCT_%' THEN 1 ELSE 0 END) AS critical_changes
       FROM audit_logs`
    );

    return res.status(200).json({
      success: true,
      count: logs.length,
      summary: {
        totalEvents: Number(summary.total_events) || 0,
        loginSuccess: Number(summary.login_success) || 0,
        authFailures: Number(summary.auth_failures) || 0,
        criticalChanges: Number(summary.critical_changes) || 0
      },
      logs
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listAuditLogs
};
