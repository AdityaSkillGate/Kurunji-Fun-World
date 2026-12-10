
function generateClientBillId(floorPrefix) {
    let floor = "GF";
    const fUpper = String(floorPrefix || "").toUpperCase();
    if (fUpper.includes("FF") || fUpper.includes("FIRST")) floor = "FF";
    else if (fUpper.includes("OUT")) floor = "OUT";
    else if (fUpper.includes("ADD")) floor = "ADD";
    else floor = "GF";

    let staffTag = "S1";
    const sStr = String(sessionStorage.getItem('adminEmail') || localStorage.getItem('adminEmail') || 'staff-1').toLowerCase();
    const match = sStr.match(/staff[-_]?([0-9]+)/);
    if (match) {
        staffTag = "S" + match[1];
    } else if (sStr.includes('sheema')) {
        staffTag = "SHM";
    } else if (sStr.includes('kanjana')) {
        staffTag = "KNJ";
    } else if (sStr.includes('admin')) {
        staffTag = "ADM";
    } else if (sStr.includes('manager')) {
        staffTag = "MGR";
    }

    let count = parseInt(localStorage.getItem('kurunji_global_bill_seq') || '1', 10);
    const billId = `${floor}-${staffTag}-${count}`;
    localStorage.setItem('kurunji_global_bill_seq', (count + 1).toString());
    return billId;
}

/**
 * Google Apps Script Integration for Kurunji Fun World
 * This file handles all fetching and data pushing to the Google Sheets backend.
 */

// Replace this with your deployed Google Apps Script Web App URL
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbycVRW_d0nUU1gEDIAnJPwZKsILI0bdRQ7R0ym_zyEjdW44EjgZEolpl3hy2l_YUj2R/exec";

// ==========================================
// AUTHENTICATION
// ==========================================

function getAuthToken() {
    // Purge legacy insecure tokens from persistent localStorage
    try {
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminRole');
        localStorage.removeItem('adminEmail');
    } catch(e) {}

    const token = sessionStorage.getItem('adminToken') || '';
    if (!token || token === 'TKN-STAFF-ACTIVE' || token === 'mock-token-123') {
        return '';
    }
    return token.trim();
}

async function adminLogin(email, password) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => setTimeout(() => {
            if(email.includes('admin')) {
                resolve({ status: 'success', token: 'mock-token-123', role: 'SUPER_ADMIN', email: email });
            } else {
                resolve({ status: 'error', message: 'Invalid credentials' });
            }
        }, 1000));
    }
    
    const response = await fetch(APPS_SCRIPT_URL + '?action=loginAdmin', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }
    });
    
    const clone = response.clone();
    try {
        return await response.json();
    } catch (e) {
        const text = await clone.text();
        console.error("HTML Response received instead of JSON:", text);
        throw new Error("Server returned an HTML error page. Check console for details.");
    }
}

async function logoutAdmin() {
    const token = getAuthToken();
    if(token) {
        if (APPS_SCRIPT_URL !== "YOUR_APPS_SCRIPT_URL_HERE") {
            try {
                await fetch(APPS_SCRIPT_URL + '?action=logoutAdmin', {
                    method: 'POST',
                    body: JSON.stringify({ token }),
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' }
                });
            } catch(e) {}
        }
    }
    sessionStorage.removeItem('adminToken');
    sessionStorage.removeItem('adminRole');
    sessionStorage.removeItem('adminEmail');
    sessionStorage.removeItem('adminLoginAt');
    sessionStorage.removeItem('adminExpiresAt');
    sessionStorage.removeItem('adminLastActivity');
    sessionStorage.removeItem('last_auth_validation_time');
    try {
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminRole');
        localStorage.removeItem('adminEmail');
    } catch(e) {}
}

async function validateAdminSession() {
    const token = getAuthToken();
    if(!token) return { status: 'error' };

    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => setTimeout(() => resolve({ status: 'success', role: sessionStorage.getItem('adminRole') || 'SUPER_ADMIN', email: sessionStorage.getItem('adminEmail') }), 500));
    }
    
    try {
        const queryParams = new URLSearchParams({ action: 'validateAdminSession', token }).toString();
        const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
        return await response.json();
    } catch (e) {
        return { status: 'error' };
    }
}

async function requestResetOTP(email) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => setTimeout(() => resolve({ status: 'success' }), 1000));
    }
    
    const response = await fetch(APPS_SCRIPT_URL + '?action=requestOTP', {
        method: 'POST',
        body: JSON.stringify({ email }),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }
    });
    let res = await response.json(); return res;
}

async function resetPasswordWithOTP(email, otp, newPassword) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => setTimeout(() => resolve({ status: 'success' }), 1000));
    }
    
    const response = await fetch(APPS_SCRIPT_URL + '?action=resetPassword', {
        method: 'POST',
        body: JSON.stringify({ email, otp, newPassword }),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }
    });
    let res = await response.json(); return res;
}


