/**
 * Billing Station Controller (Phase 7)
 * Connects product lookup, barcode search, cart management, per-product tax,
 * transactional checkout (POST /api/sales), and printable tax invoices.
 */

(function () {
  const { apiRequest, formatCurrency, escapeHtml } = window.srbApi;

  let allProducts = [];
  let cart = []; // [{ product, quantity }]
  let lastSavedSale = null;

  const elements = {
    alertBox: document.getElementById("billing-alert"),
    searchInput: document.getElementById("billing-search"),
    categoryFilter: document.getElementById("billing-category-filter"),
    catalogCountBadge: document.getElementById("catalog-count-badge"),
    productGrid: document.getElementById("billing-product-grid"),
    cartContainer: document.getElementById("cart-items-container"),
    clearCartBtn: document.getElementById("clear-cart-btn"),
    customerName: document.getElementById("customer-name"),
    customerPhone: document.getElementById("customer-phone"),
    discountType: document.getElementById("discount-type"),
    discountValue: document.getElementById("discount-value"),
    paymentMethod: document.getElementById("payment-method"),
    summarySubtotal: document.getElementById("summary-subtotal"),
    summaryDiscount: document.getElementById("summary-discount"),
    summaryTax: document.getElementById("summary-tax"),
    summaryTotal: document.getElementById("summary-total"),
    checkoutBtn: document.getElementById("checkout-btn"),
    previewInvoiceBtn: document.getElementById("preview-invoice-btn"),
    invoiceModal: document.getElementById("invoice-modal"),
    closeInvoiceModal: document.getElementById("close-invoice-modal"),
    receiptInvoiceNo: document.getElementById("receipt-invoice-no"),
    receiptCustomer: document.getElementById("receipt-customer"),
    receiptCashier: document.getElementById("receipt-cashier"),
    receiptPayment: document.getElementById("receipt-payment"),
    receiptDate: document.getElementById("receipt-date"),
    receiptItemsTbody: document.getElementById("receipt-items-tbody"),
    receiptSummaryBlock: document.getElementById("receipt-summary-block")
  };

  function showAlert(message, type = "info") {
    elements.alertBox.className = `alert-box alert-${type}`;
    elements.alertBox.textContent = message;
    elements.alertBox.classList.remove("hidden");
  }

  function hideAlert() {
    elements.alertBox.classList.add("hidden");
  }

  function round2(num) {
    return Number((Math.round((Number(num) + Number.EPSILON) * 100) / 100).toFixed(2));
  }

  function computeTotals() {
    let subtotal = 0;
    const rawLines = cart.map(({ product, quantity }) => {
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

    const discountType = elements.discountType.value;
    const rawDiscountVal = Math.max(0, Number(elements.discountValue.value) || 0);

    let discountAmount = 0;
    if (discountType === "percent") {
      const cappedPct = Math.min(rawDiscountVal, 100);
      discountAmount = round2((subtotal * cappedPct) / 100);
    } else if (discountType === "fixed") {
      discountAmount = round2(Math.min(rawDiscountVal, subtotal));
    }

    const discountRatio = subtotal > 0 ? discountAmount / subtotal : 0;
    let totalTax = 0;
    const lines = rawLines.map((line) => {
      const discountedBase = line.lineSubtotal * (1 - discountRatio);
      const taxAmount = round2(discountedBase * (line.taxRate / 100));
      const lineTotal = round2(discountedBase + taxAmount);
      totalTax = round2(totalTax + taxAmount);
      return { ...line, taxAmount, lineTotal };
    });

    const total = round2(subtotal - discountAmount + totalTax);
    return { subtotal, discountAmount, totalTax, total, lines };
  }

  function getFilteredProducts() {
    const query = elements.searchInput.value.trim().toLowerCase();
    const categoryId = elements.categoryFilter.value;

    return allProducts.filter((product) => {
      const matchesCategory = !categoryId || String(product.category_id) === categoryId;
      const matchesQuery =
        !query ||
        product.name.toLowerCase().includes(query) ||
        product.barcode.toLowerCase().includes(query);
      return matchesCategory && matchesQuery;
    });
  }

  function renderProducts() {
    const filtered = getFilteredProducts();
    elements.catalogCountBadge.textContent = `${filtered.length} product${filtered.length === 1 ? "" : "s"}`;

    if (filtered.length === 0) {
      elements.productGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          No matching active products found.
        </div>
      `;
      return;
    }

    elements.productGrid.innerHTML = filtered
      .map((product) => {
        const outOfStock = product.stock_qty <= 0;
        const lowStock = !outOfStock && product.stock_qty <= product.min_stock_threshold;
        const stockBadgeClass = outOfStock
          ? "badge-danger"
          : lowStock
            ? "badge-warning"
            : "badge-success";
        const stockLabel = outOfStock
          ? "Out of Stock"
          : `${product.stock_qty} in stock`;

        return `
          <article class="product-tile">
            <div>
              <div class="product-tile-name">${escapeHtml(product.name)}</div>
              <div class="product-tile-meta">
                ${escapeHtml(product.category_name)} &bull; ${escapeHtml(product.barcode)}
              </div>
              <div style="margin-top: 6px; display: flex; gap: 6px; flex-wrap: wrap;">
                <span class="badge ${stockBadgeClass}">${stockLabel}</span>
                <span class="badge badge-neutral">Tax ${Number(product.tax_rate).toFixed(1)}%</span>
              </div>
            </div>
            <div class="product-tile-footer">
              <span class="product-tile-price">${formatCurrency(product.selling_price)}</span>
              <button
                type="button"
                class="btn btn-primary btn-sm add-to-cart-btn"
                data-product-id="${product.id}"
                ${outOfStock ? "disabled" : ""}
              >
                ${outOfStock ? "Unavailable" : "+ Add"}
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderCart() {
    if (cart.length === 0) {
      elements.cartContainer.innerHTML = `
        <div class="empty-state">
          Cart is empty. Select a product from the catalog to start a bill.
        </div>
      `;
    } else {
      elements.cartContainer.innerHTML = cart
        .map(({ product, quantity }) => {
          const lineBase = round2(product.selling_price * quantity);
          return `
            <div class="cart-item-row">
              <div style="min-width: 0; flex: 1;">
                <div style="font-weight: 600; font-size: 13.5px;">${escapeHtml(product.name)}</div>
                <div style="font-size: 12px; color: var(--text-muted);">
                  ${formatCurrency(product.selling_price)} &times; ${quantity}
                  (Tax ${Number(product.tax_rate).toFixed(1)}%)
                </div>
              </div>
              <div class="qty-controls">
                <button type="button" class="qty-btn cart-dec-btn" data-product-id="${product.id}">-</button>
                <span style="min-width: 22px; text-align: center; font-weight: 600;">${quantity}</span>
                <button type="button" class="qty-btn cart-inc-btn" data-product-id="${product.id}">+</button>
              </div>
              <div style="font-weight: 700; min-width: 72px; text-align: right;">
                ${formatCurrency(lineBase)}
              </div>
            </div>
          `;
        })
        .join("");
    }

    const totals = computeTotals();
    elements.summarySubtotal.textContent = formatCurrency(totals.subtotal);
    elements.summaryDiscount.textContent = `-${formatCurrency(totals.discountAmount)}`;
    elements.summaryTax.textContent = formatCurrency(totals.totalTax);
    elements.summaryTotal.textContent = formatCurrency(totals.total);
  }

  function addProductToCart(productId) {
    hideAlert();
    const product = allProducts.find((p) => p.id === productId);
    if (!product) return;

    if (product.stock_qty <= 0) {
      showAlert(`"${product.name}" is out of stock.`, "warning");
      return;
    }

    const existing = cart.find((item) => item.product.id === productId);
    if (existing) {
      if (existing.quantity >= product.stock_qty) {
        showAlert(
          `Cannot exceed available stock (${product.stock_qty}) for "${product.name}".`,
          "warning"
        );
        return;
      }
      existing.quantity += 1;
    } else {
      cart.push({ product, quantity: 1 });
    }

    renderCart();
  }

  function changeCartQty(productId, delta) {
    hideAlert();
    const index = cart.findIndex((item) => item.product.id === productId);
    if (index === -1) return;

    const item = cart[index];
    const nextQty = item.quantity + delta;

    if (nextQty <= 0) {
      cart.splice(index, 1);
    } else if (nextQty > item.product.stock_qty) {
      showAlert(
        `Only ${item.product.stock_qty} units available for "${item.product.name}".`,
        "warning"
      );
      return;
    } else {
      item.quantity = nextQty;
    }

    renderCart();
  }

  function openInvoiceModal(saleData) {
    elements.receiptInvoiceNo.textContent = saleData.invoice_number || "Draft Preview";
    elements.receiptCustomer.textContent = saleData.customer_name || "Walk-in Customer";
    elements.receiptCashier.textContent = saleData.cashier_name || "--";
    elements.receiptPayment.textContent = String(saleData.payment_method || "cash").toUpperCase();
    elements.receiptDate.textContent = new Date(saleData.created_at || Date.now()).toLocaleString();

    if (!saleData.items || saleData.items.length === 0) {
      elements.receiptItemsTbody.innerHTML = `
        <tr><td colspan="5" class="empty-state">No items in invoice.</td></tr>
      `;
    } else {
      elements.receiptItemsTbody.innerHTML = saleData.items
        .map(
          (item) => `
            <tr>
              <td>${escapeHtml(item.product_name)}</td>
              <td>${item.quantity}</td>
              <td>${formatCurrency(item.unit_price)}</td>
              <td>${formatCurrency(item.tax_amount)} (${Number(item.tax_rate).toFixed(1)}%)</td>
              <td><strong>${formatCurrency(item.line_total)}</strong></td>
            </tr>
          `
        )
        .join("");
    }

    elements.receiptSummaryBlock.innerHTML = `
      <div class="summary-row"><span>Subtotal</span><span>${formatCurrency(saleData.subtotal)}</span></div>
      <div class="summary-row"><span>Discount</span><span>-${formatCurrency(saleData.discount_amount)}</span></div>
      <div class="summary-row"><span>Total Tax</span><span>${formatCurrency(saleData.tax_amount)}</span></div>
      <div class="summary-row total"><span>Grand Total</span><span>${formatCurrency(saleData.total_amount)}</span></div>
    `;

    elements.invoiceModal.classList.remove("hidden");
  }

  async function loadCatalog() {
    const [categoriesRes, productsRes] = await Promise.all([
      apiRequest("/api/categories"),
      apiRequest("/api/products?activeOnly=true")
    ]);

    const currentCat = elements.categoryFilter.value;
    elements.categoryFilter.innerHTML =
      `<option value="">All Categories</option>` +
      categoriesRes.categories
        .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
        .join("");
    elements.categoryFilter.value = currentCat;

    allProducts = productsRes.products || [];
    renderProducts();
  }

  async function handleCheckout() {
    hideAlert();
    if (cart.length === 0) {
      showAlert("Add at least one product to the cart before checking out.", "warning");
      return;
    }

    const payload = {
      customerName: elements.customerName.value.trim(),
      customerPhone: elements.customerPhone.value.trim(),
      discountType: elements.discountType.value,
      discountValue: Number(elements.discountValue.value) || 0,
      paymentMethod: elements.paymentMethod.value,
      items: cart.map((entry) => ({
        productId: entry.product.id,
        quantity: entry.quantity
      }))
    };

    elements.checkoutBtn.disabled = true;
    elements.checkoutBtn.textContent = "Processing...";

    try {
      const result = await apiRequest("/api/sales", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      lastSavedSale = result.sale;
      cart = [];
      elements.customerName.value = "";
      elements.customerPhone.value = "";
      elements.discountType.value = "none";
      elements.discountValue.value = "0";
      renderCart();

      showAlert(result.message, "success");
      openInvoiceModal(lastSavedSale);

      // Refresh live product stock immediately after sale
      await loadCatalog();
    } catch (err) {
      showAlert(err.message || "Checkout failed.", "error");
    } finally {
      elements.checkoutBtn.disabled = false;
      elements.checkoutBtn.textContent = "Complete Checkout";
    }
  }

  function bindEvents() {
    elements.searchInput.addEventListener("input", renderProducts);
    elements.searchInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        const code = elements.searchInput.value.trim().toLowerCase();
        const exactMatch = allProducts.find((p) => p.barcode.toLowerCase() === code);
        if (exactMatch) {
          addProductToCart(exactMatch.id);
          elements.searchInput.value = "";
          renderProducts();
        }
      }
    });

    elements.categoryFilter.addEventListener("change", renderProducts);

    elements.productGrid.addEventListener("click", function (event) {
      const btn = event.target.closest(".add-to-cart-btn");
      if (!btn) return;
      addProductToCart(Number(btn.dataset.productId));
    });

    elements.cartContainer.addEventListener("click", function (event) {
      const incBtn = event.target.closest(".cart-inc-btn");
      if (incBtn) {
        changeCartQty(Number(incBtn.dataset.productId), 1);
        return;
      }
      const decBtn = event.target.closest(".cart-dec-btn");
      if (decBtn) {
        changeCartQty(Number(decBtn.dataset.productId), -1);
      }
    });

    elements.clearCartBtn.addEventListener("click", function () {
      cart = [];
      hideAlert();
      renderCart();
    });

    elements.discountType.addEventListener("change", function () {
      if (elements.discountType.value === "none") {
        elements.discountValue.value = "0";
      }
      renderCart();
    });
    elements.discountValue.addEventListener("input", renderCart);

    elements.checkoutBtn.addEventListener("click", handleCheckout);

    elements.previewInvoiceBtn.addEventListener("click", function () {
      if (cart.length === 0 && lastSavedSale) {
        openInvoiceModal(lastSavedSale);
        return;
      }
      const totals = computeTotals();
      const user = window.srbApi.getStoredUser();
      openInvoiceModal({
        invoice_number: "DRAFT-PREVIEW",
        customer_name: elements.customerName.value.trim() || "Walk-in Customer",
        cashier_name: user?.fullName || "--",
        payment_method: elements.paymentMethod.value,
        subtotal: totals.subtotal,
        discount_amount: totals.discountAmount,
        tax_amount: totals.totalTax,
        total_amount: totals.total,
        items: totals.lines.map((l) => ({
          product_name: l.product.name,
          quantity: l.quantity,
          unit_price: l.unitPrice,
          tax_rate: l.taxRate,
          tax_amount: l.taxAmount,
          line_total: l.lineTotal
        }))
      });
    });

    elements.closeInvoiceModal.addEventListener("click", function () {
      elements.invoiceModal.classList.add("hidden");
    });
  }

  async function init() {
    const user = await window.renderAppShell({
      activePage: "billing",
      pageTitle: "Billing Station",
      allowedRoles: ["admin", "cashier"]
    });
    if (!user) return;

    bindEvents();
    renderCart();

    try {
      await loadCatalog();
    } catch (err) {
      showAlert(`Failed to load catalog: ${err.message}`, "error");
    }
  }

  init();
})();
