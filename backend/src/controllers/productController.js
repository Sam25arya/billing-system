const { pool } = require("../config/db");
const { getClientIp, logAudit } = require("../utils/auditLogger");

/**
 * Helper: attaches computed profit fields and stock status
 * without storing redundant derived data in MySQL.
 */
function enrichProduct(row) {
  const cost = Number(row.cost_price) || 0;
  const selling = Number(row.selling_price) || 0;
  const profit = Number((selling - cost).toFixed(2));
  const marginPct = selling > 0 ? Number(((profit / selling) * 100).toFixed(2)) : 0;

  let stockStatus = "in_stock";
  if (row.stock_qty <= 0) {
    stockStatus = "out_of_stock";
  } else if (row.stock_qty <= row.min_stock_threshold) {
    stockStatus = "low_stock";
  }

  return {
    ...row,
    profit_amount: profit,
    profit_margin_pct: marginPct,
    stock_status: stockStatus
  };
}

function validateProductPayload(body) {
  const name = String(body?.name || "").trim();
  const barcode = String(body?.barcode || "").trim();
  const categoryId = Number(body?.categoryId);
  const costPrice = Number(body?.costPrice);
  const sellingPrice = Number(body?.sellingPrice);
  const taxRate = Number(body?.taxRate ?? 0);
  const stockQty = Number(body?.stockQty ?? 0);
  const minStockThreshold = Number(body?.minStockThreshold ?? 10);
  const status = body?.status === "inactive" ? "inactive" : "active";

  if (!name || name.length > 150) {
    return { error: "Product name is required (max 150 characters)." };
  }
  if (!barcode || barcode.length > 64) {
    return { error: "Unique barcode is required (max 64 characters)." };
  }
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return { error: "Please select a valid category." };
  }
  if (Number.isNaN(costPrice) || costPrice < 0) {
    return { error: "Cost price must be 0 or greater." };
  }
  if (Number.isNaN(sellingPrice) || sellingPrice < 0) {
    return { error: "Selling price must be 0 or greater." };
  }
  if (Number.isNaN(taxRate) || taxRate < 0 || taxRate > 100) {
    return { error: "Tax rate must be between 0 and 100." };
  }
  if (!Number.isInteger(stockQty) || stockQty < 0) {
    return { error: "Stock quantity must be a non-negative whole number." };
  }
  if (!Number.isInteger(minStockThreshold) || minStockThreshold < 0) {
    return { error: "Minimum stock threshold must be a non-negative whole number." };
  }

  return {
    data: {
      name,
      barcode,
      categoryId,
      costPrice: Number(costPrice.toFixed(2)),
      sellingPrice: Number(sellingPrice.toFixed(2)),
      taxRate: Number(taxRate.toFixed(2)),
      stockQty,
      minStockThreshold,
      status
    }
  };
}

/**
 * GET /api/products
 * Supports ?search= (name or barcode), ?categoryId=, ?stockStatus=, ?activeOnly=true
 */
