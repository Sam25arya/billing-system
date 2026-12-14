/**
 * Shared REST API & Authentication Session Helper
 * Handles JWT storage, Authorization headers, 401 auto-logout, and formatting.
 */

(function () {
  const TOKEN_KEY = "srb_auth_token";
  const USER_KEY = "srb_auth_user";
  const THEME_KEY = "srb_theme";

  function getTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "dark" ? "dark" : "light";
  }

  function applyTheme(theme) {
    const normalized = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", normalized);
    localStorage.setItem(THEME_KEY, normalized);
    return normalized;
  }

  function toggleTheme() {
    const next = getTheme() === "dark" ? "light" : "dark";
    return applyTheme(next);
  }

  // Apply persisted theme immediately on script load
  applyTheme(getTheme());

  // Use same-origin relative URLs when served by Express (and in production),
  // with a localhost fallback if opened directly via file://
  const API_BASE =
    window.location.protocol === "file:" ? "http://localhost:5000" : "";

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function getStoredUser() {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function setAuthSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearAuthSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function getLoginUrl() {
    return window.location.pathname.includes("/pages/")
      ? "../index.html"
      : "./index.html";
  }

  function getHomeUrlForRole(role) {
    const prefix = window.location.pathname.includes("/pages/") ? "./" : "./pages/";
    return role === "admin" ? `${prefix}dashboard.html` : `${prefix}billing.html`;
  }

  /**
   * Sends an authenticated JSON request to the backend REST API.
   */
  async function apiRequest(endpoint, options = {}) {
    const token = getToken();
    const headers = { ...(options.headers || {}) };

    if (options.body && !(options.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers
    });

    let data = {};
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      data = await response.json();
    }

    if (response.status === 401 && !options.skipAuthRedirect) {
      clearAuthSession();
      window.location.href = getLoginUrl();
      throw new Error(data.message || "Session expired. Please sign in again.");
    }

    if (!response.ok) {
      throw new Error(data.message || `Request failed (${response.status})`);
    }

    return data;
  }

  /**
   * Verifies the active JWT session against GET /api/auth/me and enforces page role.
   */
  async function requirePageAuth(allowedRoles = ["admin", "cashier"]) {
    const token = getToken();
    if (!token) {
      window.location.href = getLoginUrl();
      return null;
    }

    try {
      const result = await apiRequest("/api/auth/me");
      const user = result.user;
      setAuthSession(token, user);

      if (!allowedRoles.includes(user.role)) {
        window.location.href = getHomeUrlForRole(user.role);
        return null;
      }

      return user;
    } catch {
      return null;
    }
  }

  function formatCurrency(value) {
    const num = Number(value) || 0;
    return `₹${num.toFixed(2)}`;
  }

  function escapeHtml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  window.srbApi = {
    getTheme,
    applyTheme,
    toggleTheme,
    getToken,
    getStoredUser,
    setAuthSession,
    clearAuthSession,
    getLoginUrl,
    getHomeUrlForRole,
    apiRequest,
    requirePageAuth,
    formatCurrency,
    escapeHtml
  };
})();
