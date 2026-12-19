// public/assets/js/api.js

const cfg = window.MCD_CONFIG || { basePath: '', csrfToken: '' };

export function apiUrl(path) {
    const base = (cfg.basePath || '').replace(/\/+$/, '');
    const normalized = '/' + String(path || '').replace(/^\/+/, '');
    return base + normalized;
}

export function getCsrfToken() {
    return cfg.csrfToken || '';
}

export function toBase64Utf8(str) {
    const bytes = new TextEncoder().encode(String(str || ''));
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

export function wrapPayloadBase64(payloadObject) {
    const jsonStr = JSON.stringify(payloadObject || {});
    return JSON.stringify({ _b64: toBase64Utf8(jsonStr) });
}

export async function apiFetch(path, options = {}) {
    const headers = Object.assign(
        {
            'X-CSRF-TOKEN': getCsrfToken(),
            'Accept': 'application/json',
        },
        options.headers || {}
    );

    const rawMethod = String(options.method || 'GET').toUpperCase();
    let wireMethod = rawMethod;

    // Tunnel PUT/DELETE/PATCH over POST so strict WAF policies (e.g. ModSecurity CRS) do not return 403.
    if (rawMethod === 'PUT' || rawMethod === 'DELETE' || rawMethod === 'PATCH') {
        wireMethod = 'POST';
        headers['X-HTTP-Method-Override'] = rawMethod;
    }

    const fetchOptions = Object.assign({}, options, {
        method: wireMethod,
        headers,
    });

    if (fetchOptions.body && typeof fetchOptions.body === 'object' && !(fetchOptions.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        // Wrap JSON payloads in a Base64 envelope to shield code snippets from WAF injection rules.
        fetchOptions.body = wrapPayloadBase64(fetchOptions.body);
    }

    const res = await fetch(apiUrl(path), fetchOptions);
    let data = {};
    try {
        data = await res.json();
    } catch (_) {
        data = {};
    }

    if (!res.ok || data.ok === false) {
        const message = data.error || `Request failed (HTTP ${res.status})`;
        const err = new Error(message);
        err.status = res.status;
        err.data = data;
        throw err;
    }

    return data;
}

export function showToast(message, type = 'ok', durationMs = 3400) {
    const container = document.getElementById('toastContainer');
    if (!container) {
        return;
    }

    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);

    setTimeout(() => {
        el.remove();
    }, durationMs);
}
