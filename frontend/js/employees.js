/**
 * Employee Management Controller (Phase 8 - Step 8.2)
 * Connects staff directory UI to GET / POST / PUT /api/employees.
 */

(function () {
  const { apiRequest, escapeHtml } = window.srbApi;

  let employees = [];
  let editingEmployeeId = null;

  const elements = {
    alertBox: document.getElementById("employees-alert"),
    searchInput: document.getElementById("employee-search"),
    roleFilter: document.getElementById("employee-role-filter"),
    statusFilter: document.getElementById("employee-status-filter"),
    countBadge: document.getElementById("employee-count-badge"),
    tbody: document.getElementById("employees-tbody"),
    modal: document.getElementById("employee-modal"),
    modalTitle: document.getElementById("employee-modal-title"),
    form: document.getElementById("employee-form"),
    openModalBtn: document.getElementById("open-employee-modal-btn"),
    closeModalBtn: document.getElementById("close-employee-modal"),
    cancelModalBtn: document.getElementById("cancel-employee-modal"),
    nameInput: document.getElementById("emp-name"),
    codeInput: document.getElementById("emp-code"),
    emailInput: document.getElementById("emp-email"),
    passwordInput: document.getElementById("emp-password"),
    passwordLabel: document.getElementById("emp-password-label"),
    phoneInput: document.getElementById("emp-phone"),
    positionInput: document.getElementById("emp-position"),
    roleSelect: document.getElementById("emp-role"),
    statusSelect: document.getElementById("emp-status"),
    saveBtn: document.getElementById("save-employee-btn")
  };

  function showAlert(message, type = "info") {
    elements.alertBox.className = `alert-box alert-${type}`;
    elements.alertBox.textContent = message;
    elements.alertBox.classList.remove("hidden");
  }

  function hideAlert() {
    elements.alertBox.classList.add("hidden");
  }

  function openModalForCreate() {
    editingEmployeeId = null;
    elements.modalTitle.textContent = "Add New Employee";
    elements.form.reset();
    elements.passwordLabel.textContent = "Initial Password";
    elements.passwordInput.placeholder = "Min 6 characters";
    elements.passwordInput.required = true;
    elements.roleSelect.value = "cashier";
    elements.statusSelect.value = "active";
    elements.modal.classList.remove("hidden");
  }

  function openModalForEdit(emp) {
    editingEmployeeId = emp.id;
    elements.modalTitle.textContent = `Edit Employee: ${emp.full_name}`;
    elements.nameInput.value = emp.full_name;
    elements.codeInput.value = emp.employee_code;
    elements.emailInput.value = emp.email;
    elements.passwordInput.value = "";
    elements.passwordLabel.textContent = "Reset Password (Optional)";
    elements.passwordInput.placeholder = "Leave blank to keep current password";
    elements.passwordInput.required = false;
    elements.phoneInput.value = emp.phone || "";
    elements.positionInput.value = emp.position;
    elements.roleSelect.value = emp.role;
    elements.statusSelect.value = emp.status;
    elements.modal.classList.remove("hidden");
  }

  function closeModal() {
    elements.modal.classList.add("hidden");
    editingEmployeeId = null;
  }

  function renderTable() {
    elements.countBadge.textContent = `${employees.length} staff`;

    if (employees.length === 0) {
      elements.tbody.innerHTML = `
        <tr><td colspan="9" class="empty-state">No employees match the current filters.</td></tr>
      `;
      return;
    }

    elements.tbody.innerHTML = employees
      .map((emp) => {
        const roleBadge =
          emp.role === "admin"
            ? `<span class="badge badge-primary">Admin</span>`
            : `<span class="badge badge-neutral">Cashier</span>`;

        const statusBadge =
          emp.status === "active"
            ? `<span class="badge badge-success">Active</span>`
            : `<span class="badge badge-danger">Inactive</span>`;

        const lastLogin = emp.last_login_at
          ? new Date(emp.last_login_at).toLocaleString()
          : "Never";

        return `
          <tr>
            <td><code>${escapeHtml(emp.employee_code)}</code></td>
            <td><strong>${escapeHtml(emp.full_name)}</strong></td>
            <td>${escapeHtml(emp.email)}</td>
            <td>${escapeHtml(emp.phone || "--")}</td>
            <td>${escapeHtml(emp.position)}</td>
            <td>${roleBadge}</td>
            <td>${statusBadge}</td>
            <td style="font-size: 12.5px; color: var(--text-secondary);">${escapeHtml(lastLogin)}</td>
            <td>
              <button type="button" class="btn btn-secondary btn-sm edit-emp-btn" data-id="${emp.id}">
                Edit
              </button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  async function loadEmployees() {
    const params = new URLSearchParams();
    const search = elements.searchInput.value.trim();
    const role = elements.roleFilter.value;
    const status = elements.statusFilter.value;

    if (search) params.set("search", search);
    if (role) params.set("role", role);
    if (status) params.set("status", status);

    const query = params.toString() ? `?${params.toString()}` : "";
    const res = await apiRequest(`/api/employees${query}`);
    employees = res.employees || [];
    renderTable();
  }

  async function handleSaveEmployee(event) {
    event.preventDefault();
    hideAlert();

    const payload = {
      fullName: elements.nameInput.value.trim(),
      employeeCode: elements.codeInput.value.trim(),
      email: elements.emailInput.value.trim(),
      password: elements.passwordInput.value,
      phone: elements.phoneInput.value.trim(),
      position: elements.positionInput.value.trim(),
      role: elements.roleSelect.value,
      status: elements.statusSelect.value
    };

    elements.saveBtn.disabled = true;
    elements.saveBtn.textContent = "Saving...";

    try {
      let res;
      if (editingEmployeeId) {
        res = await apiRequest(`/api/employees/${editingEmployeeId}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
      } else {
        res = await apiRequest("/api/employees", {
          method: "POST",
          body: JSON.stringify(payload)
        });
      }

      closeModal();
      showAlert(res.message, "success");
      await loadEmployees();
    } catch (err) {
      showAlert(err.message || "Failed to save employee.", "error");
    } finally {
      elements.saveBtn.disabled = false;
      elements.saveBtn.textContent = "Save Employee";
    }
  }

  function bindEvents() {
    elements.openModalBtn.addEventListener("click", openModalForCreate);
    elements.closeModalBtn.addEventListener("click", closeModal);
    elements.cancelModalBtn.addEventListener("click", closeModal);
    elements.form.addEventListener("submit", handleSaveEmployee);

    elements.searchInput.addEventListener("input", loadEmployees);
    elements.roleFilter.addEventListener("change", loadEmployees);
    elements.statusFilter.addEventListener("change", loadEmployees);

    elements.tbody.addEventListener("click", function (event) {
      const editBtn = event.target.closest(".edit-emp-btn");
      if (!editBtn) return;
      const emp = employees.find((e) => e.id === Number(editBtn.dataset.id));
      if (emp) openModalForEdit(emp);
    });
  }

  async function init() {
    const user = await window.renderAppShell({
      activePage: "employees",
      pageTitle: "Employee Management",
      allowedRoles: ["admin"]
    });
    if (!user) return;

    bindEvents();

    try {
      await loadEmployees();
    } catch (err) {
      showAlert(`Failed to load employees: ${err.message}`, "error");
    }
  }

  init();
})();