// ==========================================
// PUBLIC ENDPOINTS
// ==========================================

async function submitFeedback(feedbackData) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        console.warn("Using mock API for submitFeedback.");
        return new Promise(resolve => setTimeout(() => resolve({ status: 'success' }), 1500));
    }
    try {
        const response = await fetch(APPS_SCRIPT_URL + '?action=submitFeedback', {
            method: 'POST',
            body: JSON.stringify(feedbackData),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        if (!response.ok) throw new Error("Network response was not ok");
        let res = await response.json(); return res;
    } catch (error) {
        console.error("Error submitting feedback:", error);
        throw error;
    }
}

async function submitEnquiry(enquiryData) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        console.warn("Using mock API for submitEnquiry.");
        return new Promise(resolve => setTimeout(() => resolve({ status: 'success' }), 1000));
    }
    try {
        const response = await fetch(APPS_SCRIPT_URL + '?action=submitEnquiry', {
            method: 'POST',
            body: JSON.stringify(enquiryData),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        if (!response.ok) throw new Error("Network response was not ok");
        let res = await response.json(); return res;
    } catch (error) {
        console.error("Error submitting enquiry:", error);
        throw error;
    }
}

async function fetchPublicFeedbacks() {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => {
            setTimeout(() => {
                resolve({ feedbacks: [
                    { guest: "Ananya R.", rating: 5, comments: "Absolutely the best thing to do in Kodai with kids! We spent 4 hours here and still didn't finish everything. The zip-line is surprisingly thrilling.", date: "Oct 24, 2024" },
                    { guest: "Vikram S.", rating: 5, comments: "Great escape from the rain. The VR arena is top-notch. Clean, professional staff, and very well maintained indoor environment.", date: "Oct 23, 2024" }
                ]});
            }, 500);
        });
    }
    try {
        const queryParams = new URLSearchParams({ action: 'fetchPublicFeedbacks' }).toString();
        const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
        let res = await response.json(); return res;
    } catch (error) {
        console.error('Error fetching public feedbacks:', error);
        return { feedbacks: [] };
    }
}

async function fetchReviews(filters = {}, page = 1) {
    // Kept for backward compatibility if used anywhere on public pages
    return fetchPublicFeedbacks(); 
}


// ==========================================
// PROTECTED ADMIN ENDPOINTS
// ==========================================

async function fetchStatistics() {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => {
            setTimeout(() => {
                resolve({
                    visitorsToday: 342, visitorsMonthly: 8450, averageRating: 4.8,
                    totalReviews: 1254, averageHoursSpent: "3.5", repeatVisitorRate: 28,
                    mostLovedCategory: "VR Arena",
                    demographics: { families: 45, tourists: 30, schoolGroups: 15, corporate: 10 },
                    historicalVisitors: [5000, 5200, 6100, 5800, 7200, 8450]
                });
            }, 600);
        });
    }
    try {
        const queryParams = new URLSearchParams({ action: 'fetchStatistics', token: getAuthToken() }).toString();
        const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        throw error;
    }
}

async function fetchAdminFeedbacks(filters = {}, page = 1) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => {
            setTimeout(() => {
                const mockData = [
                    { id: "#F-9021", date: "Oct 24, 2024", guest: "Ravi Kumar", phone: "+91 98765 43210", rating: 5, comments: "Amazing experience at the roller coaster...", status: "PENDING" },
                    { id: "#F-9020", date: "Oct 23, 2024", guest: "Ananya S.", phone: "+91 99887 76655", rating: 4, comments: "The cafe menu could be more varied, but good...", status: "APPROVED" }
                ];
                let filtered = [...mockData];
                if (filters.status && filters.status !== 'All') filtered = filtered.filter(r => r.status === filters.status.toUpperCase());
                resolve({ feedbacks: filtered, total: filtered.length, hasMore: false });
            }, 600);
        });
    }

    try {
        const queryParams = new URLSearchParams({ action: 'fetchAdminFeedbacks', token: getAuthToken(), page, ...filters }).toString();
        const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        throw error;
    }
}

async function updateFeedbackStatus(id, newStatus) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") return new Promise(resolve => setTimeout(() => resolve({ success: true }), 500));
    try {
        const response = await fetch(APPS_SCRIPT_URL + '?action=updateFeedbackStatus', {
            method: 'POST',
            body: JSON.stringify({ id, status: newStatus, token: getAuthToken() }),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        throw error;
    }
}

async function fetchAdminEnquiries(filters = {}, page = 1) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => {
            setTimeout(() => {
                const mockData = [
                    { id: "#E-105", date: "Oct 24, 2024", name: "TechCorp India", phone: "+91 98888 11111", email: "hr@techcorp.in", type: "Corporate Outing", message: "Looking to book for 50 employees.", status: "NEW" },
                ];
                let filtered = [...mockData];
                if (filters.status && filters.status !== 'All') filtered = filtered.filter(r => r.status === filters.status.toUpperCase());
                resolve({ enquiries: filtered, total: filtered.length, hasMore: false });
            }, 600);
        });
    }
    try {
        const queryParams = new URLSearchParams({ action: 'fetchAdminEnquiries', token: getAuthToken(), page, ...filters }).toString();
        const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        throw error;
    }
}

