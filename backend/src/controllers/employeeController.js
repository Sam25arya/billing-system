const bcrypt = require("bcrypt");
const { pool } = require("../config/db");
const { getClientIp, logAudit } = require("../utils/auditLogger");

function validateEmployeePayload(body, isCreate = true) {
  const fullName = String(body?.fullName || "").trim();
  const employeeCode = String(body?.employeeCode || "").trim().toUpperCase();
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  const phone = String(body?.phone || "").trim();
  const position = String(body?.position || "").trim();
  const role = body?.role === "admin" ? "admin" : "cashier";
  const status = body?.status === "inactive" ? "inactive" : "active";

  if (!fullName || fullName.length > 120) {
    return { error: "Full name is required (max 120 characters)." };
  }
  if (!employeeCode || employeeCode.length > 30) {
    return { error: "Employee code is required (max 30 characters)." };
  }
  if (!email || !email.includes("@")) {
    return { error: "A valid login email is required." };
  }
  if (isCreate && password.length < 6) {
    return { error: "Initial password must be at least 6 characters." };
  }
  if (!isCreate && password && password.length < 6) {
    return { error: "New password must be at least 6 characters." };
  }
  if (!position) {
    return { error: "Job position is required." };
  }

  return {
    data: {
      fullName,
      employeeCode,
      email,
      password,
      phone: phone || null,
      position,
      role,
      status
    }
  };
}

/**
 * GET /api/employees (Admin only)
 */
async function listEmployees(req, res, next) {
  try {
    const search = String(req.query.search || "").trim();
    const role = String(req.query.role || "").trim();
    const status = String(req.query.status || "").trim();

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push("(e.full_name LIKE ? OR e.employee_code LIKE ? OR u.email LIKE ?)");
      const likeTerm = `%${search}%`;
      params.push(likeTerm, likeTerm, likeTerm);
    }
    if (role === "admin" || role === "cashier") {
      conditions.push("u.role = ?");
      params.push(role);
    }
    if (status === "active" || status === "inactive") {
      conditions.push("e.status = ?");
      params.push(status);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [rows] = await pool.query(
      `SELECT e.id, e.user_id, e.employee_code, e.full_name, u.email,
              e.phone, e.position, u.role, e.status, u.is_active,
              u.last_login_at, e.hire_date, e.created_at
       FROM employees e
       INNER JOIN users u ON u.id = e.user_id
       ${whereClause}
       ORDER BY e.created_at DESC, e.id DESC`,
      params
    );

    return res.status(200).json({
      success: true,
      count: rows.length,
      employees: rows
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/employees (Admin only)
 */
async function createEmployee(req, res, next) {
  const { data, error } = validateEmployeePayload(req.body, true);
  if (error) {
    return res.status(400).json({ success: false, message: error });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [dupEmail] = await connection.query(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [data.email]
    );
    if (dupEmail.length > 0) {
      await connection.rollback();
      return res.status(409).json({
        success: false,
        message: `Email "${data.email}" is already registered.`
      });
    }

    const [dupCode] = await connection.query(
      "SELECT id FROM employees WHERE employee_code = ? LIMIT 1",
      [data.employeeCode]
    );
    if (dupCode.length > 0) {
      await connection.rollback();
      return res.status(409).json({
        success: false,
        message: `Employee code "${data.employeeCode}" is already in use.`
      });
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const isActive = data.status === "active" ? 1 : 0;

    const [userInsert] = await connection.query(
      `INSERT INTO users (email, password_hash, role, is_active)
       VALUES (?, ?, ?, ?)`,
      [data.email, passwordHash, data.role, isActive]
    );

    const [empInsert] = await connection.query(
      `INSERT INTO employees (user_id, employee_code, full_name, phone, position, hire_date, status)
       VALUES (?, ?, ?, ?, ?, CURDATE(), ?)`,
      [userInsert.insertId, data.employeeCode, data.fullName, data.phone, data.position, data.status]
    );

    await connection.commit();

    await logAudit({
      userId: req.user.id,
      actorEmail: req.user.email,
      action: "EMPLOYEE_CREATED",
      entityType: "employee",
      entityId: empInsert.insertId,
      details: {
        employeeCode: data.employeeCode,
        email: data.email,
        role: data.role,
        status: data.status
      },
      ipAddress: getClientIp(req),
      status: "success"
    });

    return res.status(201).json({
      success: true,
      message: `Employee ${data.fullName} (${data.employeeCode}) added successfully.`
    });
  } catch (err) {
    await connection.rollback();
    return next(err);
  } finally {
    connection.release();
  }
}

/**
 * PUT /api/employees/:id (Admin only)
 */
async function updateEmployee(req, res, next) {
  const employeeId = Number(req.params.id);
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return res.status(400).json({ success: false, message: "Invalid employee ID." });
  }

  const { data, error } = validateEmployeePayload(req.body, false);
  if (error) {
    return res.status(400).json({ success: false, message: error });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [existingRows] = await connection.query(
      `SELECT e.id, e.user_id, e.employee_code, e.status, u.email, u.role
       FROM employees e
       INNER JOIN users u ON u.id = e.user_id
       WHERE e.id = ?
       FOR UPDATE`,
      [employeeId]
    );

    if (existingRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Employee not found." });
    }

    const existing = existingRows[0];

    if (
      existing.user_id === req.user.id &&
      (data.status === "inactive" || data.role !== "admin")
    ) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "You cannot deactivate or demote your own currently signed-in admin account."
      });
    }

    const [dupEmail] = await connection.query(
      "SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1",
      [data.email, existing.user_id]
    );
    if (dupEmail.length > 0) {
      await connection.rollback();
      return res.status(409).json({
        success: false,
        message: `Email "${data.email}" is already used by another employee.`
      });
    }

    const [dupCode] = await connection.query(
      "SELECT id FROM employees WHERE employee_code = ? AND id <> ? LIMIT 1",
      [data.employeeCode, employeeId]
    );
    if (dupCode.length > 0) {
      await connection.rollback();
      return res.status(409).json({
        success: false,
        message: `Employee code "${data.employeeCode}" is already used by another employee.`
      });
    }

    const isActive = data.status === "active" ? 1 : 0;

    if (data.password) {
      const newHash = await bcrypt.hash(data.password, 10);
      await connection.query(
        `UPDATE users SET email = ?, role = ?, is_active = ?, password_hash = ? WHERE id = ?`,
        [data.email, data.role, isActive, newHash, existing.user_id]
      );
    } else {
      await connection.query(
        `UPDATE users SET email = ?, role = ?, is_active = ? WHERE id = ?`,
        [data.email, data.role, isActive, existing.user_id]
      );
    }

    await connection.query(
      `UPDATE employees
       SET employee_code = ?, full_name = ?, phone = ?, position = ?, status = ?
       WHERE id = ?`,
      [data.employeeCode, data.fullName, data.phone, data.position, data.status, employeeId]
    );

    await connection.commit();

    await logAudit({
      userId: req.user.id,
      actorEmail: req.user.email,
      action: "EMPLOYEE_UPDATED",
      entityType: "employee",
      entityId: employeeId,
      details: {
        employeeCode: data.employeeCode,
        role: data.role,
        status: data.status,
        passwordReset: Boolean(data.password)
      },
      ipAddress: getClientIp(req),
      status: "success"
    });

    return res.status(200).json({
      success: true,
      message: `Employee ${data.fullName} updated successfully.`
    });
  } catch (err) {
    await connection.rollback();
    return next(err);
  } finally {
    connection.release();
  }
}

module.exports = {
  listEmployees,
  createEmployee,
  updateEmployee
};
