const crypto = require("crypto");
const { pool } = require("../config/db");
const { logAudit } = require("../utils/auditLogger");

function round2(num) {
  return Number((Math.round((Number(num) + Number.EPSILON) * 100) / 100).toFixed(2));
}

function generateInvoiceNumber() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `INV-${y}${m}${d}-${suffix}`;
}

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Executes a complete retail checkout inside a MySQL ACID transaction.
 * - Locks selected product rows (FOR UPDATE) to prevent race conditions.
 * - Recomputes all prices, discounts, and per-product taxes on the server.
 * - Deducts stock and writes sale, sale_items, inventory_logs, and audit_logs.
 */
async function createSaleTransaction({
  cashierUser,
  customerName,
  customerPhone,
  items,
  discountType = "none",
  discountValue = 0,
  paymentMethod = "cash",
  ipAddress = null
}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError(400, "Cart cannot be empty.");
  }

  const allowedDiscounts = ["none", "percent", "fixed"];
  if (!allowedDiscounts.includes(discountType)) {
    throw createHttpError(400, "Invalid discount type.");
  }

  const allowedPayments = ["cash", "card", "upi", "other"];
  if (!allowedPayments.includes(paymentMethod)) {
    throw createHttpError(400, "Invalid payment method.");
  }

  const numericDiscountVal = Number(discountValue) || 0;
  if (numericDiscountVal < 0) {
    throw createHttpError(400, "Discount value cannot be negative.");
  }
  if (discountType === "percent" && numericDiscountVal > 100) {
    throw createHttpError(400, "Percentage discount cannot exceed 100%.");
  }

  // Merge duplicate productIds in payload cleanly
  const qtyByProductId = new Map();
  for (const item of items) {
    const productId = Number(item.productId);
    const quantity = Number(item.quantity);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw createHttpError(400, "Invalid product ID in cart.");
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw createHttpError(400, "Item quantity must be a positive whole number.");
    }
    qtyByProductId.set(productId, (qtyByProductId.get(productId) || 0) + quantity);
  }

  const productIds = Array.from(qtyByProductId.keys());
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Lock product rows to ensure reliable concurrent stock validation
    const placeholders = productIds.map(() => "?").join(", ");
    const [lockedProducts] = await connection.query(
      `SELECT id, name, barcode, selling_price, tax_rate, stock_qty, status
       FROM products
       WHERE id IN (${placeholders})
       FOR UPDATE`,
      productIds
    );

    const productMap = new Map(lockedProducts.map((p) => [p.id, p]));

    for (const productId of productIds) {
      const product = productMap.get(productId);
      if (!product) {
        throw createHttpError(404, `Product ID ${productId} not found.`);
      }
      if (product.status !== "active") {
        throw createHttpError(400, `"${product.name}" is inactive and cannot be sold.`);
      }
      const requestedQty = qtyByProductId.get(productId);
      if (product.stock_qty < requestedQty) {
        throw createHttpError(
          409,
          `Insufficient stock for "${product.name}". Available: ${product.stock_qty}, Requested: ${requestedQty}.`
        );
      }
    }

    // 2. Compute subtotal from authoritative database prices
    let subtotal = 0;
    const rawLines = productIds.map((productId) => {
      const product = productMap.get(productId);
      const quantity = qtyByProductId.get(productId);
      const unitPrice = round2(product.selling_price);
      const lineSubtotal = round2(unitPrice * quantity);
      subtotal = round2(subtotal + lineSubtotal);
      return {
        product,
        quantity,
        unitPrice,
        lineSubtotal,
        taxRate: round2(product.tax_rate)
      };
    });

    // 3. Compute promotional discount (clamped to [0, subtotal])
    let discountAmount = 0;
    if (discountType === "percent") {
      discountAmount = round2((subtotal * numericDiscountVal) / 100);
    } else if (discountType === "fixed") {
      discountAmount = round2(Math.min(numericDiscountVal, subtotal));
    }

    // 4. Compute per-product tax on discounted line amounts
    const discountRatio = subtotal > 0 ? discountAmount / subtotal : 0;
    let totalTax = 0;
    const finalizedLines = rawLines.map((line) => {
      const discountedBase = line.lineSubtotal * (1 - discountRatio);
      const itemTax = round2(discountedBase * (line.taxRate / 100));
      const lineTotal = round2(discountedBase + itemTax);
      totalTax = round2(totalTax + itemTax);
      return {
        ...line,
        itemTax,
        lineTotal
      };
    });

    const totalAmount = round2(subtotal - discountAmount + totalTax);

    // 5. Resolve optional customer record by phone
    let customerId = null;
    const cleanPhone = String(customerPhone || "").trim();
    const cleanName = String(customerName || "").trim();

    if (cleanPhone) {
      const [existingCustomers] = await connection.query(
        "SELECT id, name FROM customers WHERE phone = ? LIMIT 1",
        [cleanPhone]
      );
      if (existingCustomers.length > 0) {
        customerId = existingCustomers[0].id;
        if (cleanName && cleanName !== existingCustomers[0].name) {
          await connection.query("UPDATE customers SET name = ? WHERE id = ?", [
            cleanName,
            customerId
          ]);
        }
      } else {
        const [customerInsert] = await connection.query(
          "INSERT INTO customers (name, phone) VALUES (?, ?)",
          [cleanName || "Retail Customer", cleanPhone]
        );
        customerId = customerInsert.insertId;
      }
    }

    // 6. Insert sale header
    const invoiceNumber = generateInvoiceNumber();
    const [saleInsert] = await connection.query(
      `INSERT INTO sales
        (invoice_number, customer_id, cashier_id, subtotal, discount_type,
         discount_value, discount_amount, tax_amount, total_amount, payment_method, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')`,
      [
        invoiceNumber,
        customerId,
        cashierUser.id,
        subtotal,
        discountType,
        numericDiscountVal,
        discountAmount,
        totalTax,
        totalAmount,
        paymentMethod
      ]
    );

    const saleId = saleInsert.insertId;

    // 7. Insert sale items, deduct product stock, and write inventory_logs
    for (const line of finalizedLines) {
      await connection.query(
        `INSERT INTO sale_items
          (sale_id, product_id, product_name, barcode, quantity, unit_price, tax_rate, tax_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          saleId,
          line.product.id,
          line.product.name,
          line.product.barcode,
          line.quantity,
          line.unitPrice,
          line.taxRate,
          line.itemTax,
          line.lineTotal
        ]
      );

      const previousStock = line.product.stock_qty;
      const newStock = previousStock - line.quantity;

      await connection.query("UPDATE products SET stock_qty = ? WHERE id = ?", [
        newStock,
        line.product.id
      ]);

      await connection.query(
        `INSERT INTO inventory_logs
          (product_id, user_id, change_type, quantity_change, previous_stock, new_stock, reference_id, note)
         VALUES (?, ?, 'sale', ?, ?, ?, ?, ?)`,
        [
          line.product.id,
          cashierUser.id,
          -line.quantity,
          previousStock,
          newStock,
          invoiceNumber,
          `Sold via invoice ${invoiceNumber}`
        ]
      );
    }

    await connection.commit();

    // 8. Record audit log after commit
    await logAudit({
      userId: cashierUser.id,
      actorEmail: cashierUser.email,
      action: "SALE_CREATED",
      entityType: "sale",
      entityId: saleId,
      details: {
        invoiceNumber,
        totalAmount,
        itemCount: finalizedLines.length,
        paymentMethod
      },
      ipAddress,
      status: "success"
    });

    return {
      id: saleId,
      invoice_number: invoiceNumber,
      customer_name: cleanName || "Walk-in Customer",
      customer_phone: cleanPhone || null,
      cashier_name: cashierUser.fullName,
      subtotal,
      discount_type: discountType,
      discount_value: numericDiscountVal,
      discount_amount: discountAmount,
      tax_amount: totalTax,
      total_amount: totalAmount,
      payment_method: paymentMethod,
      created_at: new Date().toISOString(),
      items: finalizedLines.map((l) => ({
        product_id: l.product.id,
        product_name: l.product.name,
        barcode: l.product.barcode,
        quantity: l.quantity,
        unit_price: l.unitPrice,
        tax_rate: l.taxRate,
        tax_amount: l.itemTax,
        line_total: l.lineTotal
      }))
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = {
  createSaleTransaction
};
