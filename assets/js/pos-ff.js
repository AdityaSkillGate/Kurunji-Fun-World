
const DEFAULT_CHILD_PRICE = 599;
const DEFAULT_ADULT_PRICE = 899;

function onCustomPriceChange() {
    const cEl = document.getElementById('custom-child-price');
    const aEl = document.getElementById('custom-adult-price');
    
    if (cEl) {
        const val = parseFloat(cEl.value);
        childPrice = !isNaN(val) && val >= 0 ? val : DEFAULT_CHILD_PRICE;
        const cDisp = document.getElementById('child-price-display');
        if (cDisp) cDisp.textContent = '₹' + childPrice;
    }
    if (aEl) {
        const val = parseFloat(aEl.value);
        adultPrice = !isNaN(val) && val >= 0 ? val : DEFAULT_ADULT_PRICE;
        const aDisp = document.getElementById('adult-price-display');
        if (aDisp) aDisp.textContent = '₹' + adultPrice;
    }
    updateTotals();
}

function resetDefaultFFPrices() {
    childPrice = DEFAULT_CHILD_PRICE;
    adultPrice = DEFAULT_ADULT_PRICE;
    const cEl = document.getElementById('custom-child-price');
    const aEl = document.getElementById('custom-adult-price');
    if (cEl) cEl.value = DEFAULT_CHILD_PRICE;
    if (aEl) aEl.value = DEFAULT_ADULT_PRICE;
    const cDisp = document.getElementById('child-price-display');
    if (cDisp) cDisp.textContent = '₹' + DEFAULT_CHILD_PRICE;
    const aDisp = document.getElementById('adult-price-display');
    if (aDisp) aDisp.textContent = '₹' + DEFAULT_ADULT_PRICE;
    updateTotals();
}

window.onCustomPriceChange = onCustomPriceChange;
window.resetDefaultFFPrices = resetDefaultFFPrices;
window.selectFFDuration = selectFFDuration;
window.onFFDurationInput = onFFDurationInput;


/**
 * pos-ff.js
 * Logic for First Floor Direct Billing POS Module (Unified Single Page)
 */

let childPrice = 599;
let adultPrice = 899;
let childQty = 0;
let adultQty = 0;
let grandTotal = 0;
let selectedDuration = '1 Hour';
let appliedCoupon = null;
let appliedDiscount = 0;
let appliedBonus = 0;

function selectFFDuration(val, btnEl) {
    selectedDuration = val || '1 Hour';
    const inputEl = document.getElementById('ff-hours-input');
    if (inputEl) inputEl.value = selectedDuration;
    const badgeEl = document.getElementById('ff-hours-badge');
    if (badgeEl) badgeEl.textContent = selectedDuration;

    document.querySelectorAll('.ff-hour-pill').forEach(btn => {
        btn.classList.remove('border-2', 'border-primary', 'bg-blue-50', 'text-primary');
        btn.classList.add('border', 'border-slate-300', 'bg-white', 'text-slate-700');
    });
    if (btnEl) {
        btnEl.classList.remove('border', 'border-slate-300', 'bg-white', 'text-slate-700');
        btnEl.classList.add('border-2', 'border-primary', 'bg-blue-50', 'text-primary');
    }
}