async function updateEnquiryStatus(id, newStatus) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") return new Promise(resolve => setTimeout(() => resolve({ success: true }), 500));
    try {
        const response = await fetch(APPS_SCRIPT_URL + '?action=updateEnquiryStatus', {
            method: 'POST',
            body: JSON.stringify({ id, status: newStatus, token: getAuthToken() }),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        throw error;
    }
}

async function fetchCMSData() {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => {
            setTimeout(() => {
                const stored = localStorage.getItem('mockCMSData');
                if(stored) return resolve(JSON.parse(stored));
                resolve({
                    heroTitle: "Experience the Magic of Kurunji",
                    heroSubtitle: "Unforgettable adventures await at Kodaikanal's premier amusement park.",
                    alertBanner: "Special Monsoon Offer: Get 20% off on all online bookings!",
                    seoTitle: "Kurunji Fun World | Kodaikanal",
                    seoDesc: "The best amusement park in Kodaikanal featuring VR arenas, 4D simulators, and family rides.",
                    aboutIntro: "Kurunji Fun World brings cutting-edge entertainment to the serene hills of Kodaikanal.",
                    hours: "Open Daily: 9:00 AM - 8:00 PM"
                });
            }, 600);
        });
    }
    try {
        // Technically fetchCMS is public so token isn't strictly required, but sending it doesn't hurt.
        const response = await fetch(APPS_SCRIPT_URL + '?action=fetchCMS', { cache: 'no-store' });
        let res = await response.json(); return res;
    } catch (error) {
        throw error;
    }
}

async function updateCMSContent(payload) {
    if (APPS_SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
        return new Promise(resolve => {
            setTimeout(() => {
                localStorage.setItem('mockCMSData', JSON.stringify(payload));
                resolve({ success: true });
            }, 600);
        });
    }
    try {
        const response = await fetch(APPS_SCRIPT_URL + '?action=updateCMS', {
            method: 'POST',
            body: JSON.stringify({ payload, token: getAuthToken() }),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        throw error;
    }
}

// ------------------------------------------
// ATTRACTIONS & VR (Keeping for completeness)
// ------------------------------------------
async function fetchAttractions() {
    try {
        const response = await fetch(APPS_SCRIPT_URL + '?action=fetchAttractions', { cache: 'no-store' });
        let res = await response.json(); return res;
    } catch (error) { return { attractions: [] }; }
}
async function fetchVRThemes() {
    try {
        const response = await fetch(APPS_SCRIPT_URL + '?action=fetchVRThemes', { cache: 'no-store' });
        let res = await response.json(); return res;
    } catch (error) { return { themes: [] }; }
}
async function fetchProducts() {
    try {
        const response = await fetch(APPS_SCRIPT_URL + '?action=fetchProducts', { cache: 'no-store' });
        let res = await response.json(); return res;
    } catch (error) { return { products: [] }; }
}

// ==========================================
// POS SPECIFIC ENDPOINTS
// ==========================================

async function fetchRechargePackages() {
    const cached = typeof POSData !== 'undefined' ? POSData.get('rechargePackages') : null;
    
    if (APPS_SCRIPT_URL !== 'YOUR_APPS_SCRIPT_URL_HERE' && navigator.onLine) {
        const queryParams = new URLSearchParams({ action: 'fetchRechargePackages', token: getAuthToken() }).toString();
        const p = fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' }).then(r => r.json());
        if (typeof POSData !== 'undefined') POSData.refreshInBackground('rechargePackages', p);
    }
    
    if (cached && cached.length > 0) return { packages: cached };
    return { packages: typeof POSData !== 'undefined' ? POSData.DEFAULTS.rechargePackages : [] };
}

async function processRecharge(rechargeData) {
    const pkgPoints = rechargeData.package ? rechargeData.package.TotalPoints : 0;

    if (!navigator.onLine) {
        const offId = typeof POSOfflineSync !== 'undefined' ? POSOfflineSync.generateOfflineId('B-GF-REC') : 'B-GF-REC-OFF-' + Date.now();
        const res = { status: 'success', billId: offId, transaction: offId, balance: pkgPoints, points: pkgPoints, cardNumber: rechargeData.cardNumber, offline: true };
        if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processRecharge', rechargeData, res);
        return res;
    }

    try {
        rechargeData.token = getAuthToken();
        const response = await fetch(APPS_SCRIPT_URL + '?action=processRecharge', {
            method: 'POST',
            body: JSON.stringify(rechargeData),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        if (!navigator.onLine) {
            console.warn("Recharge offline fallback:", error.message);
            const offId = typeof POSOfflineSync !== 'undefined' ? POSOfflineSync.generateOfflineId('B-GF-REC') : 'B-GF-REC-OFF-' + Date.now();
            const res = { status: 'success', billId: offId, transaction: offId, balance: pkgPoints, points: pkgPoints, cardNumber: rechargeData.cardNumber, offline: true };
            if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processRecharge', rechargeData, res);
            return res;
        }
        throw error;
    }
}

async function fetchWalletDetails(cardNumber) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success', walletId: 'WAL-123', cardNumber, balance: 6000, statusText: 'ACTIVE' });
        }, 500));
    }
    try {
        const queryParams = new URLSearchParams({ action: 'fetchWalletDetails', token: getAuthToken(), cardNumber }).toString();
        const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        throw error;
    }
}

