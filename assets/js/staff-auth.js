/**
 * assets/js/staff-auth.js
 * Strict Staff Authentication, Login Period / Idle Timeout & Password Reveal
 * Kurunji Fun World POS
 */

const STAFF_LOGIN_PERIOD_MS = 4 * 60 * 60 * 1000; // 4 hours max active session
const STAFF_IDLE_TIMEOUT_MS = 30 * 60 * 1000;     // 30 minutes inactivity timeout
let _authMonitorStarted = false;
let _lastActivityWrite = 0;

function clearStaffAuthStorage() {
    try {
        sessionStorage.removeItem('adminToken');
        sessionStorage.removeItem('adminRole');
        sessionStorage.removeItem('adminEmail');
        sessionStorage.removeItem('adminLoginAt');
        sessionStorage.removeItem('adminExpiresAt');
        sessionStorage.removeItem('adminLastActivity');
        sessionStorage.removeItem('last_auth_validation_time');
    } catch (e) {}

    try {
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminRole');
        localStorage.removeItem('adminEmail');
        localStorage.removeItem('adminLoginAt');
        localStorage.removeItem('adminExpiresAt');
        localStorage.removeItem('adminLastActivity');
    } catch (e) {}
}

window.clearStaffAuthStorage = clearStaffAuthStorage;

// Global logout function
window.staffLogout = function(reason) {
    const token = sessionStorage.getItem('adminToken');
    if (token && typeof APPS_SCRIPT_URL !== 'undefined' && APPS_SCRIPT_URL !== 'YOUR_APPS_SCRIPT_URL_HERE' && navigator.onLine) {
        try {
            fetch(APPS_SCRIPT_URL + '?action=logoutAdmin', {
                method: 'POST',
                body: JSON.stringify({ token }),
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                keepalive: true
            }).catch(() => {});
        } catch (e) {}
    }

    clearStaffAuthStorage();
    document.documentElement.classList.remove('staff-authenticated');
    const q = reason ? '?reason=' + encodeURIComponent(reason) : '';
    window.location.replace('staff-login.html' + q);
};

function normalizeStaffRole(rawRole) {
    const roleStr = String(rawRole || 'COUNTER_STAFF').toUpperCase().trim();
    if (roleStr === 'SUPER_ADMIN' || roleStr === 'ADMIN') return roleStr;
    if (roleStr.includes('MANAGER')) return 'MANAGER';
    return 'COUNTER_STAFF';
}

function redirectToLogin(reason) {
    clearStaffAuthStorage();
    document.documentElement.classList.remove('staff-authenticated');
    const q = reason ? '?reason=' + encodeURIComponent(reason) : '';
    window.location.replace('staff-login.html' + q);
}

function touchActivityTimestamp() {
    const now = Date.now();
    if (now - _lastActivityWrite < 5000) return;
    _lastActivityWrite = now;
    try {
        sessionStorage.setItem('adminLastActivity', String(now));
    } catch (e) {}
}

function checkSessionTimingValid() {
    const token = sessionStorage.getItem('adminToken') || '';
    const email = sessionStorage.getItem('adminEmail') || '';
    const expiresAt = parseInt(sessionStorage.getItem('adminExpiresAt') || '0', 10);
    const lastActivity = parseInt(sessionStorage.getItem('adminLastActivity') || '0', 10);

    if (!token || !email || token === 'TKN-STAFF-ACTIVE' || token === 'mock-token-123') {
        return { valid: false, reason: 'auth' };
    }
    const now = Date.now();
    if (!expiresAt || now > expiresAt) {
        return { valid: false, reason: 'expired' };
    }
    if (!lastActivity || (now - lastActivity > STAFF_IDLE_TIMEOUT_MS)) {
        return { valid: false, reason: 'idle' };
    }
    return { valid: true };
}

function startSessionMonitor() {
    if (_authMonitorStarted) return;
    _authMonitorStarted = true;

    ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(evt => {
        document.addEventListener(evt, touchActivityTimestamp, { passive: true });
    });

    setInterval(() => {
        const res = checkSessionTimingValid();
        if (!res.valid) {
            window.staffLogout(res.reason);
        }
    }, 30000);

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            const res = checkSessionTimingValid();
            if (!res.valid) {
                window.staffLogout(res.reason);
            } else {
                touchActivityTimestamp();
            }
        }
    });

    window.addEventListener('pageshow', (e) => {
        const res = checkSessionTimingValid();
        if (!res.valid || e.persisted) {
            if (!res.valid) redirectToLogin(res.reason);
        }
    });
}

async function verifyServerSessionNonBlocking() {
    if (typeof validateAdminSession !== 'function' || !navigator.onLine) return;
    const lastPing = parseInt(sessionStorage.getItem('last_auth_validation_time') || '0', 10);
    if (Date.now() - lastPing < 2 * 60 * 1000) return;

    try {
        const res = await validateAdminSession();
        if (res && res.status === 'success') {
            sessionStorage.setItem('last_auth_validation_time', String(Date.now()));
        } else if (res && res.status === 'error' && String(res.message || '').toUpperCase().includes('UNAUTHORIZED')) {
            window.staffLogout('expired');
        }
    } catch (e) {}
}

