(() => {
  "use strict";

  const products = Array.isArray(window.FORMA_PRODUCTS) ? window.FORMA_PRODUCTS : [];
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const cartKey = "forma-living-cart-v1";
  const favoritesKey = "forma-living-favorites-v1";
  const categoryNames = ["All pieces", "Seating", "Tables", "Lighting", "Decor", "Textiles"];
  const query = new URLSearchParams(window.location.search);
  let cart = normalizeCart(readSaved(cartKey, []));
  let favorites = new Set(normalizeFavorites(readSaved(favoritesKey, [])));
  let currentCategory = categoryNames.includes(query.get("category")) ? query.get("category") : "All pieces";
  let sortMode = "featured";
  let toastTimer;
  let savedScrollY = 0;
  let cartCloseTimer;

  function readSaved(key, fallback) {
    try {
      const value = JSON.parse(window.localStorage.getItem(key));
      return Array.isArray(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function save(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* The storefront still works for this visit. */ }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  }

  function normalizeCart(saved) {
    const quantities = new Map();
    saved.forEach(line => {
      if (!line || typeof line.id !== "string" || !Number.isInteger(line.quantity) || line.quantity < 1 || !findProduct(line.id)) return;
      quantities.set(line.id, Math.min(99, (quantities.get(line.id) || 0) + line.quantity));
    });
    return [...quantities].map(([id, quantity]) => ({ id, quantity }));
  }

  function normalizeFavorites(saved) {
    return saved.filter(id => typeof id === "string" && Boolean(findProduct(id)));
  }
  function imageAtWidth(url, width) {
    return url.replace(/([?&])w=\d+(?=[&#]|$)/, (match, separator) => `${separator}w=${width}`);
  }
  function findProduct(id) {
    return products.find(product => product.id === id);
  }

  function getCartCount() {
    return cart.reduce((total, line) => total + line.quantity, 0);
  }

  function getSubtotal() {
    return cart.reduce((total, line) => {
      const product = findProduct(line.id);
      return total + (product ? product.price * line.quantity : 0);
    }, 0);
  }

  function persistCart() {
    cart = cart.filter(line => findProduct(line.id) && Number.isFinite(line.quantity) && line.quantity > 0);
    save(cartKey, cart);
    renderHeaderCounts();
    renderCart();
    renderCheckout();
  }

  function renderHeaderCounts() {
    document.querySelectorAll("[data-cart-count]").forEach(node => { node.textContent = String(getCartCount()); });
    document.querySelectorAll("[data-favorite-count]").forEach(node => { node.textContent = String(favorites.size); });
    const headingCount = document.querySelector("[data-cart-heading-count]");
    if (headingCount) headingCount.textContent = `(${getCartCount()})`;
  }

  function showToast(message) {
    const toast = document.querySelector("[data-toast]");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2500);
  }

  function productCard(product) {
    const safeName = escapeHtml(product.name);
    const safeCategory = escapeHtml(product.category);
    const safeAlt = escapeHtml(product.alt);
    const safeImage = escapeHtml(product.image);
    const safeSrcSet = [320, 600, 900].map(width => `${escapeHtml(imageAtWidth(product.image, width))} ${width}w`).join(", ");
    const favorite = favorites.has(product.id);
    return `<article class="product-card">
      <div class="product-image-wrap">
        <a href="product.html?id=${encodeURIComponent(product.id)}" aria-label="View ${safeName}"><img src="${safeImage}" srcset="${safeSrcSet}" sizes="(max-width: 900px) 48vw, 23vw" alt="${safeAlt}" loading="lazy" decoding="async"></a>
        ${product.label ? `<span class="product-badge">${escapeHtml(product.label)}</span>` : ""}
        <button class="favorite-toggle${favorite ? " is-favorite" : ""}" type="button" data-favorite-id="${escapeHtml(product.id)}" aria-label="${favorite ? "Remove" : "Save"} ${safeName}${favorite ? " from" : " to"} favorites" aria-pressed="${favorite}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.4 8.7c0 5.2-8.4 10.2-8.4 10.2S3.6 13.9 3.6 8.7a4.4 4.4 0 0 1 8.4-1.8 4.4 4.4 0 0 1 8.4 1.8Z"></path></svg></button>
      </div>
      <div class="product-card-info"><div><a class="product-card-name" href="product.html?id=${encodeURIComponent(product.id)}">${safeName}</a><p class="product-card-category">${safeCategory} · ${escapeHtml(product.color)}</p></div><p class="product-card-price">${money.format(product.price)}</p></div>
      <button class="quick-add" type="button" data-add-to-cart="${escapeHtml(product.id)}">Add to bag <span aria-hidden="true">＋</span></button>
    </article>`;
  }

  function renderFeatured() {
    const host = document.querySelector("[data-featured-products]");
    if (!host) return;
    host.innerHTML = products.filter(product => product.featured).slice(0, 4).map(productCard).join("");
  }

  function renderCategoryFilters() {
    const host = document.querySelector("[data-category-filters]");
    if (!host) return;
    host.innerHTML = categoryNames.map(category => `<button class="filter-chip${category === currentCategory ? " is-active" : ""}" type="button" data-category="${escapeHtml(category)}" aria-pressed="${category === currentCategory}">${escapeHtml(category)}</button>`).join("");
  }

  function getVisibleProducts() {
    let visible = [...products];
    if (currentCategory !== "All pieces") visible = visible.filter(product => product.category === currentCategory);
    if (query.get("view") === "favorites") visible = visible.filter(product => favorites.has(product.id));
    if (sortMode === "price-asc") visible.sort((a, b) => a.price - b.price);
    else if (sortMode === "price-desc") visible.sort((a, b) => b.price - a.price);
    else if (sortMode === "name") visible.sort((a, b) => a.name.localeCompare(b.name));
    else visible.sort((a, b) => Number(b.featured) - Number(a.featured));
    return visible;
  }

  function renderShop() {
    const host = document.querySelector("[data-shop-products]");
    if (!host) return;
    renderCategoryFilters();
    const visible = getVisibleProducts();
    const count = document.querySelector("[data-results-count]");
    if (count) count.textContent = `${visible.length} ${visible.length === 1 ? "piece" : "pieces"}`;
    if (!visible.length) {
      const favoriteView = query.get("view") === "favorites";
      host.innerHTML = `<div class="empty-results"><h2>${favoriteView ? "Your saved list is waiting." : "Nothing here just yet."}</h2><p>${favoriteView ? "Tap the heart on a piece to keep it close." : "Try another category to see the collection."}</p>${favoriteView ? "<a class=\"text-link\" href=\"shop.html\">Explore the collection ↗</a>" : ""}</div>`;
      return;
    }
    const addEditorial = currentCategory === "All pieces" && query.get("view") !== "favorites" && visible.length > 6;
    const editorialCard = `<article class="catalog-editorial"><div class="catalog-editorial-copy"><p class="eyebrow">Collected / 01</p><h2>Everyday,<br><em>considered.</em></h2><p>A few useful pieces can change the feeling of a room. Start with one that earns its place.</p><a class="text-link" href="product.html?id=arc-side-table">Meet the Arc table <span aria-hidden="true">↗</span></a></div><img src="https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=900&q=82" srcset="https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=320&q=82 320w, https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=600&q=82 600w, https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=900&q=82 900w" sizes="(max-width: 650px) 92vw, (max-width: 900px) 48vw, 40vw" alt="Warm oak tray and home objects on a wooden surface" loading="lazy" decoding="async"></article>`;
    host.innerHTML = visible.map((product, index) => `${productCard(product)}${addEditorial && index === 3 ? editorialCard : ""}`).join("");
  }

  function lockPageScroll() {
    if (document.body.classList.contains("dialog-open")) return;
    savedScrollY = window.scrollY;
    document.body.style.top = `-${savedScrollY}px`;
    document.body.classList.add("dialog-open");
  }

  function unlockPageScroll() {
    if (document.querySelector("dialog[open]") || document.querySelector("[data-cart-dialog]:not([hidden])")) return;
    document.body.classList.remove("dialog-open");
    document.body.style.removeProperty("top");
    window.scrollTo(0, savedScrollY);
  }

  function openDialog(dialog) {
    if (!dialog || dialog.open) return;
    if (!document.querySelector("dialog[open]")) lockPageScroll();
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
    unlockPageScroll();
  }

  function openCart() {
    const panel = document.querySelector("[data-cart-dialog]");
    const backdrop = document.querySelector("[data-cart-backdrop]");
    if (!panel) return;
    window.clearTimeout(cartCloseTimer);
    renderCart();
    if (panel.hidden) {
      if (!document.querySelector("dialog[open]")) lockPageScroll();
      panel.hidden = false;
      if (backdrop) backdrop.hidden = false;
    }
    panel.classList.remove("is-closing");
    window.requestAnimationFrame(() => {
      panel.classList.add("is-open");
      backdrop?.classList.add("is-visible");
    });
    panel.querySelector("[data-close-cart]")?.focus();
  }

  function closeCart() {
    const panel = document.querySelector("[data-cart-dialog]");
    const backdrop = document.querySelector("[data-cart-backdrop]");
    if (!panel || panel.hidden) return;
    window.clearTimeout(cartCloseTimer);
    panel.classList.remove("is-open");
    panel.classList.add("is-closing");
    backdrop?.classList.remove("is-visible");
    const finishClose = () => {
      if (panel.classList.contains("is-open")) return;
      panel.hidden = true;
      panel.classList.remove("is-closing");
      if (backdrop) backdrop.hidden = true;
      unlockPageScroll();
    };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) finishClose();
    else cartCloseTimer = window.setTimeout(finishClose, 280);
    document.querySelector("[data-open-cart]")?.focus();
  }

  function addToCart(id, quantity = 1) {
    const product = findProduct(id);
    if (!product) return;
    const existing = cart.find(line => line.id === id);
    if (existing) existing.quantity = Math.min(99, existing.quantity + quantity);
    else cart.push({ id, quantity: Math.min(99, quantity) });
    persistCart();
    showToast(`${product.name} added to your bag.`);
  }

  function renderCart() {
    const itemHost = document.querySelector("[data-cart-items]");
    const footer = document.querySelector("[data-cart-footer]");
    if (!itemHost || !footer) return;
    const count = document.querySelector("[data-cart-heading-count]");
    if (count) count.textContent = `(${getCartCount()})`;
    if (!cart.length) {
      itemHost.innerHTML = `<div class="cart-empty"><span class="empty-star" aria-hidden="true">✳</span><h3>Room for something good.</h3><p>Your bag is currently empty.</p><a class="button button-dark" href="shop.html">Explore the collection <span aria-hidden="true">↗</span></a></div>`;
      footer.innerHTML = "";
      return;
    }
    itemHost.innerHTML = cart.map(line => {
      const product = findProduct(line.id);
      if (!product) return "";
      return `<article class="cart-line"><img src="${escapeHtml(product.image)}" srcset="${escapeHtml(imageAtWidth(product.image, 160))} 160w, ${escapeHtml(imageAtWidth(product.image, 320))} 320w" sizes="80px" alt="${escapeHtml(product.alt)}" loading="lazy" decoding="async"><div class="cart-line-copy"><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.color)}</small><div class="cart-line-controls"><button type="button" data-cart-action="decrease" data-cart-id="${escapeHtml(product.id)}" aria-label="Decrease ${escapeHtml(product.name)} quantity">−</button><span>${line.quantity}</span><button type="button" data-cart-action="increase" data-cart-id="${escapeHtml(product.id)}" aria-label="Increase ${escapeHtml(product.name)} quantity">+</button></div></div><span class="cart-line-price">${money.format(product.price * line.quantity)}</span><button class="cart-remove" type="button" data-cart-action="remove" data-cart-id="${escapeHtml(product.id)}" aria-label="Remove ${escapeHtml(product.name)}">×</button></article>`;
    }).join("");
    const subtotal = getSubtotal();
    const deliveryValue = Math.min(250, subtotal);
    const deliveryPercent = Math.round((deliveryValue / 250) * 100);
    const deliveryText = subtotal >= 250 ? "Standard delivery is on us." : `Add ${money.format(250 - subtotal)} for complimentary standard delivery.`;
    const deliveryProgress = `<div class="delivery-progress"><p aria-live="polite">${deliveryText}</p><div class="delivery-progress-track" role="progressbar" aria-label="Progress to complimentary standard delivery" aria-valuemin="0" aria-valuemax="250" aria-valuenow="${deliveryValue}" aria-valuetext="${deliveryText}"><span style="width:${deliveryPercent}%"></span></div></div>`;
    footer.innerHTML = `${deliveryProgress}<div class="cart-subtotal"><span>Subtotal</span><strong>${money.format(subtotal)}</strong></div><p class="cart-shipping-note">Taxes calculated at checkout.</p><a class="button button-dark cart-checkout" href="checkout.html">Continue to checkout <span aria-hidden="true">↗</span></a><button class="text-link cart-continue" type="button" data-close-cart>Keep looking</button>`;
  }

  function changeCart(id, action) {
    const line = cart.find(item => item.id === id);
    if (!line) return;
    if (action === "increase") line.quantity = Math.min(99, line.quantity + 1);
    if (action === "decrease") line.quantity -= 1;
    if (action === "remove" || line.quantity <= 0) cart = cart.filter(item => item.id !== id);
    persistCart();
  }

  function toggleFavorite(id) {
    const product = findProduct(id);
    if (!product) return;
    const saved = favorites.has(id);
    if (saved) favorites.delete(id);
    else favorites.add(id);
    save(favoritesKey, [...favorites]);
    renderHeaderCounts();
    renderFeatured();
    renderShop();
    document.querySelectorAll(`[data-favorite-id="${id}"]`).forEach(button => {
      button.classList.toggle("is-favorite", favorites.has(id));
      button.setAttribute("aria-pressed", String(favorites.has(id)));
    });
    const related = document.querySelector("[data-related-products]");
    if (related && document.body.dataset.page === "product") renderRelated();
    showToast(saved ? "Removed from your saved pieces." : "Saved for later.");
  }

  function renderSearchResults(term = "") {
    const host = document.querySelector("[data-search-results]");
    if (!host) return;
    const normalized = term.trim().toLowerCase();
    const found = products.filter(product => !normalized || `${product.name} ${product.category} ${product.color}`.toLowerCase().includes(normalized)).slice(0, 6);
    if (!found.length) {
      host.innerHTML = `<p class="muted">No pieces found. Try a different word.</p>`;
      return;
    }
    host.innerHTML = found.map(product => `<a class="search-result" href="product.html?id=${encodeURIComponent(product.id)}"><img src="${escapeHtml(product.image)}" srcset="${escapeHtml(imageAtWidth(product.image, 160))} 160w, ${escapeHtml(imageAtWidth(product.image, 320))} 320w" sizes="80px" alt="" loading="lazy" decoding="async"><span><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.category)}</small></span><span>${money.format(product.price)}</span></a>`).join("");
  }

  function renderProductPage() {
    const host = document.querySelector("[data-product-detail]");
    if (!host) return;
    const product = findProduct(query.get("id")) || products[0];
    if (!product) {
      host.innerHTML = `<div class="empty-results"><h2>We couldn't find this piece.</h2><a class="text-link" href="shop.html">Return to the collection ↗</a></div>`;
      return;
    }
    document.title = `${product.name} — Forma Living`;
    const crumb = document.querySelector("[data-product-crumb]");
    if (crumb) crumb.textContent = product.name;
    const isFavorite = favorites.has(product.id);
    host.innerHTML = `<div class="product-detail-grid"><div class="product-detail-image"><img src="${escapeHtml(product.image)}" srcset="${escapeHtml(imageAtWidth(product.image, 600))} 600w, ${escapeHtml(imageAtWidth(product.image, 1000))} 1000w, ${escapeHtml(imageAtWidth(product.image, 1400))} 1400w" sizes="(max-width: 900px) 100vw, 55vw" alt="${escapeHtml(product.alt)}" fetchpriority="high" decoding="async"></div><section class="product-detail-copy"><p class="eyebrow">${escapeHtml(product.category)} · ${escapeHtml(product.label || "Forma collection")}</p><h1>${escapeHtml(product.name)}</h1><p class="detail-price">${money.format(product.price)}</p><p class="detail-description">${escapeHtml(product.description)}</p><hr class="detail-rule"><p class="detail-label">Finish</p><span class="color-choice"><i class="color-swatch" aria-hidden="true"></i>${escapeHtml(product.color)}</span><div class="product-actions"><div class="quantity-control" aria-label="Quantity"><button type="button" data-product-quantity="minus" aria-label="Decrease quantity">−</button><span data-product-quantity-value>1</span><button type="button" data-product-quantity="plus" aria-label="Increase quantity">+</button></div><button class="button button-dark" type="button" data-detail-add="${escapeHtml(product.id)}">Add to bag <span aria-hidden="true">↗</span></button><button class="favorite-toggle${isFavorite ? " is-favorite" : ""}" type="button" data-favorite-id="${escapeHtml(product.id)}" aria-label="${isFavorite ? "Remove from" : "Save to"} favorites" aria-pressed="${isFavorite}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.4 8.7c0 5.2-8.4 10.2-8.4 10.2S3.6 13.9 3.6 8.7a4.4 4.4 0 0 1 8.4-1.8 4.4 4.4 0 0 1 8.4 1.8Z"></path></svg></button></div><p class="delivery-note"><span aria-hidden="true">✳</span> Complimentary delivery on orders over $250</p><div class="detail-accordions"><details open><summary>Materials &amp; details</summary><p>${escapeHtml(product.details)}</p></details><details><summary>Care guide</summary><p>Dust regularly with a soft cloth. For natural materials, avoid prolonged direct sun and wipe spills as soon as they happen.</p></details><details><summary>Delivery &amp; returns</summary><p>Orders are prepared with care. Delivery timing is shown at checkout. This concept store does not process real orders or payments.</p></details></div></section></div>`;
    renderRelated(product.id);
  }

  function renderRelated(currentId) {
    const host = document.querySelector("[data-related-products]");
    if (!host) return;
    const suggestions = products.filter(product => product.id !== currentId).slice(0, 4);
    host.innerHTML = suggestions.map(productCard).join("");
  }

  function renderCheckout() {
    const itemsHost = document.querySelector("[data-checkout-items]");
    const totalsHost = document.querySelector("[data-order-totals]");
    if (!itemsHost || !totalsHost) return;
    if (!cart.length) {
      itemsHost.innerHTML = `<div class="empty-results"><h2>Your bag is empty.</h2><p>Find a piece to bring home.</p><a class="text-link" href="shop.html">Explore the collection ↗</a></div>`;
      totalsHost.innerHTML = "";
      const form = document.querySelector("[data-checkout-form]");
      if (form) form.querySelectorAll("input, select, button[type=submit]").forEach(control => { control.disabled = true; });
      return;
    }
    const form = document.querySelector("[data-checkout-form]");
    if (form) form.querySelectorAll("input, select, button[type=submit]").forEach(control => { control.disabled = false; });
    itemsHost.innerHTML = cart.map(line => {
      const product = findProduct(line.id);
      if (!product) return "";
      return `<div class="checkout-item"><img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.alt)}" loading="lazy" decoding="async"><div class="checkout-item-copy"><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.color)}</small><div class="checkout-quantity" role="group" aria-label="Adjust ${escapeHtml(product.name)} quantity"><button type="button" data-cart-action="decrease" data-cart-id="${escapeHtml(product.id)}" aria-label="Decrease ${escapeHtml(product.name)} quantity">−</button><span aria-live="polite">${line.quantity}</span><button type="button" data-cart-action="increase" data-cart-id="${escapeHtml(product.id)}" aria-label="Increase ${escapeHtml(product.name)} quantity">+</button></div></div><span class="checkout-item-price">${money.format(product.price * line.quantity)}</span></div>`;
    }).join("");
    const subtotal = getSubtotal();
    const deliveryOption = document.querySelector("[name=delivery]:checked")?.value || "standard";
    const shipping = deliveryOption === "express" ? 18 : (subtotal >= 250 ? 0 : 12);
    const standardPrice = document.querySelector("[data-standard-price]");
    if (standardPrice) standardPrice.textContent = subtotal >= 250 ? "Complimentary" : "$12";
    const deliveryValue = Math.min(250, subtotal);
    const deliveryPercent = Math.round((deliveryValue / 250) * 100);
    const deliveryText = subtotal >= 250 ? "Standard delivery is on us." : `Add ${money.format(250 - subtotal)} for complimentary standard delivery.`;
    const deliveryProgress = `<div class="delivery-progress"><p aria-live="polite">${deliveryText}</p><div class="delivery-progress-track" role="progressbar" aria-label="Progress to complimentary standard delivery" aria-valuemin="0" aria-valuemax="250" aria-valuenow="${deliveryValue}" aria-valuetext="${deliveryText}"><span style="width:${deliveryPercent}%"></span></div></div>`;
    totalsHost.innerHTML = `${deliveryProgress}<p class="summary-line"><span>Subtotal</span><span>${money.format(subtotal)}</span></p><p class="summary-line"><span>${deliveryOption === "express" ? "Express delivery" : "Standard delivery"}</span><span>${shipping === 0 ? "Complimentary" : money.format(shipping)}</span></p><p class="summary-line"><span>Taxes</span><span>Calculated after delivery</span></p><p class="summary-line total"><strong>Total</strong><strong>${money.format(subtotal + shipping)}</strong></p>`;
  }

  function initEvents() {
    document.querySelectorAll("[data-menu-toggle]").forEach(button => {
      button.addEventListener("click", () => {
        const nav = document.querySelector("[data-nav]");
        const expanded = button.getAttribute("aria-expanded") === "true";
        button.setAttribute("aria-expanded", String(!expanded));
        button.setAttribute("aria-label", expanded ? "Open navigation" : "Close navigation");
        nav?.classList.toggle("is-open", !expanded);
      });
    });
    document.querySelectorAll("[data-nav] a").forEach(link => link.addEventListener("click", () => {
      const nav = document.querySelector("[data-nav]");
      const toggle = document.querySelector("[data-menu-toggle]");
      nav?.classList.remove("is-open");
      toggle?.setAttribute("aria-expanded", "false");
      toggle?.setAttribute("aria-label", "Open navigation");
    }));

    document.querySelectorAll("[data-open-cart]").forEach(button => button.addEventListener("click", openCart));
    document.querySelector("[data-cart-backdrop]")?.addEventListener("click", closeCart);
    document.addEventListener("keydown", event => {
      const panel = document.querySelector("[data-cart-dialog]");
      if (!panel || panel.hidden) return;
      if (event.key === "Escape") {
        closeCart();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...panel.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) { event.preventDefault(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    });

    document.querySelectorAll("[data-open-search]").forEach(button => button.addEventListener("click", () => {
      const dialog = document.querySelector("[data-search-dialog]");
      renderSearchResults("");
      openDialog(dialog);
      window.setTimeout(() => document.querySelector("[data-search-input]")?.focus(), 25);
    }));
    document.querySelectorAll("[data-close-search]").forEach(button => button.addEventListener("click", () => closeDialog(document.querySelector("[data-search-dialog]"))));
    document.querySelectorAll("dialog").forEach(dialog => {
      dialog.addEventListener("close", () => {
        unlockPageScroll();
        document.querySelector("[data-open-search]")?.focus();
      });
      dialog.addEventListener("click", event => { if (event.target === dialog) closeDialog(dialog); });
    });
    document.querySelector("[data-search-input]")?.addEventListener("input", event => renderSearchResults(event.target.value));

    document.addEventListener("click", event => {
      const favoriteButton = event.target.closest("[data-favorite-id]");
      if (favoriteButton) {
        event.preventDefault();
        toggleFavorite(favoriteButton.dataset.favoriteId);
        return;
      }
      const addButton = event.target.closest("[data-add-to-cart]");
      if (addButton) { addToCart(addButton.dataset.addToCart); return; }
      const detailAdd = event.target.closest("[data-detail-add]");
      if (detailAdd) {
        const quantity = Number(document.querySelector("[data-product-quantity-value]")?.textContent || 1);
        addToCart(detailAdd.dataset.detailAdd, Math.max(1, quantity));
        return;
      }
      const cartAction = event.target.closest("[data-cart-action]");
      if (cartAction) {
        const id = cartAction.dataset.cartId;
        const action = cartAction.dataset.cartAction;
        const inCheckout = Boolean(cartAction.closest(".checkout-quantity"));
        changeCart(id, action);
        const host = document.querySelector(inCheckout ? "[data-checkout-items]" : "[data-cart-items]");
        const controls = [...(host?.querySelectorAll("[data-cart-action]") || [])];
        const preferred = controls.find(control => control.dataset.cartAction === action && control.dataset.cartId === id);
        (preferred || controls[0] || host?.querySelector("a[href]"))?.focus();
        return;
      }
      if (event.target.closest("[data-close-cart]")) {
        closeCart();
        return;
      }
      const quantityControl = event.target.closest("[data-product-quantity]");
      if (quantityControl) {
        const value = document.querySelector("[data-product-quantity-value]");
        if (!value) return;
        const next = Number(value.textContent) + (quantityControl.dataset.productQuantity === "plus" ? 1 : -1);
        value.textContent = String(Math.max(1, Math.min(20, next)));
        return;
      }
      if (event.target.closest("[data-back-to-bag]")) openCart();
    });

    document.querySelector("[data-category-filters]")?.addEventListener("click", event => {
      const button = event.target.closest("[data-category]");
      if (!button) return;
      currentCategory = button.dataset.category;
      renderShop();
    });
    document.querySelector("[data-sort-products]")?.addEventListener("change", event => { sortMode = event.target.value; renderShop(); });
    document.querySelectorAll("[name=delivery]").forEach(input => input.addEventListener("change", renderCheckout));
    document.querySelector("[data-contact-form]")?.addEventListener("submit", event => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const feedback = document.querySelector("[data-contact-feedback]");
      if (feedback) feedback.textContent = "Thanks for your note. This portfolio demo does not send or save messages.";
      form.reset();
    });
    document.querySelector("[data-newsletter-form]")?.addEventListener("submit", event => {
      event.preventDefault();
      const feedback = document.querySelector("[data-newsletter-feedback]");
      if (feedback) feedback.textContent = "Thanks for joining us. This demo form does not store email addresses.";
      event.currentTarget.reset();
    });
    document.querySelector("[data-checkout-form]")?.addEventListener("submit", event => {
      event.preventDefault();
      const form = event.currentTarget;
      const error = document.querySelector("[data-checkout-error]");
      if (!cart.length) {
        if (error) error.textContent = "Add something to your bag before continuing.";
        return;
      }
      if (!form.checkValidity()) {
        if (error) error.textContent = "Please complete the required fields to see the demo confirmation.";
        form.reportValidity();
        return;
      }
      if (error) error.textContent = "";
      form.hidden = true;
      document.querySelector("[data-order-success]")?.removeAttribute("hidden");
      cart = [];
      persistCart();
      const editButton = document.querySelector("[data-back-to-bag]");
      if (editButton) editButton.disabled = true;
    });
  }

  function init() {
    renderHeaderCounts();
    renderCart();
    renderCheckout();
    renderFeatured();
    renderShop();
    renderProductPage();
    initEvents();
  }

  init();
})();