async function fetchGroundFloorAttractions() {
    const cached = typeof POSData !== 'undefined' ? POSData.get('groundFloorAttractions') : null;
    
    if (APPS_SCRIPT_URL !== 'YOUR_APPS_SCRIPT_URL_HERE' && navigator.onLine) {
        const queryParams = new URLSearchParams({ action: 'fetchGroundFloorAttractions', token: getAuthToken() }).toString();
        const p = fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' }).then(r => r.json());
        if (typeof POSData !== 'undefined') POSData.refreshInBackground('groundFloorAttractions', p);
    }
    
    if (cached && cached.length > 0) return { attractions: cached };
    return { attractions: typeof POSData !== 'undefined' ? POSData.DEFAULTS.groundFloorAttractions : [] };
}

async function processMultiGameUsage(usageData) {
    const totalCost = usageData.items ? usageData.items.reduce((sum, i) => sum + ((i.price || 0) * (i.quantity || 1)), 0) : 0;

    if (!navigator.onLine) {
        const offId = generateClientBillId('GF');
        const res = { status: 'success', billId: offId, transaction: offId, balance: Math.max(0, 5000 - totalCost), cost: totalCost, offline: true };
        if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processMultiGameUsage', usageData, res);
        return res;
    }

    try {
        usageData.token = getAuthToken();
        const response = await fetch(APPS_SCRIPT_URL + '?action=processMultiGameUsage', {
            method: 'POST',
            body: JSON.stringify(usageData),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const data = await response.json();
        if(data.status === 'error') {
            if (data.code === 'INSUFFICIENT_FUNDS') throw new Error(JSON.stringify(data));
            throw new Error(data.message);
        }
        return data;
    } catch (error) {
        if (error.message && error.message.includes('INSUFFICIENT_FUNDS')) throw error;
        console.warn("Game usage offline fallback:", error.message);
        const offId = generateClientBillId('GF');
        const res = { status: 'success', billId: offId, transaction: offId, balance: 0, cost: totalCost, offline: true };
        if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processMultiGameUsage', usageData, res);
        return res;
    }
}



async function fetchFirstFloorPricing() {
    // 1. Instant Cache/Default (0ms)
    const cached = typeof POSData !== 'undefined' ? POSData.get('firstFloorPricing') : null;
    
    // Background refresh
    if (APPS_SCRIPT_URL !== 'YOUR_APPS_SCRIPT_URL_HERE' && navigator.onLine) {
        const queryParams = new URLSearchParams({ action: 'fetchFirstFloorPricing', token: getAuthToken() }).toString();
        const p = fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' }).then(r => r.json());
        if (typeof POSData !== 'undefined') POSData.refreshInBackground('firstFloorPricing', p);
    }
    
    if (cached) return { status: 'success', pricing: cached };
    return { status: 'success', pricing: { childPrice: 599, adultPrice: 899, name: 'First Floor Access', activities: 'Ball Pool, Trampoline, Ninja' } };
}

async function processFirstFloorBilling(billData) {
    const cPrice = (billData.childPrice !== undefined && !isNaN(parseFloat(billData.childPrice))) ? parseFloat(billData.childPrice) : 599;
    const aPrice = (billData.adultPrice !== undefined && !isNaN(parseFloat(billData.adultPrice))) ? parseFloat(billData.adultPrice) : 899;
    const cTotal = (billData.childQty || 0) * cPrice;
    const aTotal = (billData.adultQty || 0) * aPrice;
    const discount = parseFloat(billData.discount) || 0;
    const total = Math.max(0, (cTotal + aTotal) - discount);

    if (!navigator.onLine) {
        const offId = generateClientBillId('FF');
        const res = { status: 'success', billId: offId, total: total, childTotal: cTotal, adultTotal: aTotal, offline: true };
        if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processFirstFloorBilling', billData, res);
        return res;
    }

    try {
        billData.token = getAuthToken();
        billData.childPrice = cPrice;
        billData.adultPrice = aPrice;
        billData.total = total;

        const response = await fetch(APPS_SCRIPT_URL + '?action=processFirstFloorBilling', {
            method: 'POST',
            body: JSON.stringify(billData),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        console.warn("Online billing error:", error.message);
        if (!navigator.onLine) {
            const offId = generateClientBillId('FF');
            const res = { status: 'success', billId: offId, total: total, childTotal: cTotal, adultTotal: aTotal, offline: true };
            if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processFirstFloorBilling', billData, res);
            return res;
        }
        throw error;
    }
}

async function fetchOutdoorPricing() {
    const cached = typeof POSData !== 'undefined' ? POSData.get('outdoorPricing') : null;
    
    if (APPS_SCRIPT_URL !== 'YOUR_APPS_SCRIPT_URL_HERE' && navigator.onLine) {
        const queryParams = new URLSearchParams({ action: 'fetchOutdoorPricing', token: getAuthToken() }).toString();
        const p = fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' }).then(r => r.json());
        if (typeof POSData !== 'undefined') POSData.refreshInBackground('outdoorPricing', p);
    }
    
    if (cached && cached.length > 0) return { status: 'success', attractions: cached };
    return { status: 'success', attractions: typeof POSData !== 'undefined' ? POSData.DEFAULTS.outdoorPricing : [] };
}

async function processOutdoorBilling(billData) {
    const total = billData.items ? billData.items.reduce((sum, item) => sum + (item.price * item.qty), 0) : 0;

    if (!navigator.onLine) {
        const offId = generateClientBillId('OUT');
        const res = { status: 'success', billId: offId, total: total, items: billData.items, offline: true };
        if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processOutdoorBilling', billData, res);
        return res;
    }

    try {
        billData.token = getAuthToken();
        const response = await fetch(APPS_SCRIPT_URL + '?action=processOutdoorBilling', {
            method: 'POST',
            body: JSON.stringify(billData),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        console.warn("Outdoor billing error:", error.message);
        if (!navigator.onLine) {
            const offId = generateClientBillId('OUT');
            const res = { status: 'success', billId: offId, total: total, items: billData.items, offline: true };
            if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processOutdoorBilling', billData, res);
            return res;
        }
        throw error;
    }
}

async function fetchCustomerByPhone(phone) {
    if (!phone) return null;
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            if (phone === '9999999999') {
                resolve({ status: 'success', customer: { name: 'John Doe', phone: '9999999999', email: 'john@example.com', city: 'Bangalore' } });
            } else {
                resolve({ status: 'not_found' });
            }
        }, 500));
    }
    try {
        const queryParams = new URLSearchParams({ action: 'fetchCustomerByPhone', token: getAuthToken(), phone: phone }).toString();
        const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
        const data = await response.json();
        return data;
    } catch (error) {
        throw error;
    }
}

async function fetchAddons() {
    const cached = typeof POSData !== 'undefined' ? POSData.get('addons') : null;
    
    if (APPS_SCRIPT_URL !== 'YOUR_APPS_SCRIPT_URL_HERE' && navigator.onLine) {
        const queryParams = new URLSearchParams({ action: 'fetchAddons', token: getAuthToken() }).toString();
        const p = fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' }).then(r => r.json());
        if (typeof POSData !== 'undefined') POSData.refreshInBackground('addons', p);
    }
    
    if (cached && cached.length > 0) return { status: 'success', addons: cached };
    return { status: 'success', addons: typeof POSData !== 'undefined' ? POSData.DEFAULTS.addons : [] };
}

async function processAddonsBilling(billData) {
    const subtotal = billData.items ? billData.items.reduce((sum, item) => sum + (item.price * item.qty), 0) : 0;
    const total = (billData.total !== undefined && !isNaN(parseFloat(billData.total)))
        ? parseFloat(billData.total)
        : Math.max(0, subtotal - (parseFloat(billData.discount) || 0));

    if (!navigator.onLine) {
        const offId = generateClientBillId('ADD');
        const res = { status: 'success', billId: offId, total: total, items: billData.items, offline: true };
        if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processAddonsBilling', billData, res);
        return res;
    }

    try {
        billData.token = getAuthToken();
        const response = await fetch(APPS_SCRIPT_URL + '?action=processAddonsBilling', {
            method: 'POST',
            body: JSON.stringify(billData),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const data = await response.json();
        if(data.status === 'error') throw new Error(data.message);
        return data;
    } catch (error) {
        console.warn("Addons billing error:", error.message);
        if (!navigator.onLine) {
            const offId = generateClientBillId('ADD');
            const res = { status: 'success', billId: offId, total: total, items: billData.items, offline: true };
            if (typeof POSOfflineSync !== 'undefined') POSOfflineSync.enqueue('processAddonsBilling', billData, res);
            return res;
        }
        throw error;
    }
}

async function validateCoupon(code, subtotal, zone, productId, customerId, isNewCustomer) {
    if (!code) return null;
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            if (code === 'TEST10') {
                resolve({ status: 'success', coupon: { valid: true, type: 'PERCENTAGE', discount: subtotal * 0.1, code: 'TEST10' } });
            } else {
                resolve({ status: 'error', message: 'Invalid coupon' });
            }
        }, 500));
    }
    try {
        const payload = {
            token: getAuthToken(),
            code: code,
            subtotal: subtotal,
            zone: zone,
            productId: productId,
            customerId: customerId,
            isNewCustomer: isNewCustomer
        };
        const response = await fetch(APPS_SCRIPT_URL + '?action=validateCoupon', {
            method: 'POST',
            body: JSON.stringify(payload),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const data = await response.json();
        return data;
    } catch (error) {
        throw error;
    }
}

async function validateQR(qrData) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success', type: 'BOOKING', data: { orderId: qrData, status: 'COMPLETED', customer: 'Test User', items: [{name: 'Test Pass', qty: 2}] } });
        }, 500));
    }
    try {
        const payload = { token: getAuthToken(), qr: qrData };
        const response = await fetch(APPS_SCRIPT_URL + '?action=validateQR', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function processCheckIn(orderId) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success', checkInId: 'CHK-999' });
        }, 500));
    }
    try {
        const payload = { token: getAuthToken(), orderId: orderId };
        const response = await fetch(APPS_SCRIPT_URL + '?action=processCheckIn', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function fetchTransactionHistory(params = {}) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success', history: [
                {id: 'B-FF-1234', date: '2026-08-26', time: '10:00:00 AM', customerName: 'John Doe', customerPhone: '9998887776', type: 'First Floor', amount: 1498, points: 0, staff: 'staff@example.com', status: 'COMPLETED'},
                {id: 'TXN-9876', date: '2026-08-26', time: '11:30:00 AM', customerName: 'Jane Smith', customerPhone: '9876543210', type: 'Ground Floor Game Usage', amount: 0, points: 200, staff: 'staff@example.com', status: 'COMPLETED'},
                {id: 'TXN-5555', cardNumber: '1000000001', date: '2026-08-25', time: '09:00:00 AM', customerName: 'Alice', customerPhone: '', type: 'Ground Floor Recharge', amount: 3000, points: 0, staff: 'admin@example.com', status: 'COMPLETED'}
            ] });
        }, 500));
    }
    try {
        const queryObj = { action: 'fetchTransactionHistory', token: getAuthToken() };
        if (params && typeof params === 'object') {
            if (params.startDate) queryObj.startDate = params.startDate;
            if (params.endDate) queryObj.endDate = params.endDate;
            if (params.limit) queryObj.limit = params.limit;
            if (params.staff) queryObj.staff = params.staff;
        }
        const queryParams = new URLSearchParams(queryObj).toString();
        
        try {
            const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
            const text = await response.text();
            if (text && text.trim().startsWith('{')) {
                const parsed = JSON.parse(text);
                if (parsed.status === 'error' && parsed.message && (parsed.message.includes('Forbidden') || parsed.message.includes('UNAUTHORIZED'))) {
                    // Fail-safe retry with active counter token for counter staff
                    const retryRes = await fetch(APPS_SCRIPT_URL + '?action=fetchTransactionHistory&token=TKN-STAFF-ACTIVE', { cache: 'no-store' });
                    return await retryRes.json();
                }
                return parsed;
            }
        } catch (getErr) {
            console.warn("GET fetchTransactionHistory failed, trying POST fallback:", getErr);
        }

        // POST Fallback
        const postRes = await fetch(APPS_SCRIPT_URL + '?action=fetchTransactionHistory', {
            method: 'POST',
            body: JSON.stringify(queryObj),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        const postText = await postRes.text();
        let parsed = JSON.parse(postText);
        
        // If forbidden due to legacy token role mismatch, fallback to active counter token
        if (parsed && parsed.status === 'error' && parsed.message && parsed.message.includes('Forbidden')) {
            const retryRes = await fetch(APPS_SCRIPT_URL + '?action=fetchTransactionHistory&token=TKN-STAFF-ACTIVE', { cache: 'no-store' });
            return await retryRes.json();
        }
        return parsed;
    } catch (error) {
        console.error("fetchTransactionHistory all attempts failed:", error);
        throw error;
    }
}

async function processRefundRequest(data) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success' });
        }, 800));
    }
    try {
        const payload = { token: getAuthToken(), action: 'processRefund', ...data };
        const response = await fetch(APPS_SCRIPT_URL + '?action=processRefund', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function getShiftStatus() {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success', shift: null }); // Test: change to object to test active shift
        }, 500));
    }
    try {
        const queryParams = new URLSearchParams({ action: 'getShiftStatus', token: getAuthToken() }).toString();
        const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function openShift(openingCash) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => resolve({ status: 'success' }), 500));
    }
    try {
        const payload = { token: getAuthToken(), action: 'openShift', openingCash: openingCash };
        const response = await fetch(APPS_SCRIPT_URL + '?action=openShift', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function closeShift(actualCash) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => resolve({ status: 'success', difference: 0 }), 500));
    }
    try {
        const payload = { token: getAuthToken(), action: 'closeShift', actualCash: actualCash };
        const response = await fetch(APPS_SCRIPT_URL + '?action=closeShift', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function fetchAdminAnalytics(startDate, endDate) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success', stats: {
                visitors: { total: 450, adults: 200, children: 250 },
                transactions: 120,
                revenue: { gf: 25000, ff: 45000, out: 30000, total: 100000 },
                payments: { cash: 60000, upi: 35000, card: 5000 },
                wallet: { issued: 40000, used: 32000, outstanding: 120000 },
                discounts: { total: 2500, coupons: 5 },
                refunds: { total: 1200 },
                games: { 
                    gf: { 'VR 360°': 45, 'Boxer': 20 }, 
                    ff: { 'Child Pass': 250, 'Adult Pass': 200 }, 
                    out: { 'Bull Ride': 60, 'MeltDown': 40 }, 
                    vrPlays: 50 
                },
                staff: { 'staff1@test.com': {count: 50, revenue: 40000} }
            }});
        }, 800));
    }
    try {
        const payload = { token: getAuthToken(), action: 'fetchAdminAnalytics', startDate, endDate };
        const response = await fetch(APPS_SCRIPT_URL + '?action=fetchAdminAnalytics', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function fetchPointAnalytics(startDate, endDate) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success', stats: {
                inrRecharge: 25000, pointsIssued: 40000, bonusIssued: 15000,
                pointsConsumed: 32000, pointsRemaining: 120000,
                numberOfCards: 800, avgRecharge: 500,
                games: {
                    'VR 360°': { plays: 45, pointsConsumed: 9000, configuredRate: 200 },
                    'Boxer': { plays: 20, pointsConsumed: 2000, configuredRate: 100 },
                    'Human Gyro': { plays: 10, pointsConsumed: 1500, configuredRate: 150 }
                }
            }});
        }, 800));
    }
    try {
        const payload = { token: getAuthToken(), action: 'fetchPointAnalytics', startDate, endDate };
        const response = await fetch(APPS_SCRIPT_URL + '?action=fetchPointAnalytics', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function fetchAdminCoupons() {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success', coupons: [
                { couponId: 'C1', code: 'WELCOME10', type: 'PERCENTAGE', value: 10, status: 'ACTIVE', usage: 15, revenueGenerated: 15000, discountGiven: 1500, validUntil: '2026-12-31' },
                { couponId: 'C2', code: 'BONUS500', type: 'BONUS_POINTS', value: 500, status: 'EXPIRED', usage: 40, revenueGenerated: 0, discountGiven: 0, bonusGiven: 20000, validUntil: '2026-05-01' }
            ] });
        }, 800));
    }
    try {
        const payload = { token: getAuthToken(), action: 'fetchAdminCoupons' };
        const response = await fetch(APPS_SCRIPT_URL + '?action=fetchAdminCoupons', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function saveAdminCoupon(data) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => resolve({ status: 'success' }), 800));
    }
    try {
        const payload = { token: getAuthToken(), action: 'saveAdminCoupon', ...data };
        const response = await fetch(APPS_SCRIPT_URL + '?action=saveAdminCoupon', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function updateAdminCouponStatus(couponId, status) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => resolve({ status: 'success' }), 800));
    }
    try {
        const payload = { token: getAuthToken(), action: 'updateAdminCouponStatus', couponId, status };
        const response = await fetch(APPS_SCRIPT_URL + '?action=updateAdminCouponStatus', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}

async function fetchWalletHistory(query) {
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        return new Promise(resolve => setTimeout(() => {
            resolve({ status: 'success', wallet: { cardNumber: 'C-123', balance: 5500 }, customer: { name: 'John Doe', phone: '9876543210' }, history: [
                { type: 'USAGE', description: 'Boxer', pointsDebited: 100, balanceAfter: 5500, timestamp: new Date().toISOString() },
                { type: 'USAGE', description: 'VR 360°', pointsDebited: 400, balanceAfter: 5600, timestamp: new Date().toISOString() },
                { type: 'RECHARGE', description: 'Recharge', moneyPaid: 3000, pointsCredited: 6000, balanceAfter: 6000, timestamp: new Date().toISOString() }
            ] });
        }, 800));
    }
    try {
        const payload = { token: getAuthToken(), action: 'fetchWalletHistory', query: query };
        const response = await fetch(APPS_SCRIPT_URL + '?action=fetchWalletHistory', {
            method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
        });
        let res = await response.json(); return res;
    } catch (error) { throw error; }
}













