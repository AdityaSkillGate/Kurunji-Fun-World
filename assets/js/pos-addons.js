/**
 * pos-addons.js
 * Logic for Retail & F&B Add-ons POS Module (Unified Single Page)
 */

let cart = []; // Array of { id, name, category, price, defaultPrice, taxRate, qty, total }
let appliedCoupon = null;
let appliedDiscount = 0;
let appliedBonus = 0;
let pendingProduct = null;
let pendingQty = 1;
let defaultAddonPrice = 0;
let pendingCustomPrice = 0;
let socksInventory = { itemId: 'PROD-01', name: 'Grip Socks', stock: 100, unitPrice: 105, lowStockAlert: 20 };
let socksLogs = [];

function onAddonModalPriceChange() {
    const el = document.getElementById('modal-custom-price');
    if (el) {
        const val = parseFloat(el.value);
        pendingCustomPrice = (!isNaN(val) && val >= 0) ? val : defaultAddonPrice;
    }
    updateAddonModalSubtotal();
}

function resetAddonModalPrice() {
    pendingCustomPrice = defaultAddonPrice;
    const el = document.getElementById('modal-custom-price');
    if (el) el.value = defaultAddonPrice;
    updateAddonModalSubtotal();
}

function updateAddonModalSubtotal() {
    const priceEl = document.getElementById('qty-modal-price');
    const subEl = document.getElementById('modal-addon-subtotal');
    if (priceEl) priceEl.textContent = `₹${pendingCustomPrice} / item`;
    if (subEl) subEl.textContent = `₹${pendingQty * pendingCustomPrice}`;
}

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Enforce Auth
    const session = await requireStaffAuth();
    if (!session) return;
    
    const appBody = document.getElementById('app-body');
    if (appBody) appBody.classList.remove('hidden');

    // 2. Load Socks Inventory & Products
    await loadSocksInventory();
    loadProducts();

    // 3. UI Handlers
    function onEl(id, evt, fn) {
        const el = document.getElementById(id);
        if (el) el.addEventListener(evt, fn);
    }

    onEl('confirm-btn', 'click', processBilling);
    onEl('complete-btn', 'click', processBilling);
    onEl('review-cancel-btn', 'click', () => {
        const m = document.getElementById('review-modal');
        if (m) m.classList.add('hidden');
    });
    onEl('review-confirm-btn', 'click', executeOrder);
    onEl('clear-cart-btn', 'click', () => {
        if (confirm("Clear all items from this transaction?")) {
            cart = [];
            updateCartUI();
        }
    });

    // Qty Modal Handlers
    onEl('modal-qty-minus', 'click', () => updatePendingQty(-1));
    onEl('modal-qty-plus', 'click', () => updatePendingQty(1));
    onEl('modal-qty-cancel', 'click', () => {
        const qm = document.getElementById('qty-modal');
        if (qm) qm.classList.add('hidden');
        pendingProduct = null;
    });
    onEl('modal-qty-add', 'click', confirmAddToCart);
    
    onEl('print-btn', 'click', () => window.print());
    onEl('new-txn-btn', 'click', () => window.location.reload());

    // Payment Method Selection (Single & 2-Way Split)
    if (typeof POSSplitPayment !== 'undefined') {
        POSSplitPayment.init(() => {
            const totalCost = cart.reduce((sum, item) => sum + item.total, 0);
            return Math.max(0, totalCost - appliedDiscount);
        });
    } else {
        document.querySelectorAll('.payment-method-card').forEach(card => {
            card.addEventListener('click', function() {
                if (this.querySelector('input[disabled]')) return;
                document.querySelectorAll('.payment-method-card').forEach(c => {
                    c.classList.remove('border-primary', 'bg-blue-50/70', 'text-primary');
                    c.classList.add('border-slate-200', 'text-slate-700');
                    const radio = c.querySelector('input[type="radio"]');
                    if (radio) radio.checked = false;
                });
                this.classList.remove('border-slate-200', 'text-slate-700');
                this.classList.add('border-primary', 'bg-blue-50/70', 'text-primary');
                const r = this.querySelector('input[type="radio"]');
                if (r) r.checked = true;
            });
        });
    }

    // Coupon Apply
    const applyBtn = document.getElementById('apply-coupon-btn');
    if (applyBtn) {
        applyBtn.addEventListener('click', async () => {
            const codeInput = document.getElementById('coupon-code');
            const msgBox = document.getElementById('coupon-msg');
            const code = codeInput ? codeInput.value.trim().toUpperCase() : "";
            
            if (!code) {
                if (msgBox) {
                    msgBox.textContent = "Enter a code";
                    msgBox.className = "text-xs font-bold mt-1 text-red-600";
                    msgBox.classList.remove('hidden');
                }
                appliedCoupon = null;
                appliedDiscount = 0;
                appliedBonus = 0;
                updateCartUI();
                return;
            }
            
            if (msgBox) {
                msgBox.textContent = "Checking...";
                msgBox.className = "text-xs font-bold mt-1 text-slate-500";
                msgBox.classList.remove('hidden');
            }
            
            const subtotal = cart.reduce((sum, item) => sum + item.total, 0);
            try {
                const res = await validateCoupon(code, subtotal, "SPECIFIC_PRODUCT", "ALL", "", false);
                if (res && res.status === 'success' && res.coupon && res.coupon.valid) {
                    appliedCoupon = res.coupon;
                    appliedDiscount = res.coupon.discount || 0;
                    appliedBonus = res.coupon.bonusPoints || 0;
                    
                    let msg = "Applied!";
                    if (appliedDiscount > 0) msg += ` -₹${appliedDiscount}`;
                    if (appliedBonus > 0) msg += ` +${appliedBonus} pts`;
                    
                    if (msgBox) {
                        msgBox.textContent = msg;
                        msgBox.className = "text-xs font-bold mt-1 text-green-600";
                    }
                } else {
                    appliedCoupon = null;
                    appliedDiscount = 0;
                    appliedBonus = 0;
                    if (msgBox) {
                        msgBox.textContent = res ? res.message || "Invalid coupon" : "Invalid coupon";
                        msgBox.className = "text-xs font-bold mt-1 text-red-600";
                    }
                }
                updateCartUI();
            } catch (e) {
                if (msgBox) {
                    msgBox.textContent = "Error validating";
                    msgBox.className = "text-xs font-bold mt-1 text-red-600";
                }
            }
        });
    }

    // Customer Lookup
    const phoneInput = document.getElementById('cust-phone');
    if (phoneInput) {
        phoneInput.addEventListener('blur', async () => {
            const phone = phoneInput.value.trim();
            if (phone.length >= 10) {
                try {
                    const res = await fetchCustomerByPhone(phone);
                    if (res && res.status === 'success' && res.customer) {
                        const nameInput = document.getElementById('cust-name');
                        if (nameInput && !nameInput.value) {
                            nameInput.value = res.customer.name;
                        }
                    }
                } catch (e) {}
            }
        });
    }
});

