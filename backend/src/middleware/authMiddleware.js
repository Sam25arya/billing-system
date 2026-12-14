const jwt = require("jsonwebtoken");
const config = require("../config/env");
const { pool } = require("../config/db");
const { getClientIp, logAudit } = require("../utils/auditLogger");

/**
 * Verifies the Bearer JWT token and loads the current active user from MySQL.
 */
async function requireAuth(req, res, next) {
  try {
    if (!config.jwt.secret) {
      return res.status(500).json({
        success: false,
        message: "Server authentication is not configured (missing JWT_SECRET)."
      });
    }

    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Missing Bearer token."
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Empty token."
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, config.jwt.secret);
    } catch (err) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired session token."
      });
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.email, u.role, u.is_active,
              e.full_name, e.employee_code, e.position, e.status AS employee_status
       FROM users u
       LEFT JOIN employees e ON e.user_id = u.id
       WHERE u.id = ?
       LIMIT 1`,
      [decoded.userId]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "User account no longer exists."
      });
    }

    const user = rows[0];
    if (!user.is_active || user.employee_status === "inactive") {
      return res.status(403).json({
        success: false,
        message: "Your account has been deactivated. Contact an administrator."
      });
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.full_name || user.email,
      employeeCode: user.employee_code || null,
      position: user.position || user.role
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Role-Based Access Control middleware factory.
 * Example: requireRole("admin") blocks cashiers with 403 and logs the attempt.
 */
function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required."
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      await logAudit({
        userId: req.user.id,
        actorEmail: req.user.email,
        action: "UNAUTHORIZED_ACCESS",
        entityType: "route",
        entityId: req.originalUrl,
        details: {
          requiredRoles: allowedRoles,
          actualRole: req.user.role,
          method: req.method
        },
        ipAddress: getClientIp(req),
        status: "failure"
      });

      return res.status(403).json({
        success: false,
        message: "Access denied. You do not have permission for this action."
      });
    }

    return next();
  };
}

module.exports = {
  requireAuth,
  requireRole
};