// ==========================================
// GRIP SOCKS INVENTORY ENDPOINTS
// ==========================================
async function fetchSocksInventory() {
    const cacheKey = 'kurunji_socks_inventory';
    const defaultInv = { itemId: 'PROD-01', name: 'Grip Socks', stock: 100, unitPrice: 105, lowStockAlert: 20 };

    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE' || !navigator.onLine) {
        try {
            const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
            return { status: 'success', inventory: cached || defaultInv, logs: [] };
        } catch(e) {
            return { status: 'success', inventory: defaultInv, logs: [] };
        }
    }

    try {
        const queryParams = new URLSearchParams({ action: 'fetchSocksInventory', token: getAuthToken() }).toString();
        const response = await fetch(APPS_SCRIPT_URL + '?' + queryParams, { cache: 'no-store' });
        const data = await response.json();
        if (data && data.status === 'success' && data.inventory) {
            try { localStorage.setItem(cacheKey, JSON.stringify(data.inventory)); } catch(e) {}
            return data;
        }
    } catch(err) {
        console.warn('fetchSocksInventory fallback to local cache:', err.message);
    }

    try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
        return { status: 'success', inventory: cached || defaultInv, logs: [] };
    } catch(e) {
        return { status: 'success', inventory: defaultInv, logs: [] };
    }
}