function isSocksProduct(prod) {
    if (!prod) return false;
    const id = String(prod.ProductID || prod.id || '').toUpperCase();
    const name = String(prod.Name || prod.name || '').toLowerCase();
    return id === 'PROD-01' || name.includes('socks');
}

async function loadSocksInventory() {
    try {
        if (typeof fetchSocksInventory === 'function') {
            const res = await fetchSocksInventory();
            if (res && res.status === 'success' && res.inventory) {
                socksInventory = res.inventory;
                socksLogs = Array.isArray(res.logs) ? res.logs : [];
            }
        }
    } catch (e) {
        console.warn('Could not fetch socks inventory:', e);
    }
    renderSocksInventoryBar();
}

function renderSocksInventoryBar() {
    const stockEl = document.getElementById('socks-stock-count');
    const badgeEl = document.getElementById('socks-stock-badge');
    const priceEl = document.getElementById('socks-default-price');
    const stock = parseInt(socksInventory.stock, 10) || 0;
    const lowAlert = parseInt(socksInventory.lowStockAlert, 10) || 20;
    const unitPrice = parseFloat(socksInventory.unitPrice) || 105;

    if (stockEl) stockEl.textContent = stock;
    if (priceEl) priceEl.textContent = `₹${unitPrice}`;
    if (badgeEl) {
        if (stock <= 0) {
            badgeEl.textContent = 'Out of Stock';
            badgeEl.className = 'px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700';
        } else if (stock <= lowAlert) {
            badgeEl.textContent = 'Low Stock';
            badgeEl.className = 'px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800';
        } else {
            badgeEl.textContent = 'In Stock';
            badgeEl.className = 'px-2 py-0.5 rounded-full text-xs font-bold bg-green-100 text-green-700';
        }
    }
}

