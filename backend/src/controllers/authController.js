const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const config = require("../config/env");
const { pool } = require("../config/db");
const { getClientIp, logAudit } = require("../utils/auditLogger");

/**
 * POST /api/auth/login
 * Validates credentials, verifies bcrypt password hash, issues JWT, and logs audit event.
 */
async function login(req, res, next) {
  try {
    if (!config.jwt.secret) {
      return res.status(500).json({
        success: false,
        message: "JWT_SECRET is not set in backend/.env"
      });
    }

    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const ipAddress = getClientIp(req);

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required."
      });
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.email, u.password_hash, u.role, u.is_active,
              e.full_name, e.employee_code, e.position, e.status AS employee_status
       FROM users u
       LEFT JOIN employees e ON e.user_id = u.id
       WHERE u.email = ?
       LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      await logAudit({
        actorEmail: email,
        action: "AUTH_LOGIN_FAILED",
        entityType: "user",
        details: { reason: "Account not found" },
        ipAddress,
        status: "failure"
      });
      return res.status(401).json({
        success: false,
        message: "Invalid email or password."
      });
    }

    const user = rows[0];
    const passwordMatches = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatches) {
      await logAudit({
        userId: user.id,
        actorEmail: user.email,
        action: "AUTH_LOGIN_FAILED",
        entityType: "user",
        entityId: user.id,
        details: { reason: "Incorrect password" },
        ipAddress,
        status: "failure"
      });
      return res.status(401).json({
        success: false,
        message: "Invalid email or password."
      });
    }

    if (!user.is_active || user.employee_status === "inactive") {
      await logAudit({
        userId: user.id,
        actorEmail: user.email,
        action: "AUTH_LOGIN_FAILED",
        entityType: "user",
        entityId: user.id,
        details: { reason: "Account inactive" },
        ipAddress,
        status: "failure"
      });
      return res.status(403).json({
        success: false,
        message: "Account is deactivated. Please contact your administrator."
      });
    }

    const token = jwt.sign(
      { userId: user.id, role: user.role },
      config.jwt.secret,
      { expiresIn: config.jwt.expiresIn }
    );

    await pool.query("UPDATE users SET last_login_at = NOW() WHERE id = ?", [user.id]);

    await logAudit({
      userId: user.id,
      actorEmail: user.email,
      action: "AUTH_LOGIN_SUCCESS",
      entityType: "user",
      entityId: user.id,
      details: { role: user.role },
      ipAddress,
      status: "success"
    });

    return res.status(200).json({
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        fullName: user.full_name || user.email,
        employeeCode: user.employee_code || null,
        position: user.position || user.role
      }
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/auth/logout
 * Records logout event in audit_logs (client discards JWT).
 */
async function logout(req, res, next) {
  try {
    await logAudit({
      userId: req.user.id,
      actorEmail: req.user.email,
      action: "AUTH_LOGOUT",
      entityType: "user",
      entityId: req.user.id,
      ipAddress: getClientIp(req),
      status: "success"
    });

    return res.status(200).json({
      success: true,
      message: "Logged out successfully."
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile from req.user.
 */
function me(req, res) {
  return res.status(200).json({
    success: true,
    user: req.user
  });
}

module.exports = {
  login,
  logout,
  me
};