async function listProducts(req, res, next) {
  try {
    const search = String(req.query.search || "").trim();
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const stockStatus = String(req.query.stockStatus || "").trim();
    const activeOnly = req.query.activeOnly === "true";

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push("(p.name LIKE ? OR p.barcode LIKE ?)");
      const likeTerm = `%${search}%`;
      params.push(likeTerm, likeTerm);
    }

    if (categoryId && Number.isInteger(categoryId)) {
      conditions.push("p.category_id = ?");
      params.push(categoryId);
    }

    if (activeOnly) {
      conditions.push("p.status = 'active'");
    }

    if (stockStatus === "out_of_stock") {
      conditions.push("p.stock_qty <= 0");
    } else if (stockStatus === "low_stock") {
      conditions.push("p.stock_qty > 0 AND p.stock_qty <= p.min_stock_threshold");
    } else if (stockStatus === "in_stock") {
      conditions.push("p.stock_qty > p.min_stock_threshold");
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [rows] = await pool.query(
      `SELECT p.id, p.name, p.barcode, p.category_id, c.name AS category_name,
              p.cost_price, p.selling_price, p.tax_rate,
              p.stock_qty, p.min_stock_threshold, p.status,
              p.created_at, p.updated_at
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       ${whereClause}
       ORDER BY p.name ASC`,
      params
    );

    return res.status(200).json({
      success: true,
      count: rows.length,
      products: rows.map(enrichProduct)
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/products/:id
 */
async function getProductById(req, res, next) {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID."
      });
    }

    const [rows] = await pool.query(
      `SELECT p.id, p.name, p.barcode, p.category_id, c.name AS category_name,
              p.cost_price, p.selling_price, p.tax_rate,
              p.stock_qty, p.min_stock_threshold, p.status,
              p.created_at, p.updated_at
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?
       LIMIT 1`,
      [productId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Product not found."
      });
    }

    return res.status(200).json({
      success: true,
      product: enrichProduct(rows[0])
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/products (Admin only)
 */
async function createProduct(req, res, next) {
  const { data, error } = validateProductPayload(req.body);
  if (error) {
    return res.status(400).json({ success: false, message: error });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [dup] = await connection.query(
      "SELECT id FROM products WHERE barcode = ? LIMIT 1",
      [data.barcode]
    );
    if (dup.length > 0) {
      await connection.rollback();
      return res.status(409).json({
        success: false,
        message: `A product with barcode "${data.barcode}" already exists.`
      });
    }

    const [insertRes] = await connection.query(
      `INSERT INTO products
        (name, barcode, category_id, cost_price, selling_price, tax_rate, stock_qty, min_stock_threshold, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name,
        data.barcode,
        data.categoryId,
        data.costPrice,
        data.sellingPrice,
        data.taxRate,
        data.stockQty,
        data.minStockThreshold,
        data.status
      ]
    );

    const newProductId = insertRes.insertId;

    if (data.stockQty > 0) {
      await connection.query(
        `INSERT INTO inventory_logs
          (product_id, user_id, change_type, quantity_change, previous_stock, new_stock, note)
         VALUES (?, ?, 'initial', ?, 0, ?, 'Initial product stock')`,
        [newProductId, req.user.id, data.stockQty, data.stockQty]
      );
    }

    await connection.commit();

    await logAudit({
      userId: req.user.id,
      actorEmail: req.user.email,
      action: "PRODUCT_CREATED",
      entityType: "product",
      entityId: newProductId,
      details: { name: data.name, barcode: data.barcode, stockQty: data.stockQty },
      ipAddress: getClientIp(req),
      status: "success"
    });

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       WHERE p.id = ? LIMIT 1`,
      [newProductId]
    );

    return res.status(201).json({
      success: true,
      message: "Product created successfully.",
      product: enrichProduct(rows[0])
    });
  } catch (err) {
    await connection.rollback();
    return next(err);
  } finally {
    connection.release();
  }
}

/**
 * PUT /api/products/:id (Admin only)
 */
async function updateProduct(req, res, next) {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ success: false, message: "Invalid product ID." });
  }

  const { data, error } = validateProductPayload(req.body);
  if (error) {
    return res.status(400).json({ success: false, message: error });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [existingRows] = await connection.query(
      "SELECT * FROM products WHERE id = ? FOR UPDATE",
      [productId]
    );
    if (existingRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Product not found." });
    }
    const existing = existingRows[0];

    const [dup] = await connection.query(
      "SELECT id FROM products WHERE barcode = ? AND id <> ? LIMIT 1",
      [data.barcode, productId]
    );
    if (dup.length > 0) {
      await connection.rollback();
      return res.status(409).json({
        success: false,
        message: `Another product already uses barcode "${data.barcode}".`
      });
    }

    await connection.query(
      `UPDATE products
       SET name = ?, barcode = ?, category_id = ?, cost_price = ?, selling_price = ?,
           tax_rate = ?, stock_qty = ?, min_stock_threshold = ?, status = ?
       WHERE id = ?`,
      [
        data.name,
        data.barcode,
        data.categoryId,
        data.costPrice,
        data.sellingPrice,
        data.taxRate,
        data.stockQty,
        data.minStockThreshold,
        data.status,
        productId
      ]
    );

    if (data.stockQty !== existing.stock_qty) {
      const delta = data.stockQty - existing.stock_qty;
      const changeType = delta > 0 ? "restock" : "adjustment";
      await connection.query(
        `INSERT INTO inventory_logs
          (product_id, user_id, change_type, quantity_change, previous_stock, new_stock, note)
         VALUES (?, ?, ?, ?, ?, ?, 'Manual inventory update')`,
        [productId, req.user.id, changeType, delta, existing.stock_qty, data.stockQty]
      );
    }

    await connection.commit();

    await logAudit({
      userId: req.user.id,
      actorEmail: req.user.email,
      action: "PRODUCT_UPDATED",
      entityType: "product",
      entityId: productId,
      details: {
        name: data.name,
        previousStock: existing.stock_qty,
        newStock: data.stockQty,
        sellingPrice: data.sellingPrice
      },
      ipAddress: getClientIp(req),
      status: "success"
    });

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       WHERE p.id = ? LIMIT 1`,
      [productId]
    );

    return res.status(200).json({
      success: true,
      message: "Product updated successfully.",
      product: enrichProduct(rows[0])
    });
  } catch (err) {
    await connection.rollback();
    return next(err);
  } finally {
    connection.release();
  }
}

/**
 * DELETE /api/products/:id (Admin only)
 */
async function deleteProduct(req, res, next) {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ success: false, message: "Invalid product ID." });
  }

  try {
    const [existing] = await pool.query(
      "SELECT id, name, barcode FROM products WHERE id = ? LIMIT 1",
      [productId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    await pool.query("DELETE FROM products WHERE id = ?", [productId]);

    await logAudit({
      userId: req.user.id,
      actorEmail: req.user.email,
      action: "PRODUCT_DELETED",
      entityType: "product",
      entityId: productId,
      details: { name: existing[0].name, barcode: existing[0].barcode },
      ipAddress: getClientIp(req),
      status: "success"
    });

    return res.status(200).json({
      success: true,
      message: `Deleted "${existing[0].name}".`
    });
  } catch (err) {
    if (err.code === "ER_ROW_IS_REFERENCED_2") {
      return res.status(409).json({
        success: false,
        message: "Cannot delete a product with existing sales invoices. Mark it Inactive instead."
      });
    }
    return next(err);
  }
}

/**
 * GET /api/categories
 */
async function listCategories(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT id, name, description FROM categories ORDER BY name ASC"
    );
    return res.status(200).json({
      success: true,
      categories: rows
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  enrichProduct,
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  listCategories
};