function openSocksInventoryModal() {
    const modal = document.getElementById('socks-inventory-modal');
    if (!modal) return;
    const curStock = document.getElementById('inv-modal-current-stock');
    const curPrice = document.getElementById('inv-modal-current-price');
    const priceInput = document.getElementById('inv-socks-price');
    const lowInput = document.getElementById('inv-socks-low-alert');
    const qtyInput = document.getElementById('inv-socks-qty');
    const msgBox = document.getElementById('inv-modal-msg');

    if (curStock) curStock.textContent = socksInventory.stock || 0;
    if (curPrice) curPrice.textContent = `₹${socksInventory.unitPrice || 105}`;
    if (priceInput) priceInput.value = socksInventory.unitPrice || 105;
    if (lowInput) lowInput.value = socksInventory.lowStockAlert || 20;
    if (qtyInput) qtyInput.value = 0;
    if (msgBox) msgBox.classList.add('hidden');

    renderSocksLogsList();
    modal.classList.remove('hidden');
}

function closeSocksInventoryModal() {
    const modal = document.getElementById('socks-inventory-modal');
    if (modal) modal.classList.add('hidden');
}

function quickAddSocksQty(val) {
    const qtyInput = document.getElementById('inv-socks-qty');
    if (!qtyInput) return;
    const cur = parseInt(qtyInput.value, 10) || 0;
    qtyInput.value = cur + val;
}

function renderSocksLogsList() {
    const listEl = document.getElementById('socks-logs-list');
    if (!listEl) return;
    if (!socksLogs || socksLogs.length === 0) {
        listEl.innerHTML = '<div class="text-slate-400 italic">No recent stock logs.</div>';
        return;
    }
    listEl.innerHTML = socksLogs.map(log => {
        const dt = log.timestamp ? new Date(log.timestamp).toLocaleString('en-IN') : '';
        const sign = log.changeQty > 0 ? `+${log.changeQty}` : `${log.changeQty}`;
        const clr = log.changeQty > 0 ? 'text-green-700' : (log.changeQty < 0 ? 'text-red-600' : 'text-slate-700');
        return `<div class="flex justify-between items-center border-b border-slate-200 py-1">
            <div>
                <span class="font-bold ${clr}">${sign} pairs</span>
                <span class="text-slate-500">(${log.reason}${log.billId ? ' ' + log.billId : ''})</span>
            </div>
            <div class="text-right text-[10px] text-slate-500">Stock: <strong>${log.stockAfter}</strong><br/>${dt}</div>
        </div>`;
    }).join('');
}

