/**
 * Smart AI Insights Controller (Phase 9)
 * Loads deterministic SQL analytics and optional Gemini API AI recommendations.
 */

(function () {
  const { apiRequest, formatCurrency, escapeHtml } = window.srbApi;

  const elements = {
    alertBox: document.getElementById("insights-alert"),
    rev30d: document.getElementById("insights-revenue-30d"),
    bills30d: document.getElementById("insights-bills-30d"),
    avgBill30d: document.getElementById("insights-avg-bill-30d"),
    slowCount: document.getElementById("insights-slow-count"),
    reorderTbody: document.getElementById("reorder-priority-tbody"),
    demandTbody: document.getElementById("demand-summary-tbody"),
    slowMoversTbody: document.getElementById("slow-movers-tbody"),
    generateAiBtn: document.getElementById("generate-ai-btn"),
    aiOutput: document.getElementById("ai-insights-output")
  };

  function showAlert(message, type = "error") {
    elements.alertBox.className = `alert-box alert-${type}`;
    elements.alertBox.textContent = message;
    elements.alertBox.classList.remove("hidden");
  }

  function renderReorderAlerts(alerts) {
    if (!alerts || alerts.length === 0) {
      elements.reorderTbody.innerHTML = `
        <tr><td colspan="4" class="empty-state">No products currently below minimum stock threshold.</td></tr>
      `;
      return;
    }

    elements.reorderTbody.innerHTML = alerts
      .map((item) => {
        const stockBadge =
          item.severity === "out_of_stock"
            ? `<span class="badge badge-danger">${item.stock_qty} (Out)</span>`
            : `<span class="badge badge-warning">${item.stock_qty}</span>`;

        return `
          <tr>
            <td><strong>${escapeHtml(item.name)}</strong></td>
            <td>${stockBadge}</td>
            <td>${item.min_stock_threshold}</td>
            <td><strong>Reorder +${item.suggested_reorder_qty} units</strong></td>
          </tr>
        `;
      })
      .join("");
  }

  function renderDemandSummary(rows) {
    if (!rows || rows.length === 0) {
      elements.demandTbody.innerHTML = `
        <tr><td colspan="4" class="empty-state">No completed sales recorded in the last 30 days.</td></tr>
      `;
      return;
    }

    elements.demandTbody.innerHTML = rows
      .map(
        (item) => `
          <tr>
            <td><strong>${escapeHtml(item.product_name)}</strong></td>
            <td>${item.units_sold_30d}</td>
            <td>${formatCurrency(item.gross_revenue_30d)}</td>
            <td>${formatCurrency(item.est_profit_30d)}</td>
          </tr>
        `
      )
      .join("");
  }

  function renderSlowMovers(rows) {
    if (!rows || rows.length === 0) {
      elements.slowMoversTbody.innerHTML = `
        <tr><td colspan="4" class="empty-state">All stocked active products recorded sales in the last 30 days.</td></tr>
      `;
      return;
    }

    elements.slowMoversTbody.innerHTML = rows
      .map(
        (item) => `
          <tr>
            <td><strong>${escapeHtml(item.name)}</strong></td>
            <td>${escapeHtml(item.category_name)}</td>
            <td>${item.stock_qty} units</td>
            <td>${formatCurrency(item.selling_price)}</td>
          </tr>
        `
      )
      .join("");
  }

  function renderAiResult(result) {
    if (!result.isAiGenerated) {
      elements.aiOutput.className = "alert-box alert-warning";
      elements.aiOutput.style.marginBottom = "0";
      elements.aiOutput.innerHTML = `
        <strong>AI Key Not Configured:</strong> ${escapeHtml(result.message)}
      `;
      return;
    }

    const cardsHtml = (result.recommendations || [])
      .map((rec) => {
        const priority = String(rec.priority || "Medium").toLowerCase();
        const badgeClass =
          priority === "high"
            ? "badge-danger"
            : priority === "low"
              ? "badge-neutral"
              : "badge-warning";

        return `
          <div class="alert-list-item" style="flex-direction: column; align-items: flex-start; gap: 6px;">
            <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 8px;">
              <strong>${escapeHtml(rec.title || "Recommendation")}</strong>
              <div style="display: flex; gap: 6px;">
                <span class="badge badge-primary">${escapeHtml(rec.category || "Planning")}</span>
                <span class="badge ${badgeClass}">${escapeHtml(rec.priority || "Medium")}</span>
              </div>
            </div>
            <p style="font-size: 13px; color: var(--text-secondary); margin: 0;">
              ${escapeHtml(rec.detail || "")}
            </p>
          </div>
        `;
      })
      .join("");

    elements.aiOutput.className = "";
    elements.aiOutput.style.border = "none";
    elements.aiOutput.innerHTML = `
      <div class="alert-box alert-info" style="margin-bottom: 12px;">
        <strong>Gemini Summary (${escapeHtml(result.model)}):</strong>
        ${escapeHtml(result.summary || "Recommendations generated from live store data.")}
      </div>
      <div class="alert-list">
        ${cardsHtml || '<div class="empty-state">No recommendations returned.</div>'}
      </div>
    `;
  }

  async function loadRuleBasedAnalytics() {
    const res = await apiRequest("/api/insights/analytics");
    const analytics = res.analytics;
    const summary = analytics.revenueSummary || {};

    elements.rev30d.textContent = formatCurrency(summary.revenue30d);
    elements.bills30d.textContent = String(summary.invoiceCount30d || 0);
    elements.avgBill30d.textContent = formatCurrency(summary.avgBillValue30d);
    elements.slowCount.textContent = String((analytics.slowMovers || []).length);

    renderReorderAlerts(analytics.reorderAlerts);
    renderDemandSummary(analytics.demandSummary);
    renderSlowMovers(analytics.slowMovers);
  }

  async function handleGenerateAi() {
    elements.alertBox.classList.add("hidden");
    elements.generateAiBtn.disabled = true;
    elements.generateAiBtn.textContent = "Generating...";

    try {
      const res = await apiRequest("/api/insights/ai-recommendations", {
        method: "POST"
      });
      renderAiResult(res.result);
    } catch (err) {
      showAlert(`Failed to generate AI recommendations: ${err.message}`, "error");
    } finally {
      elements.generateAiBtn.disabled = false;
      elements.generateAiBtn.textContent = "Generate AI Insights";
    }
  }

  async function init() {
    const user = await window.renderAppShell({
      activePage: "insights",
      pageTitle: "Smart AI Insights",
      allowedRoles: ["admin"]
    });
    if (!user) return;

    elements.generateAiBtn.addEventListener("click", handleGenerateAi);

    try {
      await loadRuleBasedAnalytics();
    } catch (err) {
      showAlert(`Failed to load analytics: ${err.message}`, "error");
    }
  }

  init();
})();