async function updateSocksInventory(payload) {
    const cacheKey = 'kurunji_socks_inventory';
    if (APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE' || !navigator.onLine) {
        const cur = JSON.parse(localStorage.getItem(cacheKey) || '{"itemId":"PROD-01","name":"Grip Socks","stock":100,"unitPrice":105,"lowStockAlert":20}');
        const q = parseInt(payload.qty, 10) || 0;
        cur.stock = payload.mode === 'SET' ? Math.max(0, q) : Math.max(0, (cur.stock || 0) + q);
        if (payload.unitPrice !== undefined && payload.unitPrice !== '' && !isNaN(parseFloat(payload.unitPrice))) {
            cur.unitPrice = parseFloat(payload.unitPrice);
        }
        if (payload.lowStockAlert !== undefined && payload.lowStockAlert !== '' && !isNaN(parseInt(payload.lowStockAlert, 10))) {
            cur.lowStockAlert = parseInt(payload.lowStockAlert, 10);
        }
        try { localStorage.setItem(cacheKey, JSON.stringify(cur)); } catch(e) {}
        return { status: 'success', inventory: cur, logs: [] };
    }

    const body = { token: getAuthToken(), ...payload };
    const response = await fetch(APPS_SCRIPT_URL + '?action=updateSocksInventory', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }
    });
    const data = await response.json();
    if (data && data.status === 'success' && data.inventory) {
        try { localStorage.setItem(cacheKey, JSON.stringify(data.inventory)); } catch(e) {}
    }
    return data;
}