async function saveSocksInventory() {
    const mode = document.getElementById('inv-socks-mode')?.value || 'ADD';
    const qty = parseInt(document.getElementById('inv-socks-qty')?.value, 10) || 0;
    const unitPrice = parseFloat(document.getElementById('inv-socks-price')?.value);
    const lowStockAlert = parseInt(document.getElementById('inv-socks-low-alert')?.value, 10);
    const reason = document.getElementById('inv-socks-reason')?.value || 'RESTOCK';
    const btn = document.getElementById('save-socks-inv-btn');
    const msgBox = document.getElementById('inv-modal-msg');

    if (btn) btn.disabled = true;
    try {
        const res = await updateSocksInventory({
            mode,
            qty,
            unitPrice: !isNaN(unitPrice) ? unitPrice : undefined,
            lowStockAlert: !isNaN(lowStockAlert) ? lowStockAlert : undefined,
            reason
        });
        if (res && res.status === 'success' && res.inventory) {
            socksInventory = res.inventory;
            if (Array.isArray(res.logs)) socksLogs = res.logs;
            renderSocksInventoryBar();
            renderSocksLogsList();
            loadProducts();
            if (msgBox) {
                msgBox.textContent = `Saved! Stock: ${socksInventory.stock} pairs, Default Price: ₹${socksInventory.unitPrice}`;
                msgBox.className = 'text-xs font-bold p-2 rounded-lg bg-green-100 text-green-800';
                msgBox.classList.remove('hidden');
            }
            const curStock = document.getElementById('inv-modal-current-stock');
            const curPrice = document.getElementById('inv-modal-current-price');
            if (curStock) curStock.textContent = socksInventory.stock;
            if (curPrice) curPrice.textContent = `₹${socksInventory.unitPrice}`;
        } else {
            throw new Error((res && res.message) || 'Failed to update inventory');
        }
    } catch (e) {
        if (msgBox) {
            msgBox.textContent = e.message;
            msgBox.className = 'text-xs font-bold p-2 rounded-lg bg-red-100 text-red-700';
            msgBox.classList.remove('hidden');
        }
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function loadProducts() {
    const grid = document.getElementById('product-grid');
    const loading = document.getElementById('loading-products') || document.getElementById('loading-items');
    
    try {
        const response = await fetchAddons();
        if (loading) loading.classList.add('hidden');
        
        if (grid && response && response.addons && response.addons.length > 0) {
            grid.innerHTML = '';
            response.addons.forEach(prod => {
                const card = document.createElement('div');
                const hasPrice = prod.Price !== null && prod.Price !== "";
                const isSocks = isSocksProduct(prod);
                let price = parseFloat(prod.Price) || 0;
                let taxRate = parseFloat(prod.TaxRate) || 0;
                let totalDisplay = Math.round((price + (price * taxRate / 100)) * 100) / 100;

                if (isSocks && socksInventory && socksInventory.unitPrice !== undefined) {
                    totalDisplay = parseFloat(socksInventory.unitPrice) || totalDisplay;
                    price = totalDisplay;
                    taxRate = 0;
                }
                
                if (hasPrice) {
                    const socksStock = parseInt(socksInventory.stock, 10) || 0;
                    const stockBadge = isSocks
                        ? `<span class="text-xs font-bold px-2 py-0.5 rounded-full ${socksStock <= 0 ? 'bg-red-100 text-red-700' : (socksStock <= (socksInventory.lowStockAlert || 20) ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-700')}">Stock: ${socksStock}</span>`
                        : '';
                    card.className = "bg-white border-2 border-slate-200 hover:border-primary rounded-xl p-3 cursor-pointer shadow-sm hover:shadow-md transition-all flex flex-col justify-between h-28 sm:h-32 active:scale-95 select-none group";
                    card.onclick = () => openQtyModal(prod, price, taxRate);
                    card.innerHTML = `
                        <div>
                            <div class="flex items-center justify-between gap-1">
                                <div class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">${prod.Category || 'Retail'}</div>
                                ${stockBadge}
                            </div>
                            <div class="font-bold text-slate-800 text-xs sm:text-sm line-clamp-1 group-hover:text-primary transition-colors mt-0.5">${prod.Name}</div>
                        </div>
                        <div class="flex justify-between items-end mt-1">
                            <div>
                                <div class="text-primary font-black bg-blue-50 py-0.5 px-2 rounded-lg text-xs sm:text-sm inline-block">
                                    ₹${totalDisplay}
                                </div>
                                ${isSocks ? '<div class="text-[10px] text-slate-500 font-semibold mt-0.5">Customizable ₹</div>' : ''}
                            </div>
                            <span class="material-symbols-outlined text-primary/70 group-hover:text-primary text-xl">add_circle</span>
                        </div>
                    `;
                }
                grid.appendChild(card);
            });
        }
    } catch (e) {
        console.error(e);
        if (loading) loading.textContent = "Error loading products.";
    }
}

function openQtyModal(prod, price, taxRate) {
    const unitWithTax = Math.round((price + (price * taxRate / 100)) * 100) / 100;
    defaultAddonPrice = unitWithTax;
    pendingCustomPrice = unitWithTax;

    pendingProduct = {
        id: prod.ProductID,
        name: prod.Name,
        category: prod.Category,
        price: price,
        taxRate: taxRate
    };

    const existing = cart.find(item => item.id === prod.ProductID);
    if (existing) {
        pendingQty = existing.qty || 1;
        if (existing.price !== undefined) pendingCustomPrice = parseFloat(existing.price);
    } else {
        pendingQty = 1;
    }
    
    const titleEl = document.getElementById('qty-modal-title');
    const inputEl = document.getElementById('modal-qty-input');
    const customPriceEl = document.getElementById('modal-custom-price');
    const qm = document.getElementById('qty-modal');
    
    if (titleEl) titleEl.textContent = prod.Name;
    if (inputEl) inputEl.value = pendingQty;
    if (customPriceEl) customPriceEl.value = pendingCustomPrice;
    updateAddonModalSubtotal();
    if (qm) qm.classList.remove('hidden');
}

function updatePendingQty(change) {
    let newQty = pendingQty + change;
    if (newQty >= 1 && newQty <= 50) {
        pendingQty = newQty;
        const el = document.getElementById('modal-qty-input');
        if (el) el.value = pendingQty;
        updateAddonModalSubtotal();
    }
}

function confirmAddToCart() {
    if (!pendingProduct) return;
    
    const priceInput = document.getElementById('modal-custom-price');
    if (priceInput) {
        const parsed = parseFloat(priceInput.value);
        if (!isNaN(parsed) && parsed >= 0) pendingCustomPrice = parsed;
    }
    const totalUnit = pendingCustomPrice;
    const existingIdx = cart.findIndex(item => item.id === pendingProduct.id);
    
    if (existingIdx >= 0) {
        cart[existingIdx].qty = pendingQty;
        cart[existingIdx].price = totalUnit;
        cart[existingIdx].total = Math.round((pendingQty * totalUnit) * 100) / 100;
    } else {
        cart.push({
            id: pendingProduct.id,
            name: pendingProduct.name,
            category: pendingProduct.category,
            price: totalUnit,
            defaultPrice: defaultAddonPrice,
            taxRate: pendingProduct.taxRate,
            qty: pendingQty,
            total: Math.round((pendingQty * totalUnit) * 100) / 100
        });
    }
    
    const qm = document.getElementById('qty-modal');
    if (qm) qm.classList.add('hidden');
    pendingProduct = null;
    
    updateCartUI();
}

function removeFromCart(idx) {
    cart.splice(idx, 1);
    updateCartUI();
}

function updateCartItemPrice(idx, val) {
    if (!cart[idx]) return;
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed >= 0) {
        cart[idx].price = parsed;
        cart[idx].total = Math.round((cart[idx].qty * parsed) * 100) / 100;
        const lineTotalEl = document.getElementById(`cart-line-total-${idx}`);
        if (lineTotalEl) lineTotalEl.textContent = `₹${cart[idx].total}`;
        const totalCost = cart.reduce((sum, item) => sum + item.total, 0);
        const finalTotal = Math.max(0, totalCost - appliedDiscount);
        const tcEl = document.getElementById('total-cost');
        if (tcEl) tcEl.textContent = `₹${finalTotal}`;
        if (typeof POSSplitPayment !== 'undefined') POSSplitPayment.syncTotal();
    }
}

function updateCartItemQty(idx, delta) {
    if (!cart[idx]) return;
    const nextQty = cart[idx].qty + delta;
    if (nextQty <= 0) {
        removeFromCart(idx);
        return;
    }
    cart[idx].qty = Math.min(50, nextQty);
    cart[idx].total = Math.round((cart[idx].qty * cart[idx].price) * 100) / 100;
    updateCartUI();
}

function updateCartUI() {
    const container = document.getElementById('cart-items');
    const emptyMsg = document.getElementById('empty-cart-msg');
    const clearBtn = document.getElementById('clear-cart-btn');
    const confirmBtn = document.getElementById('confirm-btn') || document.getElementById('complete-btn');
    
    if (container) {
        Array.from(container.children).forEach(child => { if (child.id !== 'empty-cart-msg') child.remove(); });
    }
    
    let totalCost = 0;
    
    if (cart.length === 0) {
        if (container && emptyMsg) { container.appendChild(emptyMsg); emptyMsg.classList.remove('hidden'); }
        if (clearBtn) clearBtn.classList.add('hidden');
        if (confirmBtn) {
            confirmBtn.disabled = true;
            confirmBtn.classList.add('opacity-50', 'cursor-not-allowed');
        }
    } else {
        if (emptyMsg) emptyMsg.classList.add('hidden');
        if (clearBtn) clearBtn.classList.remove('hidden');
        
        cart.forEach((item, idx) => {
            totalCost += item.total;
            if (container) {
                const div = document.createElement('div');
                div.className = "bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-wrap justify-between items-center gap-2";
                div.innerHTML = `
                    <div class="flex-1 min-w-[140px]">
                        <div class="font-bold text-slate-800 text-xs sm:text-sm leading-tight">${item.name}</div>
                        <div class="flex items-center gap-2 mt-1">
                            <div class="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                                <button type="button" onclick="updateCartItemQty(${idx}, -1)" class="px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-slate-100">-</button>
                                <span class="px-2 text-xs font-bold text-slate-800">${item.qty}</span>
                                <button type="button" onclick="updateCartItemQty(${idx}, 1)" class="px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-slate-100">+</button>
                            </div>
                            <div class="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-0.5">
                                <span class="text-xs font-bold text-slate-500">₹</span>
                                <input type="number" min="0" step="1" value="${item.price}" onchange="updateCartItemPrice(${idx}, this.value)" oninput="updateCartItemPrice(${idx}, this.value)" class="no-spinner w-20 text-right font-bold text-xs text-primary border-0 p-0 focus:ring-0 bg-transparent" title="Customize Unit Price" />
                            </div>
                        </div>
                    </div>
                    <div class="flex items-center gap-3">
                        <div id="cart-line-total-${idx}" class="font-bold text-primary text-sm">₹${item.total}</div>
                        <button type="button" class="text-slate-400 hover:text-red-500 p-1 transition-colors" onclick="removeFromCart(${idx})" title="Remove">
                            <span class="material-symbols-outlined text-base">delete</span>
                        </button>
                    </div>
                `;
                container.appendChild(div);
            }
        });
        
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.classList.remove('opacity-50', 'cursor-not-allowed');
        }
    }
    
    const finalTotal = Math.max(0, totalCost - appliedDiscount);
    const tcEl = document.getElementById('total-cost');
    if (tcEl) tcEl.textContent = `₹${finalTotal}`;
    if (typeof POSSplitPayment !== 'undefined') POSSplitPayment.syncTotal();
}

