/**
 * Security & Audit Logs Controller (Phase 8 - Step 8.2)
 * Loads live security summary and filtered event trail from GET /api/audit-logs.
 */

(function () {
  const { apiRequest, escapeHtml } = window.srbApi;

  const elements = {
    alertBox: document.getElementById("audit-alert"),
    totalEvents: document.getElementById("audit-total-events"),
    loginSuccess: document.getElementById("audit-login-success"),
    loginFailed: document.getElementById("audit-login-failed"),
    criticalChanges: document.getElementById("audit-critical-changes"),
    searchInput: document.getElementById("audit-search"),
    statusFilter: document.getElementById("audit-status-filter"),
    actionFilter: document.getElementById("audit-action-filter"),
    refreshBtn: document.getElementById("refresh-audit-btn"),
    tbody: document.getElementById("audit-logs-tbody")
  };

  function showAlert(message, type = "error") {
    elements.alertBox.className = `alert-box alert-${type}`;
    elements.alertBox.textContent = message;
    elements.alertBox.classList.remove("hidden");
  }

  function formatDetails(details) {
    if (!details) return "--";
    let parsed = details;
    if (typeof details === "string") {
      try {
        parsed = JSON.parse(details);
      } catch {
        return escapeHtml(details);
      }
    }
    const entries = Object.entries(parsed).map(
      ([key, val]) => `${key}: ${typeof val === "object" ? JSON.stringify(val) : val}`
    );
    return escapeHtml(entries.join(" | "));
  }

  function renderLogs(logs) {
    if (!logs || logs.length === 0) {
      elements.tbody.innerHTML = `
        <tr><td colspan="7" class="empty-state">No audit logs match the selected filters.</td></tr>
      `;
      return;
    }

    elements.tbody.innerHTML = logs
      .map((log) => {
        const statusBadge =
          log.status === "success"
            ? `<span class="badge badge-success">Success</span>`
            : `<span class="badge badge-danger">Failure</span>`;

        const target = log.entity_type
          ? `${log.entity_type}${log.entity_id ? ` #${log.entity_id}` : ""}`
          : "--";

        return `
          <tr>
            <td style="font-size: 12.5px; white-space: nowrap;">
              ${escapeHtml(new Date(log.created_at).toLocaleString())}
            </td>
            <td>${escapeHtml(log.actor_email || "--")}</td>
            <td><code>${escapeHtml(log.action)}</code></td>
            <td>${escapeHtml(target)}</td>
            <td style="font-size: 12.5px; color: var(--text-secondary); max-width: 280px;">
              ${formatDetails(log.details)}
            </td>
            <td><code>${escapeHtml(log.ip_address || "--")}</code></td>
            <td>${statusBadge}</td>
          </tr>
        `;
      })
      .join("");
  }

  async function loadAuditLogs() {
    elements.alertBox.classList.add("hidden");

    const params = new URLSearchParams();
    const search = elements.searchInput.value.trim();
    const status = elements.statusFilter.value;
    const actionPrefix = elements.actionFilter.value;

    if (search) params.set("search", search);
    if (status) params.set("status", status);
    if (actionPrefix) params.set("actionPrefix", actionPrefix);

    const query = params.toString() ? `?${params.toString()}` : "";

    try {
      const res = await apiRequest(`/api/audit-logs${query}`);
      const summary = res.summary || {};

      elements.totalEvents.textContent = String(summary.totalEvents ?? 0);
      elements.loginSuccess.textContent = String(summary.loginSuccess ?? 0);
      elements.loginFailed.textContent = String(summary.authFailures ?? 0);
      elements.criticalChanges.textContent = String(summary.criticalChanges ?? 0);

      renderLogs(res.logs);
    } catch (err) {
      showAlert(`Failed to load audit logs: ${err.message}`, "error");
    }
  }

  function bindEvents() {
    elements.searchInput.addEventListener("input", loadAuditLogs);
    elements.statusFilter.addEventListener("change", loadAuditLogs);
    elements.actionFilter.addEventListener("change", loadAuditLogs);
    elements.refreshBtn.addEventListener("click", loadAuditLogs);
  }

  async function init() {
    const user = await window.renderAppShell({
      activePage: "audit",
      pageTitle: "Security & Audit",
      allowedRoles: ["admin"]
    });
    if (!user) return;

    bindEvents();
    await loadAuditLogs();
  }

  init();
})();