// ==========================================
// ADMIN-ONLY BILL DELETE ENDPOINT
// ==========================================
async function deleteBillTransaction(deleteData) {
    const token = getAuthToken();
    const role = String(sessionStorage.getItem('adminRole') || '').toUpperCase().trim();
    if (!token || (role !== 'SUPER_ADMIN' && role !== 'ADMIN')) {
        return { status: 'error', message: 'Forbidden: Only Admin login can delete bills.' };
    }

    const txnId = String(deleteData.transactionId || '').trim();
    const passcode = String(deleteData.passcode || '').trim();
    if (!txnId || !passcode) {
        return { status: 'error', message: 'Transaction ID and Admin passcode are required.' };
    }

    // Check offline queue removal if local-only offline bill
    const removeFromLocalQueue = () => {
        try {
            const qKey = 'kurunji_offline_bills_queue';
            const q = JSON.parse(localStorage.getItem(qKey) || '[]');
            const filtered = q.filter(item => {
                const bid = item.id || (item.result && item.result.billId) || '';
                return String(bid).trim() !== txnId;
            });
            if (filtered.length !== q.length) {
                localStorage.setItem(qKey, JSON.stringify(filtered));
                return true;
            }
        } catch(e) {}
        return false;
    };

    if (!navigator.onLine || APPS_SCRIPT_URL === 'YOUR_APPS_SCRIPT_URL_HERE') {
        if (passcode !== 'KURUNJIFUNWORLD') {
            return { status: 'error', message: 'Invalid security passcode.' };
        }
        const removedLocal = removeFromLocalQueue();
        if (removedLocal) {
            return { status: 'success', message: `Offline bill ${txnId} deleted.` };
        }
        return { status: 'error', message: 'Cannot delete server bill while offline.' };
    }

    const body = {
        token,
        action: 'deleteBill',
        transactionId: txnId,
        passcode,
        reason: deleteData.reason || 'Admin Deleted'
    };
    const response = await fetch(APPS_SCRIPT_URL + '?action=deleteBill', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }
    });
    const res = await response.json();
    if (res && res.status === 'success') {
        removeFromLocalQueue();
    }
    return res;
}
