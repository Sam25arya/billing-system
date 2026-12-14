/**
 * Shared Enterprise App Shell (Sidebar + Topbar)
 * Verifies the active JWT session, enforces role-based navigation,
 * and handles secure logout.
 */

(function () {
  const NAV_ITEMS = [
    {
      section: "Operations",
      items: [
        {
          id: "dashboard",
          label: "Dashboard",
          href: "dashboard.html",
          roles: ["admin"],
          icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"></rect><rect x="14" y="3" width="7" height="5" rx="1"></rect><rect x="14" y="12" width="7" height="9" rx="1"></rect><rect x="3" y="16" width="7" height="5" rx="1"></rect></svg>`
        },
        {
          id: "billing",
          label: "Billing Station",
          href: "billing.html",
          roles: ["admin", "cashier"],
          icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>`
        },
        {
          id: "inventory",
          label: "Product Inventory",
          href: "inventory.html",
          roles: ["admin"],
          icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>`
        }
      ]
    },
    {
      section: "Intelligence & Admin",
      items: [
        {
          id: "insights",
          label: "Smart AI Insights",
          href: "insights.html",
          roles: ["admin"],
          icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4"></path><path d="M12 18v4"></path><path d="M4.93 4.93l2.83 2.83"></path><path d="M16.24 16.24l2.83 2.83"></path><path d="M2 12h4"></path><path d="M18 12h4"></path><circle cx="12" cy="12" r="4"></circle></svg>`
        },
        {
          id: "employees",
          label: "Employees",
          href: "employees.html",
          roles: ["admin"],
          icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>`
        },
        {
          id: "audit",
          label: "Security & Audit",
          href: "audit.html",
          roles: ["admin"],
          icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`
        }
      ]
    }
  ];

  async function renderAppShell({ activePage, pageTitle, allowedRoles = ["admin", "cashier"] }) {
    const sidebarContainer = document.getElementById("app-sidebar");
    const topbarContainer = document.getElementById("app-topbar");

    const currentUser = await window.srbApi.requirePageAuth(allowedRoles);
    if (!currentUser) return null;

    if (sidebarContainer) {
      const navHtml = NAV_ITEMS.map((group) => {
        const visibleItems = group.items.filter((item) =>
          item.roles.includes(currentUser.role)
        );
        if (!visibleItems.length) return "";

        const linksHtml = visibleItems
          .map((item) => {
            const activeClass = item.id === activePage ? "active" : "";
            return `
              <a href="${item.href}" class="nav-link ${activeClass}">
                ${item.icon}
                <span>${item.label}</span>
              </a>
            `;
          })
          .join("");

        return `
          <div class="nav-section-label">${group.section}</div>
          ${linksHtml}
        `;
      }).join("");

      sidebarContainer.innerHTML = `
        <div class="sidebar-header">
          <div class="brand-icon" style="width: 34px; height: 34px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <path d="M16 10a4 4 0 0 1-8 0"></path>
            </svg>
          </div>
          <div class="sidebar-brand-text">
            <span class="sidebar-brand-name">Smart Retail</span>
            <span class="sidebar-brand-sub">Billing &amp; POS Suite</span>
          </div>
        </div>

        <nav class="sidebar-nav" aria-label="Primary Navigation">
          ${navHtml}
        </nav>

        <div class="sidebar-footer">
          <div class="user-pill">
            <span class="user-pill-name">${window.srbApi.escapeHtml(currentUser.fullName)}</span>
            <span class="user-pill-role">${window.srbApi.escapeHtml(currentUser.role)}</span>
          </div>
          <button type="button" id="logout-btn" class="btn btn-secondary btn-sm" title="Sign Out">
            Logout
          </button>
        </div>
      `;

      const logoutBtn = document.getElementById("logout-btn");
      if (logoutBtn) {
        logoutBtn.addEventListener("click", async function () {
          try {
            await window.srbApi.apiRequest("/api/auth/logout", {
              method: "POST",
              skipAuthRedirect: true
            });
          } catch {
            // Clear local session even if token was already expired
          } finally {
            window.srbApi.clearAuthSession();
            window.location.href = window.srbApi.getLoginUrl();
          }
        });
      }
    }

    if (topbarContainer) {
      function renderThemeButtonContent(theme) {
        const isDark = theme === "dark";
        return isDark
          ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg><span>Light</span>`
          : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg><span>Dark</span>`;
      }

      topbarContainer.innerHTML = `
        <div class="topbar-left">
          <button type="button" id="sidebar-toggle" class="menu-toggle" aria-label="Toggle Menu">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
          <h1 class="page-title">${window.srbApi.escapeHtml(pageTitle)}</h1>
        </div>
        <div class="topbar-right">
          <button type="button" id="theme-toggle-btn" class="btn btn-secondary btn-sm" title="Switch Dark / Light Mode">
            ${renderThemeButtonContent(window.srbApi.getTheme())}
          </button>
          <span class="badge badge-success" id="api-status-badge">Connected (${window.srbApi.escapeHtml(currentUser.role)})</span>
          <a href="billing.html" class="btn btn-primary btn-sm">+ New Bill</a>
        </div>
      `;

      const themeBtn = document.getElementById("theme-toggle-btn");
      if (themeBtn) {
        themeBtn.addEventListener("click", function () {
          const nextTheme = window.srbApi.toggleTheme();
          themeBtn.innerHTML = renderThemeButtonContent(nextTheme);
        });
      }

      const toggleBtn = document.getElementById("sidebar-toggle");
      if (toggleBtn && sidebarContainer) {
        toggleBtn.addEventListener("click", function () {
          sidebarContainer.classList.toggle("open");
        });
      }
    }

    return currentUser;
  }

  window.renderAppShell = renderAppShell;
})();