function processBilling() {
    if (cart.length === 0) return;
    
    let totalCost = cart.reduce((sum, item) => sum + item.total, 0);
    let finalPay = Math.max(0, totalCost - appliedDiscount);
    const errBox = document.getElementById('cart-error');
    if (errBox) errBox.classList.add('hidden');

    const payInfo = typeof POSSplitPayment !== 'undefined'
        ? POSSplitPayment.resolvePayment(finalPay)
        : { valid: true, paymentMethod: (document.querySelector('input[name="payment-method"]:checked')?.value || 'Cash'), paymentSplits: [] };

    if (!payInfo.valid) {
        if (errBox) {
            errBox.textContent = payInfo.error;
            errBox.classList.remove('hidden');
        }
        return;
    }

    let discountBlock = '';
    
    if (appliedDiscount > 0) {
        discountBlock = `<div class="flex justify-between text-green-600 font-semibold mb-2 text-sm"><span>Discount</span><span>-₹${appliedDiscount}</span></div>`;
    }
    
    let itemsHtml = '';
    cart.forEach(item => {
        itemsHtml += `<div class="flex justify-between text-slate-700 font-medium mb-1 text-sm">
            <span>${item.name} (x${item.qty} @ ₹${item.price})</span>
            <span>₹${item.total}</span>
        </div>`;
    });
    
    const paymentMethod = payInfo.paymentMethod;
    const billDateFmt = typeof POSBillDate !== 'undefined' ? POSBillDate.getFormattedDate() : new Date().toLocaleDateString('en-IN');

    const content = `
        <div class="space-y-4">
            <div class="bg-purple-50 border border-purple-100 p-4 rounded-xl">
                <div class="text-sm font-bold text-purple-800 mb-2">Retail &amp; Add-ons Order</div>
                <div class="flex justify-between text-slate-700 font-medium mb-2 pb-1.5 border-b border-purple-200 text-xs sm:text-sm">
                    <span>Bill Date</span>
                    <strong class="text-slate-900">${billDateFmt}</strong>
                </div>
                ${itemsHtml}
                <div class="flex justify-between text-slate-700 font-medium mt-2 pt-2 border-t border-purple-200 text-sm">
                    <span>Subtotal</span>
                    <span>₹${totalCost}</span>
                </div>
                ${discountBlock}
                <div class="flex justify-between text-xl font-bold text-slate-900 border-t border-purple-200 mt-2 pt-2">
                    <span>Total Payable</span>
                    <span class="text-primary">₹${finalPay}</span>
                </div>
                <div class="flex justify-between text-slate-700 font-medium text-sm mt-2 pt-2 border-t border-purple-200">
                    <span>Payment Mode</span>
                    <strong class="text-primary font-bold">${paymentMethod}</strong>
                </div>
            </div>
        </div>
    `;
    
    const rc = document.getElementById('review-content');
    const rm = document.getElementById('review-modal');
    if (rc) rc.innerHTML = content;
    if (rm) rm.classList.remove('hidden');
}

