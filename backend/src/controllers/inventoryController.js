const { pool } = require("../config/db");
const { enrichProduct } = require("./productController");

/**
 * GET /api/inventory
 * Returns inventory ledger plus recent stock movement history.
 */
async function getInventoryLedger(req, res, next) {
  try {
    const [products] = await pool.query(
      `SELECT p.*, c.name AS category_name
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       ORDER BY p.stock_qty ASC, p.name ASC`
    );

    const [recentLogs] = await pool.query(
      `SELECT il.id, il.product_id, p.name AS product_name, il.change_type,
              il.quantity_change, il.previous_stock, il.new_stock,
              il.reference_id, il.note, il.created_at,
              COALESCE(e.full_name, u.email, 'System') AS performed_by
       FROM inventory_logs il
       INNER JOIN products p ON p.id = il.product_id
       LEFT JOIN users u ON u.id = il.user_id
       LEFT JOIN employees e ON e.user_id = u.id
       ORDER BY il.created_at DESC, il.id DESC
       LIMIT 30`
    );

    return res.status(200).json({
      success: true,
      inventory: products.map(enrichProduct),
      recentMovements: recentLogs
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/inventory/alerts
 * Returns active products at or below minimum stock threshold.
 */
async function getInventoryAlerts(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT p.id, p.name, p.barcode, p.stock_qty, p.min_stock_threshold,
              c.name AS category_name
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       WHERE p.status = 'active' AND p.stock_qty <= p.min_stock_threshold
       ORDER BY p.stock_qty ASC, p.name ASC`
    );

    const alerts = rows.map((row) => ({
      ...row,
      severity: row.stock_qty <= 0 ? "out_of_stock" : "low_stock"
    }));

    return res.status(200).json({
      success: true,
      count: alerts.length,
      alerts
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getInventoryLedger,
  getInventoryAlerts
};
