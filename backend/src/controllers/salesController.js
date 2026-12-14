const { pool } = require("../config/db");
const { createSaleTransaction } = require("../services/salesService");
const { getClientIp } = require("../utils/auditLogger");

/**
 * POST /api/sales
 */
async function createSale(req, res, next) {
  try {
    const sale = await createSaleTransaction({
      cashierUser: req.user,
      customerName: req.body?.customerName,
      customerPhone: req.body?.customerPhone,
      items: req.body?.items,
      discountType: req.body?.discountType || "none",
      discountValue: req.body?.discountValue || 0,
      paymentMethod: req.body?.paymentMethod || "cash",
      ipAddress: getClientIp(req)
    });

    return res.status(201).json({
      success: true,
      message: `Invoice ${sale.invoice_number} completed successfully.`,
      sale
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/sales
 */
async function listSales(req, res, next) {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);

    const [rows] = await pool.query(
      `SELECT s.id, s.invoice_number, s.subtotal, s.discount_type, s.discount_amount,
              s.tax_amount, s.total_amount, s.payment_method, s.status, s.created_at,
              COALESCE(c.name, 'Walk-in Customer') AS customer_name,
              c.phone AS customer_phone,
              COALESCE(e.full_name, u.email) AS cashier_name
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       INNER JOIN users u ON u.id = s.cashier_id
       LEFT JOIN employees e ON e.user_id = u.id
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT ?`,
      [limit]
    );

    return res.status(200).json({
      success: true,
      count: rows.length,
      sales: rows
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/sales/:id
 */
async function getSaleById(req, res, next) {
  try {
    const saleId = Number(req.params.id);
    if (!Number.isInteger(saleId) || saleId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid sale ID."
      });
    }

    const [sales] = await pool.query(
      `SELECT s.id, s.invoice_number, s.subtotal, s.discount_type, s.discount_value,
              s.discount_amount, s.tax_amount, s.total_amount, s.payment_method,
              s.status, s.created_at,
              COALESCE(c.name, 'Walk-in Customer') AS customer_name,
              c.phone AS customer_phone,
              COALESCE(e.full_name, u.email) AS cashier_name
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       INNER JOIN users u ON u.id = s.cashier_id
       LEFT JOIN employees e ON e.user_id = u.id
       WHERE s.id = ?
       LIMIT 1`,
      [saleId]
    );

    if (sales.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Invoice not found."
      });
    }

    const [items] = await pool.query(
      `SELECT id, product_id, product_name, barcode, quantity,
              unit_price, tax_rate, tax_amount, line_total
       FROM sale_items
       WHERE sale_id = ?
       ORDER BY id ASC`,
      [saleId]
    );

    return res.status(200).json({
      success: true,
      sale: {
        ...sales[0],
        items
      }
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createSale,
  listSales,
  getSaleById
};