window.togglePasswordVisibility = function(inputId, iconId, btnEl) {
    const input = document.getElementById(inputId);
    const icon = document.getElementById(iconId);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    if (icon) {
        icon.textContent = show ? 'visibility_off' : 'visibility';
    }
    if (btnEl) {
        btnEl.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        btnEl.title = show ? 'Hide password' : 'Show password';
    }
};

document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('staff-login-form');
    if (loginForm) {
        // Always purge legacy persistent tokens on login page
        try {
            localStorage.removeItem('adminToken');
            localStorage.removeItem('adminRole');
            localStorage.removeItem('adminEmail');
        } catch (e) {}

        // Show reason notice if redirected due to session expiry / direct access
        const params = new URLSearchParams(window.location.search);
        const reason = params.get('reason');
        const noticeBox = document.getElementById('session-notice');
        const noticeText = document.getElementById('session-notice-text');
        if (reason && noticeBox && noticeText) {
            if (reason === 'expired') {
                noticeText.textContent = 'Your 4-hour login session expired. Please sign in again.';
            } else if (reason === 'idle') {
                noticeText.textContent = 'Session locked due to 30 minutes of inactivity. Please sign in again.';
            } else {
                noticeText.textContent = 'Please log in with your staff or admin credentials to open the POS.';
            }
            noticeBox.classList.remove('hidden');
        }

        const toggleBtn = document.getElementById('toggle-password-btn');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', () => {
                window.togglePasswordVisibility('password', 'toggle-password-icon', toggleBtn);
            });
        }

        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const email = document.getElementById('email').value.trim();
            const password = document.getElementById('password').value;
            const btn = document.getElementById('login-btn');
            const spinner = document.getElementById('login-spinner');
            const errBox = document.getElementById('login-error');
            const errText = document.getElementById('login-error-text');

            btn.disabled = true;
            if (spinner) {
                spinner.classList.remove('hidden');
                spinner.classList.add('animate-spin');
            }
            if (errBox) errBox.classList.add('hidden');

            try {
                const response = await adminLogin(email, password);

                if (response && response.status === 'success' && response.token) {
                    const normalizedRole = normalizeStaffRole(response.role);
                    const now = Date.now();
                    const expiresAt = response.expiresAt ? parseInt(response.expiresAt, 10) : (now + STAFF_LOGIN_PERIOD_MS);

                    clearStaffAuthStorage();
                    sessionStorage.setItem('adminToken', response.token);
                    sessionStorage.setItem('adminRole', normalizedRole);
                    sessionStorage.setItem('adminEmail', response.email || email);
                    sessionStorage.setItem('adminLoginAt', String(now));
                    sessionStorage.setItem('adminExpiresAt', String(expiresAt));
                    sessionStorage.setItem('adminLastActivity', String(now));
                    sessionStorage.setItem('last_auth_validation_time', String(now));

                    window.location.replace('staff-pos.html');
                } else {
                    if (errText) errText.textContent = (response && response.message) ? response.message : 'Invalid email or password.';
                    if (errBox) errBox.classList.remove('hidden');
                }
            } catch (error) {
                console.error('Login error:', error);
                if (errText) errText.textContent = 'Connection error. Please check internet connection.';
                if (errBox) errBox.classList.remove('hidden');
            } finally {
                btn.disabled = false;
                if (spinner) {
                    spinner.classList.add('hidden');
                    spinner.classList.remove('animate-spin');
                }
            }
        });
    }

    // Attach logout handlers to any logout buttons on the page
    document.querySelectorAll('[data-action="logout"], #logout-btn, .logout-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            window.staffLogout();
        });
    });
});

/**
 * Guard function for POS pages: requires active session with valid expiry & activity
 */
function requireStaffAuth() {
    // Purge legacy localStorage auth keys immediately
    try {
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminRole');
        localStorage.removeItem('adminEmail');
    } catch (e) {}

    const check = checkSessionTimingValid();
    if (!check.valid) {
        redirectToLogin(check.reason);
        return null;
    }

    const token = sessionStorage.getItem('adminToken') || '';
    const role = normalizeStaffRole(sessionStorage.getItem('adminRole'));
    const email = sessionStorage.getItem('adminEmail') || '';

    touchActivityTimestamp();
    startSessionMonitor();
    verifyServerSessionNonBlocking();

    document.documentElement.classList.remove('pos-auth-pending');
    document.documentElement.classList.add('staff-authenticated');

    const appBody = document.getElementById('app-body');
    if (appBody) {
        appBody.classList.remove('hidden', 'opacity-0');
        appBody.classList.add('opacity-100');
    }

    const staffBadge = document.getElementById('staff-email-badge');
    if (staffBadge && email) {
        staffBadge.textContent = email.split('@')[0].toUpperCase();
    }

    return { token, role, email };
}
