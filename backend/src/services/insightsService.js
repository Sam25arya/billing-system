const config = require("../config/env");
const { pool } = require("../config/db");

/**
 * Deterministic SQL Rule-Based Retail Analytics
 * Strictly separated from LLM-generated AI insights.
 */
async function getRuleBasedAnalytics() {
  // 1. Rule: Low-stock and out-of-stock active products
  const [reorderRows] = await pool.query(
    `SELECT p.id, p.name, p.barcode, c.name AS category_name,
            p.stock_qty, p.min_stock_threshold
     FROM products p
     INNER JOIN categories c ON c.id = p.category_id
     WHERE p.status = 'active' AND p.stock_qty <= p.min_stock_threshold
     ORDER BY p.stock_qty ASC, p.name ASC`
  );

  const reorderAlerts = reorderRows.map((row) => {
    const targetStock = Math.max(row.min_stock_threshold * 2, 10);
    const suggestedReorderQty = Math.max(targetStock - row.stock_qty, 5);
    return {
      ...row,
      severity: row.stock_qty <= 0 ? "out_of_stock" : "low_stock",
      suggested_reorder_qty: suggestedReorderQty
    };
  });

  // 2. Rule: 30-day product demand & estimated profit from completed sales
  const [demandRows] = await pool.query(
    `SELECT si.product_id,
            si.product_name,
            COALESCE(c.name, 'Uncategorized') AS category_name,
            SUM(si.quantity) AS units_sold_30d,
            COALESCE(SUM(si.line_total), 0) AS gross_revenue_30d,
            COALESCE(SUM((si.unit_price - COALESCE(p.cost_price, 0)) * si.quantity), 0) AS est_profit_30d
     FROM sale_items si
     INNER JOIN sales s ON s.id = si.sale_id
     LEFT JOIN products p ON p.id = si.product_id
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE s.status = 'completed'
       AND s.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
     GROUP BY si.product_id, si.product_name, c.name
     ORDER BY units_sold_30d DESC, gross_revenue_30d DESC
     LIMIT 10`
  );

  // 3. Rule: Slow-moving active stock (0 units sold in last 30 days)
  const [slowMovers] = await pool.query(
    `SELECT p.id, p.name, c.name AS category_name, p.stock_qty, p.selling_price
     FROM products p
     INNER JOIN categories c ON c.id = p.category_id
     LEFT JOIN (
       SELECT si.product_id, SUM(si.quantity) AS qty
       FROM sale_items si
       INNER JOIN sales s ON s.id = si.sale_id
       WHERE s.status = 'completed' AND s.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
       GROUP BY si.product_id
     ) recent ON recent.product_id = p.id
     WHERE p.status = 'active' AND p.stock_qty > 0 AND COALESCE(recent.qty, 0) = 0
     ORDER BY p.stock_qty DESC
     LIMIT 10`
  );

  // 4. Rule: 30-day store revenue summary
  const [[summaryRow]] = await pool.query(
    `SELECT COUNT(*) AS invoice_count_30d,
            COALESCE(SUM(total_amount), 0) AS revenue_30d,
            COALESCE(AVG(total_amount), 0) AS avg_bill_value_30d
     FROM sales
     WHERE status = 'completed'
       AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)`
  );

  return {
    generatedAt: new Date().toISOString(),
    methodology: "SQL_RULE_BASED",
    revenueSummary: {
      invoiceCount30d: Number(summaryRow.invoice_count_30d) || 0,
      revenue30d: Number(summaryRow.revenue_30d) || 0,
      avgBillValue30d: Number(summaryRow.avg_bill_value_30d) || 0
    },
    reorderAlerts,
    demandSummary: demandRows.map((r) => ({
      ...r,
      units_sold_30d: Number(r.units_sold_30d) || 0,
      gross_revenue_30d: Number(r.gross_revenue_30d) || 0,
      est_profit_30d: Number(r.est_profit_30d) || 0
    })),
    slowMovers
  };
}

/**
 * Generates natural-language retail recommendations using the Gemini API
 * from aggregated, non-PII store metrics. Never fakes AI output if no key is set.
 */
async function generateAiRecommendations() {
  const analytics = await getRuleBasedAnalytics();

  if (!config.geminiApiKey) {
    return {
      isAiGenerated: false,
      source: "not_configured",
      model: null,
      message:
        "GEMINI_API_KEY is not configured in backend/.env. Add a valid Gemini API key and restart the server to enable AI-generated recommendations. All SQL Rule-Based analytics below remain live.",
      recommendations: [],
      generatedAt: new Date().toISOString()
    };
  }

  const promptPayload = {
    revenueSummary30d: analytics.revenueSummary,
    lowStockItems: analytics.reorderAlerts.slice(0, 8).map((p) => ({
      name: p.name,
      category: p.category_name,
      stock: p.stock_qty,
      threshold: p.min_stock_threshold,
      suggestedReorder: p.suggested_reorder_qty
    })),
    topSellingProducts30d: analytics.demandSummary.slice(0, 8).map((p) => ({
      name: p.product_name,
      category: p.category_name,
      unitsSold: p.units_sold_30d,
      revenue: p.gross_revenue_30d,
      estProfit: p.est_profit_30d
    })),
    slowMovingProducts30d: analytics.slowMovers.slice(0, 6).map((p) => ({
      name: p.name,
      category: p.category_name,
      stock: p.stock_qty,
      sellingPrice: p.selling_price
    }))
  };

  const systemInstruction = [
    "You are a senior retail inventory & merchandising advisor.",
    "Analyze the store's aggregated 30-day metrics (currency is INR ₹).",
    "Return valid JSON only with this exact shape:",
    '{ "summary": "2-sentence executive summary", "recommendations": [ { "category": "Restocking|Promotion|Inventory Planning", "priority": "High|Medium|Low", "title": "short action title", "detail": "specific 1-2 sentence recommendation referencing actual product names/numbers" } ] }',
    "Provide 3 to 5 concise, practical recommendations grounded strictly in the provided data."
  ].join(" ");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    config.geminiApiKey
  )}`;

  const apiResponse = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `${systemInstruction}\n\nStore Data:\n${JSON.stringify(promptPayload)}`
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: "application/json"
      }
    })
  });

  if (!apiResponse.ok) {
    const errText = await apiResponse.text();
    const err = new Error(`Gemini API request failed (${apiResponse.status}): ${errText}`);
    err.statusCode = 502;
    throw err;
  }

  const rawJson = await apiResponse.json();
  const textContent =
    rawJson?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";

  let parsed;
  try {
    parsed = JSON.parse(textContent);
  } catch {
    parsed = {
      summary: textContent,
      recommendations: []
    };
  }

  return {
    isAiGenerated: true,
    source: "gemini-api",
    model: "gemini-2.5-flash",
    summary: parsed.summary || "",
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
    generatedAt: new Date().toISOString()
  };
}

module.exports = {
  getRuleBasedAnalytics,
  generateAiRecommendations
};
