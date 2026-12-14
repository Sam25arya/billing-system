/**
 * Admin Dashboard Controller
 * Loads real KPIs, Total Sales gauge, Sales Performance curve, 7-day Revenue Analytics bar chart,
 * inventory alerts, best-sellers, and recent sales.
 */

(function () {
  const { apiRequest, formatCurrency, escapeHtml } = window.srbApi;

  const elements = {
    alertBox: document.getElementById("dashboard-alert"),
    todaySales: document.getElementById("kpi-today-sales"),
    totalInvoices: document.getElementById("kpi-total-invoices"),
    totalProducts: document.getElementById("kpi-total-products"),
    stockAlarms: document.getElementById("kpi-stock-alarms"),
    totalSalesGauge: document.getElementById("total-sales-gauge"),
    totalSalesCategories: document.getElementById("total-sales-categories"),
    salesPerfChart: document.getElementById("sales-performance-chart"),
    periodTabs: document.querySelectorAll(".period-tab"),
    revenueBadge: document.getElementById("revenue-status-badge"),
    revenueChart: document.getElementById("revenue-chart-container"),
    alertsList: document.getElementById("inventory-alerts-list"),
    bestSellersTbody: document.getElementById("best-sellers-tbody"),
    recentSalesTbody: document.getElementById("recent-sales-tbody")
  };

  function renderTotalSalesCard(summary) {
    const totalSales = Number(summary.totalSales) || 0;
    const categories = summary.categories || [];
    const totalSegments = 22;

    // Fill gauge proportionally to active sales (at least 1 segment when sales > 0)
    const activeRatio = totalSales > 0 ? Math.max(0.15, Math.min(0.85, (summary.topCategoryPct || 60) / 100)) : 0;
    const filledSegments = totalSales > 0 ? Math.max(1, Math.round(totalSegments * activeRatio)) : 0;

    const cx = 130;
    const cy = 122;
    const rInner = 82;
    const rOuter = 112;
    const segmentSvg = [];

    for (let i = 0; i < totalSegments; i++) {
      const startDeg = 180 + (i * 180) / totalSegments + 1.5;
      const endDeg = 180 + ((i + 1) * 180) / totalSegments - 1.5;
      const startRad = (startDeg * Math.PI) / 180;
      const endRad = (endDeg * Math.PI) / 180;

      const x1 = cx + rOuter * Math.cos(startRad);
      const y1 = cy + rOuter * Math.sin(startRad);
      const x2 = cx + rOuter * Math.cos(endRad);
      const y2 = cy + rOuter * Math.sin(endRad);
      const x3 = cx + rInner * Math.cos(endRad);
      const y3 = cy + rInner * Math.sin(endRad);
      const x4 = cx + rInner * Math.cos(startRad);
      const y4 = cy + rInner * Math.sin(startRad);

      const fill = i < filledSegments ? "#f97316" : "var(--gauge-empty)";
      segmentSvg.push(
        `<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rOuter} ${rOuter} 0 0 1 ${x2.toFixed(
          1
        )} ${y2.toFixed(1)} L ${x3.toFixed(1)} ${y3.toFixed(
          1
        )} A ${rInner} ${rInner} 0 0 0 ${x4.toFixed(1)} ${y4.toFixed(1)} Z" fill="${fill}" />`
      );
    }

    let deltaBadge = `<span class="badge badge-neutral">Live Total</span>`;
    if (summary.growthPct !== null && summary.growthPct !== undefined) {
      const isUp = summary.growthPct >= 0;
      deltaBadge = `<span class="badge ${isUp ? "badge-success" : "badge-danger"}">${
        isUp ? "+" : ""
      }${summary.growthPct}% vs last mo</span>`;
    }

    elements.totalSalesGauge.innerHTML = `
      <div class="gauge-svg-wrap">
        <svg viewBox="0 0 260 135" aria-label="Total Sales Gauge">
          ${segmentSvg.join("")}
        </svg>
        <div class="gauge-center-overlay">
          ${deltaBadge}
          <div class="gauge-total-value">${formatCurrency(totalSales)}</div>
        </div>
      </div>
    `;

    const dotColors = ["#2563eb", "#0ea5e9", "#f97316", "#16a34a"];
    if (categories.length === 0) {
      elements.totalSalesCategories.innerHTML = `
        <div class="empty-state" style="padding: 8px 0;">Complete a sale to see category breakdown.</div>
      `;
    } else {
      elements.totalSalesCategories.innerHTML = categories
        .map(
          (cat, idx) => `
            <div class="category-share-row">
              <span class="category-share-name">
                <span class="category-dot" style="background-color: ${dotColors[idx % dotColors.length]};"></span>
                ${escapeHtml(cat.name)}
              </span>
              <strong>${cat.percentage}%</strong>
            </div>
          `
        )
        .join("");
    }
  }

  function buildSmoothPath(points) {
    if (points.length === 0) return "";
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i === 0 ? i : i - 1];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(
        1
      )}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function renderSalesPerformance(data) {
    const series = data.series || [];
    const average = Number(data.average) || 0;

    if (series.length === 0) {
      elements.salesPerfChart.innerHTML = `<div class="empty-state">No sales performance data available.</div>`;
      return;
    }

    const width = 640;
    const height = 225;
    const padLeft = 52;
    const padRight = 32;
    const padTop = 18;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxVal = Math.max(...series.map((s) => s.revenue), average, 100);
    const yScale = (val) => padTop + plotH - (val / maxVal) * plotH;

    const points = series.map((item, idx) => {
      const x =
        series.length === 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (series.length - 1)) * plotW;
      const y = yScale(item.revenue);
      return { ...item, x, y };
    });

    const linePath = buildSmoothPath(points);
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
      padTop + plotH
    ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

    const avgY = yScale(average);

    // 4 horizontal gridlines & Y labels
    const gridLines = [0, 0.33, 0.66, 1].map((frac) => {
      const val = Math.round(maxVal * frac);
      const y = yScale(val);
      const label = val >= 1000 ? `₹${(val / 1000).toFixed(1)}k` : `₹${val}`;
      return `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(
          1
        )}" stroke="var(--border-color)" stroke-width="1" />
        <text x="${padLeft - 8}" y="${(y + 4).toFixed(
          1
        )}" text-anchor="end" font-size="10.5" fill="var(--text-muted)">${label}</text>
      `;
    });

    const xLabels = points
      .map(
        (pt) => `
          <text x="${pt.x.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="10.5" fill="var(--text-muted)">
            ${escapeHtml(pt.label)}
          </text>
        `
      )
      .join("");

    const dots = points
      .map(
        (pt) => `
          <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.5" fill="#2563eb" stroke="var(--bg-card)" stroke-width="1.5">
            <title>${escapeHtml(pt.fullLabel)}: ${formatCurrency(pt.revenue)}</title>
          </circle>
        `
      )
      .join("");

    elements.salesPerfChart.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" class="perf-svg" role="img" aria-label="Sales Performance Chart">
        <defs>
          <linearGradient id="salesPerfGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2563eb" stop-opacity="0.22"></stop>
            <stop offset="100%" stop-color="#2563eb" stop-opacity="0.01"></stop>
          </linearGradient>
        </defs>
        ${gridLines.join("")}
        <path d="${areaPath}" fill="url(#salesPerfGradient)" />
        <path d="${linePath}" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linecap="round" />
        <line
          x1="${padLeft}" y1="${avgY.toFixed(1)}"
          x2="${width - padRight}" y2="${avgY.toFixed(1)}"
          stroke="#d97706" stroke-width="1.5" stroke-dasharray="4 4"
        />
        <text x="${width - padRight + 4}" y="${(avgY + 4).toFixed(
          1
        )}" font-size="10.5" font-weight="600" fill="#d97706">Avg</text>
        ${dots}
        ${xLabels}
      </svg>
    `;
  }

  async function loadSalesPerformance(period) {
    const perfRes = await apiRequest(`/api/dashboard/sales-performance?period=${encodeURIComponent(period)}`);
    renderSalesPerformance(perfRes);
  }

  function renderRevenueChart(series) {
    if (!series || series.length === 0) {
      elements.revenueChart.innerHTML = `<div class="empty-state">No revenue data available.</div>`;
      return;
    }

    const maxRevenue = Math.max(...series.map((d) => d.revenue), 1);

    elements.revenueChart.className = "bar-chart";
    elements.revenueChart.style.border = "none";
    elements.revenueChart.innerHTML = series
      .map((day) => {
        const heightPct = day.revenue > 0 ? Math.max(8, Math.round((day.revenue / maxRevenue) * 100)) : 2;
        return `
          <div class="bar-col" title="${escapeHtml(day.date)}: ${formatCurrency(day.revenue)} (${day.invoices} bills)">
            <span class="bar-value">${day.revenue > 0 ? formatCurrency(day.revenue) : "₹0"}</span>
            <div class="bar-track">
              <div class="bar-fill" style="height: ${heightPct}%;"></div>
            </div>
            <span class="bar-label">${escapeHtml(day.label)}</span>
          </div>
        `;
      })
      .join("");

    if (elements.revenueBadge) {
      elements.revenueBadge.className = "badge badge-success";
      elements.revenueBadge.textContent = "Live MySQL Data";
    }
  }

  function renderInventoryAlerts(alerts) {
    if (!alerts || alerts.length === 0) {
      elements.alertsList.className = "empty-state";
      elements.alertsList.textContent = "All active products are well stocked.";
      return;
    }

    elements.alertsList.className = "alert-list";
    elements.alertsList.innerHTML = alerts
      .slice(0, 6)
      .map((item) => {
        const badge =
          item.severity === "out_of_stock"
            ? `<span class="badge badge-danger">Out of Stock (0)</span>`
            : `<span class="badge badge-warning">Low: ${item.stock_qty} / ${item.min_stock_threshold}</span>`;

        return `
          <div class="alert-list-item">
            <div style="min-width: 0;">
              <div style="font-weight: 600; font-size: 13.5px;">${escapeHtml(item.name)}</div>
              <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(item.category_name)}</div>
            </div>
            ${badge}
          </div>
        `;
      })
      .join("");
  }

  function renderBestSellers(rows) {
    if (!rows || rows.length === 0) {
      elements.bestSellersTbody.innerHTML = `
        <tr><td colspan="4" class="empty-state">No completed sales recorded yet.</td></tr>
      `;
      return;
    }

    elements.bestSellersTbody.innerHTML = rows
      .map(
        (item) => `
          <tr>
            <td><strong>${escapeHtml(item.product_name)}</strong></td>
            <td>${escapeHtml(item.category_name)}</td>
            <td>${item.units_sold}</td>
            <td><strong>${formatCurrency(item.revenue)}</strong></td>
          </tr>
        `
      )
      .join("");
  }

  function renderRecentSales(sales) {
    if (!sales || sales.length === 0) {
      elements.recentSalesTbody.innerHTML = `
        <tr><td colspan="4" class="empty-state">No invoices created yet.</td></tr>
      `;
      return;
    }

    elements.recentSalesTbody.innerHTML = sales
      .slice(0, 6)
      .map(
        (sale) => `
          <tr>
            <td><code>${escapeHtml(sale.invoice_number)}</code></td>
            <td>${escapeHtml(sale.customer_name)}</td>
            <td><strong>${formatCurrency(sale.total_amount)}</strong></td>
            <td><span class="badge badge-success">${escapeHtml(sale.status)}</span></td>
          </tr>
        `
      )
      .join("");
  }

  function bindEvents() {
    elements.periodTabs.forEach((btn) => {
      btn.addEventListener("click", async function () {
        elements.periodTabs.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        try {
          await loadSalesPerformance(btn.dataset.period);
        } catch (err) {
          if (elements.alertBox) {
            elements.alertBox.className = "alert-box alert-error";
            elements.alertBox.textContent = `Failed to load sales performance: ${err.message}`;
            elements.alertBox.classList.remove("hidden");
          }
        }
      });
    });
  }

  async function init() {
    const user = await window.renderAppShell({
      activePage: "dashboard",
      pageTitle: "Admin Dashboard",
      allowedRoles: ["admin"]
    });
    if (!user) return;

    bindEvents();

    try {
      const [statsRes, totalSummaryRes, perfRes, revenueRes, bestRes, alertsRes, salesRes] =
        await Promise.all([
          apiRequest("/api/dashboard/stats"),
          apiRequest("/api/dashboard/total-sales-summary"),
          apiRequest("/api/dashboard/sales-performance?period=year"),
          apiRequest("/api/dashboard/revenue"),
          apiRequest("/api/dashboard/best-sellers"),
          apiRequest("/api/inventory/alerts"),
          apiRequest("/api/sales?limit=6")
        ]);

      const stats = statsRes.stats;
      elements.todaySales.textContent = formatCurrency(stats.todaySales);
      elements.totalInvoices.textContent = String(stats.totalInvoices);
      elements.totalProducts.textContent = String(stats.totalProducts);
      elements.stockAlarms.textContent = String(stats.stockAlarms);

      renderTotalSalesCard(totalSummaryRes.summary);
      renderSalesPerformance(perfRes);
      renderRevenueChart(revenueRes.series);
      renderInventoryAlerts(alertsRes.alerts);
      renderBestSellers(bestRes.bestSellers);
      renderRecentSales(salesRes.sales);
    } catch (err) {
      if (elements.alertBox) {
        elements.alertBox.className = "alert-box alert-error";
        elements.alertBox.textContent = `Failed to load dashboard analytics: ${err.message}`;
        elements.alertBox.classList.remove("hidden");
      }
    }
  }

  init();
})();