let isAddonsSubmitting = false;

async function executeOrder() {
    if (isAddonsSubmitting) return;
    if (cart.length === 0) return;

    const subtotal = cart.reduce((sum, item) => sum + item.total, 0);
    const finalPay = Math.max(0, subtotal - appliedDiscount);
    const errBox = document.getElementById('cart-error');
    if (errBox) errBox.classList.add('hidden');

    const payInfo = typeof POSSplitPayment !== 'undefined'
        ? POSSplitPayment.resolvePayment(finalPay)
        : { valid: true, paymentMethod: (document.querySelector('input[name="payment-method"]:checked')?.value || 'Cash'), paymentSplits: [] };

    if (!payInfo.valid) {
        if (errBox) {
            errBox.textContent = payInfo.error;
            errBox.classList.remove('hidden');
        }
        return;
    }

    isAddonsSubmitting = true;
    
    const btn = document.getElementById('review-confirm-btn');
    const confirmBtn = document.getElementById('confirm-btn') || document.getElementById('complete-btn');
    const spinner = document.getElementById('review-spinner') || document.getElementById('process-spinner');
    
    const paymentMethod = payInfo.paymentMethod;
    const customerName = document.getElementById('cust-name') ? document.getElementById('cust-name').value.trim() : "Walk-in Guest";
    const phone = document.getElementById('cust-phone') ? document.getElementById('cust-phone').value.trim() : "";
    
    if (btn) btn.disabled = true;
    if (confirmBtn) confirmBtn.disabled = true;
    if (spinner) { spinner.classList.remove('hidden'); spinner.classList.add('animate-spin'); }
    
    try {
        const billDate = typeof POSBillDate !== 'undefined' ? POSBillDate.getDateISO() : new Date().toLocaleDateString('en-CA');
        const payload = {
            clientTxnId: 'ADD-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5),
            billDate,
            items: cart,
            subtotal: subtotal,
            discount: appliedDiscount,
            total: finalPay,
            paymentMethod,
            paymentSplits: payInfo.paymentSplits,
            customerName: customerName || "Walk-in Guest",
            couponCode: document.getElementById("coupon-code") ? document.getElementById("coupon-code").value.trim().toUpperCase() : "",
            phone
        };
        
        const response = await processAddonsBilling(payload);
        
        if (response && response.status === 'success') {
            if (response.socksStock !== undefined && response.socksStock !== null) {
                socksInventory.stock = parseInt(response.socksStock, 10) || 0;
                try { localStorage.setItem('kurunji_socks_inventory', JSON.stringify(socksInventory)); } catch(e) {}
                renderSocksInventoryBar();
                loadProducts();
            } else {
                const socksSold = cart.filter(i => isSocksProduct(i)).reduce((s, i) => s + (parseInt(i.qty, 10) || 0), 0);
                if (socksSold > 0) {
                    socksInventory.stock = Math.max(0, (parseInt(socksInventory.stock, 10) || 0) - socksSold);
                    try { localStorage.setItem('kurunji_socks_inventory', JSON.stringify(socksInventory)); } catch(e) {}
                    renderSocksInventoryBar();
                    loadProducts();
                }
            }
            const rm = document.getElementById('review-modal');
            if (rm) rm.classList.add('hidden');
            showReceipt(response, paymentMethod);
        } else {
            throw new Error(response ? response.message || "Transaction failed" : "Transaction failed");
        }
    } catch (e) {
        if (errBox) {
            errBox.textContent = e.message;
            errBox.classList.remove('hidden');
        }
        if (btn) btn.disabled = false;
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = `<span>Confirm &amp; Bill</span> <span class="material-symbols-outlined text-base animate-spin hidden" id="review-spinner">progress_activity</span>`;
        }
    } finally {
        if (spinner) {
            spinner.classList.add('hidden');
            spinner.classList.remove('animate-spin');
        }
        setTimeout(() => { isAddonsSubmitting = false; }, 1500);
    }
}

