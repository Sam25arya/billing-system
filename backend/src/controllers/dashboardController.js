const { pool } = require("../config/db");

/**
 * GET /api/dashboard/stats
 */
async function getDashboardStats(req, res, next) {
  try {
    const [[todayStats]] = await pool.query(
      `SELECT COALESCE(SUM(total_amount), 0) AS today_sales,
              COUNT(*) AS today_invoices
       FROM sales
       WHERE status = 'completed' AND DATE(created_at) = CURDATE()`
    );

    const [[overallStats]] = await pool.query(
      `SELECT COUNT(*) AS total_invoices,
              COALESCE(SUM(total_amount), 0) AS total_revenue
       FROM sales
       WHERE status = 'completed'`
    );

    const [[productStats]] = await pool.query(
      `SELECT COUNT(*) AS total_products,
              SUM(CASE WHEN stock_qty <= min_stock_threshold THEN 1 ELSE 0 END) AS stock_alarms
       FROM products
       WHERE status = 'active'`
    );

    return res.status(200).json({
      success: true,
      stats: {
        todaySales: Number(todayStats.today_sales) || 0,
        todayInvoices: Number(todayStats.today_invoices) || 0,
        totalInvoices: Number(overallStats.total_invoices) || 0,
        totalRevenue: Number(overallStats.total_revenue) || 0,
        totalProducts: Number(productStats.total_products) || 0,
        stockAlarms: Number(productStats.stock_alarms) || 0
      }
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/dashboard/revenue
 * Returns daily revenue for the last 7 calendar days (including zero-sales days).
 */
async function getRevenueTrend(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS sale_date,
              COALESCE(SUM(total_amount), 0) AS revenue,
              COUNT(*) AS invoices
       FROM sales
       WHERE status = 'completed'
         AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
       GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')
       ORDER BY sale_date ASC`
    );

    const rowMap = new Map(rows.map((r) => [r.sale_date, r]));
    const series = [];

    for (let offset = 6; offset >= 0; offset--) {
      const dateObj = new Date();
      dateObj.setDate(dateObj.getDate() - offset);
      const y = dateObj.getFullYear();
      const m = String(dateObj.getMonth() + 1).padStart(2, "0");
      const d = String(dateObj.getDate()).padStart(2, "0");
      const iso = `${y}-${m}-${d}`;
      const match = rowMap.get(iso);

      series.push({
        date: iso,
        label: dateObj.toLocaleDateString("en-IN", { month: "short", day: "numeric" }),
        revenue: match ? Number(match.revenue) : 0,
        invoices: match ? Number(match.invoices) : 0
      });
    }

    return res.status(200).json({
      success: true,
      series
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/dashboard/best-sellers
 */
async function getBestSellers(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT si.product_id,
              si.product_name,
              COALESCE(c.name, 'Uncategorized') AS category_name,
              SUM(si.quantity) AS units_sold,
              COALESCE(SUM(si.line_total), 0) AS revenue
       FROM sale_items si
       INNER JOIN sales s ON s.id = si.sale_id
       LEFT JOIN products p ON p.id = si.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE s.status = 'completed'
       GROUP BY si.product_id, si.product_name, c.name
       ORDER BY units_sold DESC, revenue DESC
       LIMIT 5`
    );

    return res.status(200).json({
      success: true,
      bestSellers: rows.map((r) => ({
        ...r,
        units_sold: Number(r.units_sold) || 0,
        revenue: Number(r.revenue) || 0
      }))
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/dashboard/total-sales-summary
 * Returns total completed sales, month-over-month comparison, and category breakdown.
 */
async function getTotalSalesSummary(req, res, next) {
  try {
    const [[totals]] = await pool.query(
      `SELECT COALESCE(SUM(total_amount), 0) AS total_sales,
              COALESCE(SUM(CASE WHEN YEAR(created_at) = YEAR(CURDATE()) AND MONTH(created_at) = MONTH(CURDATE()) THEN total_amount ELSE 0 END), 0) AS current_month_sales,
              COALESCE(SUM(CASE WHEN YEAR(created_at) = YEAR(DATE_SUB(CURDATE(), INTERVAL 1 MONTH)) AND MONTH(created_at) = MONTH(DATE_SUB(CURDATE(), INTERVAL 1 MONTH)) THEN total_amount ELSE 0 END), 0) AS previous_month_sales
       FROM sales
       WHERE status = 'completed'`
    );

    const [catRows] = await pool.query(
      `SELECT COALESCE(c.name, 'Uncategorized') AS category_name,
              COALESCE(SUM(si.line_total), 0) AS category_revenue
       FROM sale_items si
       INNER JOIN sales s ON s.id = si.sale_id
       LEFT JOIN products p ON p.id = si.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE s.status = 'completed'
       GROUP BY c.name
       ORDER BY category_revenue DESC`
    );

    const totalCategoryRevenue = catRows.reduce(
      (sum, row) => sum + (Number(row.category_revenue) || 0),
      0
    );

    const categories = catRows.slice(0, 4).map((row) => {
      const rev = Number(row.category_revenue) || 0;
      const pct = totalCategoryRevenue > 0 ? Math.round((rev / totalCategoryRevenue) * 100) : 0;
      return {
        name: row.category_name,
        revenue: rev,
        percentage: pct
      };
    });

    const currentMonth = Number(totals.current_month_sales) || 0;
    const prevMonth = Number(totals.previous_month_sales) || 0;
    let growthPct = null;
    if (prevMonth > 0) {
      growthPct = Number((((currentMonth - prevMonth) / prevMonth) * 100).toFixed(1));
    }

    return res.status(200).json({
      success: true,
      summary: {
        totalSales: Number(totals.total_sales) || 0,
        currentMonthSales: currentMonth,
        previousMonthSales: prevMonth,
        growthPct,
        topCategoryPct: categories[0]?.percentage || 0,
        categories
      }
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/dashboard/sales-performance?period=week|month|year
 * Returns time-series sales data and period average from MySQL.
 */
async function getSalesPerformance(req, res, next) {
  try {
    const period = ["week", "month", "year"].includes(req.query.period)
      ? req.query.period
      : "year";

    const series = [];

    if (period === "week") {
      const [rows] = await pool.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS bucket,
                COALESCE(SUM(total_amount), 0) AS revenue
         FROM sales
         WHERE status = 'completed'
           AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')
         ORDER BY bucket ASC`
      );
      const map = new Map(rows.map((r) => [r.bucket, Number(r.revenue) || 0]));

      for (let offset = 6; offset >= 0; offset--) {
        const d = new Date();
        d.setDate(d.getDate() - offset);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
          d.getDate()
        ).padStart(2, "0")}`;
        series.push({
          label: d.toLocaleDateString("en-IN", { weekday: "short" }),
          fullLabel: d.toLocaleDateString("en-IN", { month: "short", day: "numeric" }),
          revenue: map.get(key) || 0
        });
      }
    } else if (period === "month") {
      const [rows] = await pool.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS bucket,
                COALESCE(SUM(total_amount), 0) AS revenue
         FROM sales
         WHERE status = 'completed'
           AND created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')
         ORDER BY bucket ASC`
      );
      const map = new Map(rows.map((r) => [r.bucket, Number(r.revenue) || 0]));

      // Group 30 days into 10 clean 3-day buckets so the line chart stays crisp
      for (let i = 0; i < 10; i++) {
        let bucketTotal = 0;
        let startLabel = "";
        for (let j = 0; j < 3; j++) {
          const offset = 29 - (i * 3 + j);
          const d = new Date();
          d.setDate(d.getDate() - offset);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
            d.getDate()
          ).padStart(2, "0")}`;
          if (j === 0) {
            startLabel = d.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
          }
          bucketTotal += map.get(key) || 0;
        }
        series.push({
          label: startLabel,
          fullLabel: `${startLabel} (3d)`,
          revenue: Number(bucketTotal.toFixed(2))
        });
      }
    } else {
      const [rows] = await pool.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m') AS bucket,
                COALESCE(SUM(total_amount), 0) AS revenue
         FROM sales
         WHERE status = 'completed'
           AND created_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 11 MONTH)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m')
         ORDER BY bucket ASC`
      );
      const map = new Map(rows.map((r) => [r.bucket, Number(r.revenue) || 0]));

      for (let offset = 11; offset >= 0; offset--) {
        const d = new Date();
        d.setDate(1);
        d.setMonth(d.getMonth() - offset);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        series.push({
          label: d.toLocaleDateString("en-IN", { month: "short" }),
          fullLabel: d.toLocaleDateString("en-IN", { month: "short", year: "numeric" }),
          revenue: map.get(key) || 0
        });
      }
    }

    const total = series.reduce((sum, pt) => sum + pt.revenue, 0);
    const average = series.length > 0 ? Number((total / series.length).toFixed(2)) : 0;

    return res.status(200).json({
      success: true,
      period,
      average,
      series
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboardStats,
  getRevenueTrend,
  getBestSellers,
  getTotalSalesSummary,
  getSalesPerformance
};
