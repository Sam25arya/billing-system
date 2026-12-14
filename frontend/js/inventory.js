/**
 * Product Inventory Controller (Phase 8 - Step 8.1)
 * Connects the Inventory Ledger to GET/POST/PUT/DELETE /api/products.
 */

(function () {
  const { apiRequest, formatCurrency, escapeHtml } = window.srbApi;

  let products = [];
  let editingProductId = null;

  const elements = {
    alertBox: document.getElementById("inventory-alert"),
    searchInput: document.getElementById("inventory-search"),
    categoryFilter: document.getElementById("inventory-category-filter"),
    stockFilter: document.getElementById("inventory-stock-filter"),
    countBadge: document.getElementById("inventory-count-badge"),
    tbody: document.getElementById("inventory-tbody"),
    modal: document.getElementById("product-modal"),
    modalTitle: document.getElementById("product-modal-title"),
    form: document.getElementById("product-form"),
    openModalBtn: document.getElementById("open-product-modal-btn"),
    closeModalBtn: document.getElementById("close-product-modal"),
    cancelModalBtn: document.getElementById("cancel-product-modal"),
    nameInput: document.getElementById("prod-name"),
    barcodeInput: document.getElementById("prod-barcode"),
    categorySelect: document.getElementById("prod-category"),
    taxInput: document.getElementById("prod-tax"),
    costInput: document.getElementById("prod-cost"),
    sellingInput: document.getElementById("prod-selling"),
    stockInput: document.getElementById("prod-stock"),
    thresholdInput: document.getElementById("prod-threshold"),
    statusSelect: document.getElementById("prod-status"),
    marginPreview: document.getElementById("live-margin-preview"),
    saveBtn: document.getElementById("save-product-btn")
  };

  function showAlert(message, type = "info") {
    elements.alertBox.className = `alert-box alert-${type}`;
    elements.alertBox.textContent = message;
    elements.alertBox.classList.remove("hidden");
  }

  function hideAlert() {
    elements.alertBox.classList.add("hidden");
  }

  function updateMarginPreview() {
    const cost = parseFloat(elements.costInput.value);
    const selling = parseFloat(elements.sellingInput.value);
    if (Number.isNaN(cost) || Number.isNaN(selling) || selling <= 0) {
      elements.marginPreview.textContent = "--";
      return;
    }
    const profit = selling - cost;
    const marginPct = ((profit / selling) * 100).toFixed(2);
    elements.marginPreview.textContent = `${formatCurrency(profit)} (${marginPct}%)`;
  }

  function openModalForCreate() {
    editingProductId = null;
    elements.modalTitle.textContent = "Add New Product";
    elements.form.reset();
    elements.taxInput.value = "5.00";
    elements.stockInput.value = "0";
    elements.thresholdInput.value = "10";
    elements.statusSelect.value = "active";
    updateMarginPreview();
    elements.modal.classList.remove("hidden");
  }

  function openModalForEdit(product) {
    editingProductId = product.id;
    elements.modalTitle.textContent = `Edit Product: ${product.name}`;
    elements.nameInput.value = product.name;
    elements.barcodeInput.value = product.barcode;
    elements.categorySelect.value = String(product.category_id);
    elements.taxInput.value = Number(product.tax_rate).toFixed(2);
    elements.costInput.value = Number(product.cost_price).toFixed(2);
    elements.sellingInput.value = Number(product.selling_price).toFixed(2);
    elements.stockInput.value = String(product.stock_qty);
    elements.thresholdInput.value = String(product.min_stock_threshold);
    elements.statusSelect.value = product.status;
    updateMarginPreview();
    elements.modal.classList.remove("hidden");
  }

  function closeModal() {
    elements.modal.classList.add("hidden");
    editingProductId = null;
  }

  function renderTable() {
    elements.countBadge.textContent = `${products.length} SKU${products.length === 1 ? "" : "s"}`;

    if (products.length === 0) {
      elements.tbody.innerHTML = `
        <tr>
          <td colspan="11" class="empty-state">No products match the current filters.</td>
        </tr>
      `;
      return;
    }

    elements.tbody.innerHTML = products
      .map((p) => {
        const stockBadge =
          p.stock_status === "out_of_stock"
            ? `<span class="badge badge-danger">Out of Stock</span>`
            : p.stock_status === "low_stock"
              ? `<span class="badge badge-warning">Low Stock</span>`
              : `<span class="badge badge-success">In Stock</span>`;

        const activeBadge =
          p.status === "active"
            ? `<span class="badge badge-primary">Active</span>`
            : `<span class="badge badge-neutral">Inactive</span>`;

        return `
          <tr>
            <td><code>${escapeHtml(p.barcode)}</code></td>
            <td><strong>${escapeHtml(p.name)}</strong></td>
            <td>${escapeHtml(p.category_name)}</td>
            <td>${formatCurrency(p.cost_price)}</td>
            <td>${formatCurrency(p.selling_price)}</td>
            <td>${formatCurrency(p.profit_amount)} (${Number(p.profit_margin_pct).toFixed(1)}%)</td>
            <td>${Number(p.tax_rate).toFixed(1)}%</td>
            <td><strong>${p.stock_qty}</strong></td>
            <td>${p.min_stock_threshold}</td>
            <td>
              <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                ${stockBadge}
                ${activeBadge}
              </div>
            </td>
            <td>
              <div style="display: flex; gap: 6px;">
                <button type="button" class="btn btn-secondary btn-sm edit-prod-btn" data-id="${p.id}">Edit</button>
                <button type="button" class="btn btn-danger btn-sm delete-prod-btn" data-id="${p.id}">Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  async function loadCategories() {
    const res = await apiRequest("/api/categories");
    const categories = res.categories || [];
    const optionsHtml = categories
      .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
      .join("");

    const currentFilter = elements.categoryFilter.value;
    elements.categoryFilter.innerHTML = `<option value="">All Categories</option>${optionsHtml}`;
    elements.categoryFilter.value = currentFilter;

    elements.categorySelect.innerHTML = `<option value="">Select Category</option>${optionsHtml}`;
  }

  async function loadProducts() {
    const params = new URLSearchParams();
    const search = elements.searchInput.value.trim();
    const categoryId = elements.categoryFilter.value;
    const stockStatus = elements.stockFilter.value;

    if (search) params.set("search", search);
    if (categoryId) params.set("categoryId", categoryId);
    if (stockStatus) params.set("stockStatus", stockStatus);

    const query = params.toString() ? `?${params.toString()}` : "";
    const res = await apiRequest(`/api/products${query}`);
    products = res.products || [];
    renderTable();
  }

  async function handleSaveProduct(event) {
    event.preventDefault();
    hideAlert();

    const payload = {
      name: elements.nameInput.value.trim(),
      barcode: elements.barcodeInput.value.trim(),
      categoryId: Number(elements.categorySelect.value),
      taxRate: Number(elements.taxInput.value),
      costPrice: Number(elements.costInput.value),
      sellingPrice: Number(elements.sellingInput.value),
      stockQty: Number(elements.stockInput.value),
      minStockThreshold: Number(elements.thresholdInput.value),
      status: elements.statusSelect.value
    };

    elements.saveBtn.disabled = true;
    elements.saveBtn.textContent = "Saving...";

    try {
      let res;
      if (editingProductId) {
        res = await apiRequest(`/api/products/${editingProductId}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
      } else {
        res = await apiRequest("/api/products", {
          method: "POST",
          body: JSON.stringify(payload)
        });
      }

      closeModal();
      showAlert(res.message, "success");
      await loadProducts();
    } catch (err) {
      showAlert(err.message || "Failed to save product.", "error");
    } finally {
      elements.saveBtn.disabled = false;
      elements.saveBtn.textContent = "Save Product";
    }
  }

  async function handleDeleteProduct(productId) {
    const product = products.find((p) => p.id === productId);
    if (!product) return;

    const confirmed = window.confirm(
      `Delete "${product.name}" (${product.barcode})? This cannot be undone.`
    );
    if (!confirmed) return;

    hideAlert();
    try {
      const res = await apiRequest(`/api/products/${productId}`, {
        method: "DELETE"
      });
      showAlert(res.message, "success");
      await loadProducts();
    } catch (err) {
      showAlert(err.message || "Could not delete product.", "error");
    }
  }

  function bindEvents() {
    elements.costInput.addEventListener("input", updateMarginPreview);
    elements.sellingInput.addEventListener("input", updateMarginPreview);

    elements.openModalBtn.addEventListener("click", openModalForCreate);
    elements.closeModalBtn.addEventListener("click", closeModal);
    elements.cancelModalBtn.addEventListener("click", closeModal);
    elements.form.addEventListener("submit", handleSaveProduct);

    elements.searchInput.addEventListener("input", loadProducts);
    elements.categoryFilter.addEventListener("change", loadProducts);
    elements.stockFilter.addEventListener("change", loadProducts);

    elements.tbody.addEventListener("click", function (event) {
      const editBtn = event.target.closest(".edit-prod-btn");
      if (editBtn) {
        const product = products.find((p) => p.id === Number(editBtn.dataset.id));
        if (product) openModalForEdit(product);
        return;
      }
      const delBtn = event.target.closest(".delete-prod-btn");
      if (delBtn) {
        handleDeleteProduct(Number(delBtn.dataset.id));
      }
    });
  }

  async function init() {
    const user = await window.renderAppShell({
      activePage: "inventory",
      pageTitle: "Product Inventory",
      allowedRoles: ["admin"]
    });
    if (!user) return;

    bindEvents();

    try {
      await loadCategories();
      await loadProducts();
    } catch (err) {
      showAlert(`Failed to load inventory: ${err.message}`, "error");
    }
  }

  init();
})();