window.onAddonModalPriceChange = onAddonModalPriceChange;
window.resetAddonModalPrice = resetAddonModalPrice;
window.openQtyModal = openQtyModal;
window.removeFromCart = removeFromCart;
window.updateCartItemPrice = updateCartItemPrice;
window.updateCartItemQty = updateCartItemQty;
window.openSocksInventoryModal = openSocksInventoryModal;
window.closeSocksInventoryModal = closeSocksInventoryModal;
window.quickAddSocksQty = quickAddSocksQty;
window.saveSocksInventory = saveSocksInventory;

function showReceipt(response, mode) {
    const offBadge = document.getElementById('receipt-offline-badge');
    if (offBadge) {
        if (response && response.offline) offBadge.classList.remove('hidden');
        else offBadge.classList.add('hidden');
    }
    
    const setT = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    const billDateStr = typeof POSBillDate !== 'undefined' ? POSBillDate.getFormattedDateTime() : new Date().toLocaleString('en-IN');
    setT('receipt-date', billDateStr);
    setT('receipt-bill', response.billId || 'B-ADD-' + Date.now());
    
    const itemsContainer = document.getElementById('receipt-items');
    if (itemsContainer) {
        itemsContainer.innerHTML = '';
        const items = response.items || cart;
        items.forEach(item => {
            const div = document.createElement('div');
            div.className = "flex justify-between font-semibold text-slate-800 text-xs";
            div.innerHTML = `
                <span>${item.name} <span class="text-slate-500 font-normal">x${item.qty}</span></span>
                <span>₹${item.total || (item.price * item.qty)}</span>
            `;
            itemsContainer.appendChild(div);
        });
    }
    
    setT('receipt-total', `₹${response.total || cart.reduce((s, i) => s + i.total, 0)}`);
    setT('receipt-mode', mode);
    
    const qrImg = document.getElementById('receipt-qr');
    if (qrImg) {
        const qrData = response.billId || 'B-ADD-' + Date.now();
        qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(qrData)}`;
    }
    
    const modal = document.getElementById('receipt-modal');
    if (modal) modal.classList.remove('hidden');
}

window.closeReceiptModal = function() {
    const modal = document.getElementById('receipt-modal');
    if (modal) modal.classList.add('hidden');
};