function onFFDurationInput() {
    const inputEl = document.getElementById('ff-hours-input');
    const val = inputEl ? inputEl.value.trim() : '';
    selectedDuration = val || '1 Hour';
    const badgeEl = document.getElementById('ff-hours-badge');
    if (badgeEl) badgeEl.textContent = selectedDuration;

    document.querySelectorAll('.ff-hour-pill').forEach(btn => {
        btn.classList.remove('border-2', 'border-primary', 'bg-blue-50', 'text-primary');
        btn.classList.add('border', 'border-slate-300', 'bg-white', 'text-slate-700');
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Enforce Auth
    const session = await requireStaffAuth();
    if (!session) return;
    
    const appBody = document.getElementById('app-body');
    if (appBody) appBody.classList.remove('hidden');

    // 2. Load Pricing
    loadPricing();

    // 3. UI Event Listeners
    function onEl(id, evt, fn) {
        const el = document.getElementById(id);
        if (el) el.addEventListener(evt, fn);
    }

    onEl('complete-btn', 'click', handleBillingSubmit);
    onEl('confirm-btn', 'click', handleBillingSubmit);
    onEl('review-cancel-btn', 'click', () => {
        const m = document.getElementById('review-modal');
        if (m) m.classList.add('hidden');
    });
    // onEl('review-confirm-btn', 'click', executeOrder); // handled by inline onclick with debounce
    
    onEl('print-btn', 'click', () => window.print());
    onEl('new-txn-btn', 'click', () => window.location.reload());

    // Payment Method Selection (Single & 2-Way Split)
    if (typeof POSSplitPayment !== 'undefined') {
        POSSplitPayment.init(() => grandTotal);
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

    // Coupon Apply Logic
    const applyBtn = document.getElementById('apply-coupon-btn');
    if (applyBtn) {
        applyBtn.addEventListener('click', async () => {
            const codeInput = document.getElementById('coupon-code');
            const msgBox = document.getElementById('coupon-msg');
            const code = codeInput ? codeInput.value.trim().toUpperCase() : "";
            
            if (!code) {
                if (msgBox) {
                    msgBox.textContent = "Enter a code";
                    msgBox.className = "text-xs font-bold mt-1.5 text-red-600";
                    msgBox.classList.remove('hidden');
                }
                appliedCoupon = null;
                appliedDiscount = 0;
                appliedBonus = 0;
                updateTotals();
                return;
            }
            
            if (msgBox) {
                msgBox.textContent = "Checking...";
                msgBox.className = "text-xs font-bold mt-1.5 text-slate-500";
                msgBox.classList.remove('hidden');
            }
            
            const subtotal = (childQty * childPrice) + (adultQty * adultPrice);
            try {
                const res = await validateCoupon(code, subtotal, "FIRST_FLOOR", "ALL", "", false);
                if (res && res.status === 'success' && res.coupon && res.coupon.valid) {
                    appliedCoupon = res.coupon;
                    appliedDiscount = res.coupon.discount || 0;
                    appliedBonus = res.coupon.bonusPoints || 0;
                    
                    let msg = "Applied!";
                    if (appliedDiscount > 0) msg += ` -₹${appliedDiscount}`;
                    if (appliedBonus > 0) msg += ` +${appliedBonus} pts`;
                    
                    if (msgBox) {
                        msgBox.textContent = msg;
                        msgBox.className = "text-xs font-bold mt-1.5 text-green-600";
                    }
                } else {
                    appliedCoupon = null;
                    appliedDiscount = 0;
                    appliedBonus = 0;
                    if (msgBox) {
                        msgBox.textContent = res ? res.message || "Invalid coupon" : "Invalid coupon";
                        msgBox.className = "text-xs font-bold mt-1.5 text-red-600";
                    }
                }
                updateTotals();
            } catch (e) {
                if (msgBox) {
                    msgBox.textContent = "Error validating";
                    msgBox.className = "text-xs font-bold mt-1.5 text-red-600";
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

async function loadPricing() {
    const loading = document.getElementById('loading-pricing');
    const selection = document.getElementById('ticket-selection');
    
    try {
        const response = await fetchFirstFloorPricing();
        if (response && response.status === 'success' && response.pricing) {
            childPrice = parseFloat(response.pricing.childPrice) || 599;
            adultPrice = parseFloat(response.pricing.adultPrice) || 899;
            
            const cpEl = document.getElementById('child-price-display');
            const apEl = document.getElementById('adult-price-display');
            const actEl = document.getElementById('ff-activities');
            
            if (cpEl) cpEl.textContent = `₹${childPrice}`;
            if (apEl) apEl.textContent = `₹${adultPrice}`;
            if (actEl && response.pricing.activities) actEl.textContent = `Includes: ${response.pricing.activities}`;
        }
    } catch (e) {
        console.warn("Using default pricing:", e);
    } finally {
        if (loading) loading.classList.add('hidden');
        if (selection) selection.classList.remove('hidden');
        updateTotals();
    }
}

function updateQty(type, change) {
    if (type === 'child') {
        let n = childQty + change;
        if (n >= 0 && n <= 50) childQty = n;
        const el = document.getElementById('child-qty');
        if (el) el.value = childQty;
    } else {
        let n = adultQty + change;
        if (n >= 0 && n <= 50) adultQty = n;
        const el = document.getElementById('adult-qty');
        if (el) el.value = adultQty;
    }
    updateTotals();
}

function updateTotals() {
    const cTotal = childQty * childPrice;
    const aTotal = adultQty * adultPrice;
    const subtotal = cTotal + aTotal;
    grandTotal = Math.max(0, subtotal - appliedDiscount);
    
    const setT = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    setT('summary-child-qty', childQty);
    setT('summary-child-total', `₹${cTotal}`);
    setT('summary-adult-qty', adultQty);
    setT('summary-adult-total', `₹${aTotal}`);
    setT('subtotal-display', `₹${subtotal}`);
    setT('summary-subtotal', `₹${subtotal}`);
    setT('grand-total-display', `₹${grandTotal}`);
    if (typeof POSSplitPayment !== 'undefined') POSSplitPayment.syncTotal();
    
    const completeBtn = document.getElementById('complete-btn') || document.getElementById('confirm-btn');
    const reviewConfirmBtn = document.getElementById('review-confirm-btn');
    
    if (subtotal > 0) {
        if (completeBtn) {
            completeBtn.disabled = false;
            completeBtn.classList.remove('opacity-50', 'cursor-not-allowed');
        }
        if (reviewConfirmBtn) {
            reviewConfirmBtn.disabled = false;
            reviewConfirmBtn.classList.remove('opacity-50', 'cursor-not-allowed');
        }
    } else {
        if (completeBtn) {
            completeBtn.disabled = true;
            completeBtn.classList.add('opacity-50', 'cursor-not-allowed');
        }
        if (reviewConfirmBtn) {
            reviewConfirmBtn.disabled = true;
            reviewConfirmBtn.classList.add('opacity-50', 'cursor-not-allowed');
        }
    }
}

function handleBillingSubmit() {
    const subtotal = (childQty * childPrice) + (adultQty * adultPrice);
    if (subtotal === 0) return;
    
    grandTotal = Math.max(0, subtotal - appliedDiscount);
    const errBox = document.getElementById('cart-error') || document.getElementById('error-msg');
    if (errBox) errBox.classList.add('hidden');

    const payInfo = typeof POSSplitPayment !== 'undefined'
        ? POSSplitPayment.resolvePayment(grandTotal)
        : { valid: true, paymentMethod: (document.querySelector('input[name="payment-method"]:checked')?.value || 'Cash'), paymentSplits: [] };

    if (!payInfo.valid) {
        if (errBox) {
            errBox.textContent = payInfo.error;
            errBox.classList.remove('hidden');
        }
        return;
    }

    const hoursInput = document.getElementById('ff-hours-input');
    const duration = (hoursInput && hoursInput.value.trim()) ? hoursInput.value.trim() : (selectedDuration || '1 Hour');
    selectedDuration = duration;
    
    let discountBlock = '';
    if (appliedDiscount > 0) {
        discountBlock = `<div class="flex justify-between text-green-600 font-semibold mb-2 text-sm"><span>Discount</span><span>-₹${appliedDiscount}</span></div>`;
    }
    
    const paymentMethod = payInfo.paymentMethod;
    const billDateFmt = typeof POSBillDate !== 'undefined' ? POSBillDate.getFormattedDate() : new Date().toLocaleDateString('en-IN');
    
    const content = `
        <div class="space-y-4">
            <div class="bg-orange-50 border border-orange-100 p-4 rounded-xl">
                <div class="text-sm font-bold text-orange-800 mb-2">First Floor Access Tickets</div>
                <div class="flex justify-between text-slate-700 font-medium mb-1 text-sm">
                    <span>Bill Date</span>
                    <strong class="text-slate-900 font-bold">${billDateFmt}</strong>
                </div>
                <div class="flex justify-between text-slate-700 font-medium mb-1 text-sm">
                    <span>Play Timing / Hours</span>
                    <strong class="text-orange-700 font-bold">${duration}</strong>
                </div>
                <div class="flex justify-between text-slate-700 font-medium mb-1 text-sm">
                    <span>Child Tickets (${childQty})</span>
                    <span>₹${childQty * childPrice}</span>
                </div>
                <div class="flex justify-between text-slate-700 font-medium mb-1 text-sm">
                    <span>Adult Tickets (${adultQty})</span>
                    <span>₹${adultQty * adultPrice}</span>
                </div>
                <div class="flex justify-between text-slate-700 font-medium mb-1 text-sm pt-1 border-t border-orange-200/60">
                    <span>Payment Mode</span>
                    <strong class="text-primary font-bold text-right">${paymentMethod}</strong>
                </div>
                <div class="flex justify-between text-slate-700 font-medium mt-2 pt-2 border-t border-orange-200 text-sm">
                    <span>Subtotal</span>
                    <span>₹${subtotal}</span>
                </div>
                ${discountBlock}
                <div class="flex justify-between text-xl font-bold text-slate-900 border-t border-orange-200 mt-2 pt-2">
                    <span>Total Payable</span>
                    <span class="text-primary">₹${grandTotal}</span>
                </div>
            </div>
        </div>
    `;
    
    const rc = document.getElementById('review-content');
    const rm = document.getElementById('review-modal');
    if (rc) rc.innerHTML = content;
    if (rm) rm.classList.remove('hidden');
}

let isFFSubmitting = false;

async function executeOrder() {
    if (isFFSubmitting) return;
    if (childQty === 0 && adultQty === 0) return;

    const subtotal = (childQty * childPrice) + (adultQty * adultPrice);
    const finalTotal = Math.max(0, subtotal - appliedDiscount);
    const errBox = document.getElementById('cart-error') || document.getElementById('error-msg');
    if (errBox) errBox.classList.add('hidden');

    const payInfo = typeof POSSplitPayment !== 'undefined'
        ? POSSplitPayment.resolvePayment(finalTotal)
        : { valid: true, paymentMethod: (document.querySelector('input[name="payment-method"]:checked')?.value || 'Cash'), paymentSplits: [] };

    if (!payInfo.valid) {
        if (errBox) {
            errBox.textContent = payInfo.error;
            errBox.classList.remove('hidden');
        }
        return;
    }
    
    isFFSubmitting = true;
    
    const btn = document.getElementById('review-confirm-btn');
    const completeBtn = document.getElementById('complete-btn');
    const spinner = document.getElementById('processing-spinner');
    const reviewSpinner = document.getElementById('review-spinner');
    
    const paymentMethod = payInfo.paymentMethod;
    const hoursInput = document.getElementById('ff-hours-input');
    const duration = (hoursInput && hoursInput.value.trim()) ? hoursInput.value.trim() : (selectedDuration || '1 Hour');
    const customerName = document.getElementById('cust-name') ? document.getElementById('cust-name').value.trim() : "";
    const phone = document.getElementById('cust-phone') ? document.getElementById('cust-phone').value.trim() : "";
    const couponCode = document.getElementById("coupon-code") ? document.getElementById("coupon-code").value.trim().toUpperCase() : "";
    
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span>Processing Bill...</span> <span class="material-symbols-outlined text-base animate-spin">progress_activity</span>`;
    }
    if (completeBtn) completeBtn.disabled = true;
    if (spinner) { spinner.classList.remove('hidden'); spinner.classList.add('animate-spin'); }
    if (reviewSpinner) { reviewSpinner.classList.remove('hidden'); }
    
    try {
        const billDate = typeof POSBillDate !== 'undefined' ? POSBillDate.getDateISO() : new Date().toLocaleDateString('en-CA');
        const payload = {
            clientTxnId: 'FF-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            billDate,
            childQty,
            adultQty,
            childPrice,
            adultPrice,
            duration,
            subtotal,
            total: finalTotal,
            paymentMethod,
            paymentSplits: payInfo.paymentSplits,
            customerName: customerName || "Walk-in Customer",
            phone,
            couponCode,
            discount: appliedDiscount
        };
        
        const response = await processFirstFloorBilling(payload);
        
        if (response && response.status === 'success') {
            const rm = document.getElementById('review-modal');
            if (rm) rm.classList.add('hidden');
            showReceipt(response, paymentMethod, duration);
        } else {
            throw new Error(response ? response.message || "Transaction failed" : "Transaction failed");
        }
    } catch (e) {
        if (errBox) {
            errBox.textContent = e.message;
            errBox.classList.remove('hidden');
        }
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<span>Confirm &amp; Bill</span> <span class="material-symbols-outlined text-base animate-spin hidden" id="review-spinner">progress_activity</span>`;
        }
        if (completeBtn) completeBtn.disabled = false;
    } finally {
        if (spinner) {
            spinner.classList.add('hidden');
            spinner.classList.remove('animate-spin');
        }
        setTimeout(() => { isFFSubmitting = false; }, 1500);
    }
}

function showReceipt(response, mode, duration) {
    const offBadge = document.getElementById('receipt-offline-badge');
    if (offBadge) {
        if (response && response.offline) offBadge.classList.remove('hidden');
        else offBadge.classList.add('hidden');
    }
    
    const setT = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    const cTotal = childQty * childPrice;
    const aTotal = adultQty * adultPrice;
    const computedTotal = Math.max(0, (cTotal + aTotal) - appliedDiscount);
    const finalBillTotal = (response && response.total !== undefined && response.total > 0) ? response.total : computedTotal;
    const finalDuration = duration || selectedDuration || '1 Hour';

    const billDateStr = typeof POSBillDate !== 'undefined' ? POSBillDate.getFormattedDateTime() : new Date().toLocaleString('en-IN');
    setT('receipt-date', billDateStr);
    setT('receipt-bill', response.billId || generateClientBillId('FF'));
    setT('receipt-duration', finalDuration);
    setT('receipt-c-qty', childQty);
    setT('receipt-c-total', `₹${cTotal}`);
    setT('receipt-a-qty', adultQty);
    setT('receipt-a-total', `₹${aTotal}`);
    setT('receipt-total', `₹${finalBillTotal}`);
    setT('receipt-mode', mode);
    
    const childRow = document.getElementById('receipt-child-row');
    const adultRow = document.getElementById('receipt-adult-row');
    if (childRow) childRow.style.display = childQty > 0 ? 'flex' : 'none';
    if (adultRow) adultRow.style.display = adultQty > 0 ? 'flex' : 'none';
    
    const qrContainer = document.getElementById('qr-container');
    if (qrContainer) qrContainer.classList.remove('hidden');

    const qrImg = document.getElementById('receipt-qr');
    if (qrImg) {
        const qrData = response.billId || 'B-FF-' + Date.now();
        qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(qrData)}`;
    }
    
    const modal = document.getElementById('receipt-modal');
    if (modal) modal.classList.remove('hidden');
}

window.closeReceiptModal = function() {
    const modal = document.getElementById('receipt-modal');
    if (modal) modal.classList.add('hidden');
};


// Expose globally for HTML onclick handlers
window.handleBillingSubmit = handleBillingSubmit;
window.executeOrder = executeOrder;
window.updateQty = updateQty;
window.onCustomPriceChange = onCustomPriceChange;
window.resetDefaultFFPrices = resetDefaultFFPrices;
window.selectFFDuration = selectFFDuration;
window.onFFDurationInput = onFFDurationInput;
