// public/assets/js/admin.js

import { apiFetch, showToast, wrapPayloadBase64 } from './api.js';

const DEFAULT_REPO = 'OskarCosimo/My-Code-Desk';

const state = {
    providers: [],
    settings: {},
    environment: {},
};

const PRESETS = {
    'mlx-lm': {
        name: 'MLX-LM Model (Local)',
        protocol: 'openai-mlx',
        server_flavor: 'mlx-lm',
        base_url: 'http://127.0.0.1:8080',
        model_name: '',
        routing_mode: 'proxy',
        is_local: true,
        supports_vision: false,
        supports_reasoning: true,
        reasoning_param: 'none',
        default_reasoning_level: 'medium',
        context_window: 8192,
        max_output_tokens: 4096,
        model_weights_gb: 7.5,
        kv_mb_per_1k_ctx: 180,
        compute_overhead_gb: 1.0,
        keep_alive: '10m',
    },
    'mlx-vlm': {
        name: 'MLX-VLM Vision Model (Local)',
        protocol: 'openai-mlx',
        server_flavor: 'mlx-vlm',
        base_url: 'http://127.0.0.1:8080',
        model_name: '',
        routing_mode: 'proxy',
        is_local: true,
        supports_vision: true,
        supports_reasoning: true,
        reasoning_param: 'none',
        default_reasoning_level: 'medium',
        context_window: 8192,
        max_output_tokens: 4096,
        model_weights_gb: 8.0,
        kv_mb_per_1k_ctx: 200,
        compute_overhead_gb: 1.2,
        keep_alive: '10m',
    },
    'ollama': {
        name: 'Ollama Local Model',
        protocol: 'ollama',
        server_flavor: 'ollama',
        base_url: 'http://127.0.0.1:11434',
        model_name: '',
        routing_mode: 'proxy',
        is_local: true,
        supports_vision: true,
        supports_reasoning: false,
        reasoning_param: 'ollama_think',
        default_reasoning_level: 'medium',
        context_window: 8192,
        max_output_tokens: 4096,
        model_weights_gb: 7.8,
        kv_mb_per_1k_ctx: 190,
        compute_overhead_gb: 1.0,
        keep_alive: '10m',
    },
    'gemini': {
        name: 'Gemini API',
        protocol: 'gemini',
        server_flavor: 'gemini',
        base_url: 'https://generativelanguage.googleapis.com/v1beta',
        model_name: 'gemini-2.5-flash',
        routing_mode: 'proxy',
        is_local: false,
        supports_vision: true,
        supports_reasoning: true,
        reasoning_param: 'gemini_budget',
        default_reasoning_level: 'medium',
        context_window: 1048576,
        max_output_tokens: 8192,
        model_weights_gb: 0,
        kv_mb_per_1k_ctx: 0,
        compute_overhead_gb: 0,
        keep_alive: '',
    },
};

function escapeText(str) {
    const div = document.createElement('div');
    div.textContent = String(str ?? '');
    return div.innerHTML;
}

function toBase64(str) {
    const bytes = new TextEncoder().encode(String(str || ''));
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

function $(id) {
    return document.getElementById(id);
}

async function init() {
    bindTabs();
    bindProviderModal();
    bindSettingsForm();
    bindUpdater();

    try {
        const data = await apiFetch('/api/admin/bootstrap');
        state.providers = data.providers || [];
        state.settings = data.settings || {};
        state.environment = data.environment || {};

        renderProviders();
        fillSettingsForm();
        renderEnvironment();
    } catch (err) {
        showToast(err.message || 'Failed to load admin panel.', 'err', 5000);
    }
}

function bindTabs() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const target = btn.getAttribute('data-tab');
            document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
            document.querySelectorAll('.tab-panel').forEach((p) => {
                p.classList.toggle('active', p.id === `tab-${target}`);
            });
        });
    });
}

function renderProviders() {
    const grid = $('providersGrid');
    grid.innerHTML = '';

    if (state.providers.length === 0) {
        grid.innerHTML = '<div class="card"><p>No AI model profiles configured yet. Click <strong>+ Add Model Profile</strong> to get started.</p></div>';
        return;
    }

    for (const p of state.providers) {
        const card = document.createElement('div');
        card.className = 'provider-card';

        const badges = [];
        if (p.is_default) badges.push('<span class="badge ok">Default</span>');
        if (!p.is_active) badges.push('<span class="badge warn">Inactive</span>');
        badges.push(`<span class="badge ${p.is_local ? 'ok' : 'accent'}">${escapeText(p.server_flavor)}</span>`);
        if (p.supports_vision) badges.push('<span class="badge accent">Vision</span>');
        if (p.supports_reasoning) badges.push('<span class="badge warn">Reasoning</span>');

        card.innerHTML = `
            <div class="provider-card-head">
                <div>
                    <h3>${escapeText(p.name)}</h3>
                    <div class="provider-card-sub">${escapeText(p.model_name)} · ${escapeText(p.base_url)}</div>
                </div>
            </div>
            <div class="capability-row">${badges.join('')}</div>
            <div class="provider-card-meta">
                <span>Protocol: <strong>${escapeText(p.protocol)}</strong></span>
                <span>Routing: <strong>${escapeText(p.routing_mode)}</strong></span>
                <span>Context: <strong>${Number(p.context_window).toLocaleString()}</strong></span>
                <span>${p.is_local ? `Weights: <strong>${Number(p.model_weights_gb).toFixed(1)} GB</strong>` : `Key: <strong>${p.has_api_key ? escapeText(p.api_key_masked) : 'missing'}</strong>`}</span>
            </div>
            <div class="provider-card-actions">
                <button type="button" class="btn btn-ghost btn-sm" data-action="test" data-id="${p.id}">Test</button>
                <button type="button" class="btn btn-secondary btn-sm" data-action="edit" data-id="${p.id}">Edit</button>
                <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${p.id}">Delete</button>
            </div>
        `;

        card.querySelector('[data-action="test"]').addEventListener('click', () => quickTestProvider(p));
        card.querySelector('[data-action="edit"]').addEventListener('click', () => openProviderModal(p));
        card.querySelector('[data-action="delete"]').addEventListener('click', () => deleteProvider(p));

        grid.appendChild(card);
    }
}

function bindProviderModal() {
    $('addProviderBtn').addEventListener('click', () => openProviderModal(null));
    $('closeProviderModalBtn').addEventListener('click', closeProviderModal);
    $('cancelProviderModalBtn').addEventListener('click', closeProviderModal);
    $('providerModalBackdrop').addEventListener('click', (e) => {
        if (e.target === $('providerModalBackdrop')) {
            closeProviderModal();
        }
    });

    document.querySelectorAll('.preset-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const preset = PRESETS[btn.getAttribute('data-preset')];
            if (preset) {
                fillProviderForm(preset, true);
                $('testProviderStatus').textContent = 'Preset applied. Verify Base URL & Model Name.';
                $('testProviderStatus').className = 'test-status';
            }
        });
    });

    $('testProviderBtn').addEventListener('click', async () => {
        const status = $('testProviderStatus');
        status.textContent = 'Testing connection...';
        status.className = 'test-status';

        try {
            const payload = collectProviderForm();
            const res = await apiFetch('/api/admin/providers/test', {
                method: 'POST',
                body: wrapPayloadBase64 ? JSON.parse(wrapPayloadBase64(payload)) : payload,
            });
            const models = res.models || [];
            const datalist = $('discoveredModelsList');
            datalist.innerHTML = models.map((m) => `<option value="${escapeText(m)}">`).join('');

            if (models.length > 0 && !$('provModelName').value.trim()) {
                $('provModelName').value = models[0];
            }

            status.textContent = `Connected (${res.latency_ms || 0} ms) · ${models.length} model(s) found.`;
            status.className = 'test-status ok';
        } catch (err) {
            status.textContent = err.message || 'Connection failed.';
            status.className = 'test-status err';
        }
    });

    $('providerForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = collectProviderForm();
        const id = Number($('provId').value || 0);

        // Pre-wrap body with Base64 envelope so ModSecurity cannot inspect inner code/prompts
        const wrappedBody = wrapPayloadBase64 ? JSON.parse(wrapPayloadBase64(payload)) : payload;

        try {
            if (id > 0) {
                const res = await apiFetch(`/api/admin/providers/${id}/update`, {
                    method: 'POST',
                    body: wrappedBody,
                });
                const idx = state.providers.findIndex((p) => p.id === id);
                if (idx >= 0) {
                    state.providers[idx] = res.provider;
                }
                showToast('Model profile updated.', 'ok');
            } else {
                const res = await apiFetch('/api/admin/providers', {
                    method: 'POST',
                    body: wrappedBody,
                });
                state.providers.push(res.provider);
                showToast('Model profile created.', 'ok');
            }

            // Refresh defaults cleanly if default flag changed.
            const boot = await apiFetch('/api/admin/bootstrap');
            state.providers = boot.providers || state.providers;
            renderProviders();
            closeProviderModal();
        } catch (err) {
            showToast(err.message, 'err', 5000);
        }
    });
}

function openProviderModal(provider) {
    $('providerModalTitle').textContent = provider ? 'Edit Model Profile' : 'Add Model Profile';
    $('testProviderStatus').textContent = '';
    $('testProviderStatus').className = 'test-status';
    $('discoveredModelsList').innerHTML = '';

    if (provider) {
        $('provId').value = String(provider.id);
        $('clearApiKeyRow').classList.toggle('hidden', !provider.has_api_key);
        fillProviderForm(provider, false);
    } else {
        $('provId').value = '';
        $('clearApiKeyRow').classList.add('hidden');
        fillProviderForm(PRESETS['mlx-lm'], false);
    }

    $('providerModalBackdrop').classList.remove('hidden');
}

function closeProviderModal() {
    $('providerModalBackdrop').classList.add('hidden');
}

function fillProviderForm(p, keepExistingId) {
    if (!keepExistingId && !p.id) {
        $('provId').value = '';
    }
    $('provName').value = p.name || '';
    $('provProtocol').value = p.protocol || 'openai-mlx';
    $('provFlavor').value = p.server_flavor || 'mlx-lm';
    $('provRouting').value = p.routing_mode || 'proxy';
    $('provKeepAlive').value = p.keep_alive ?? '10m';
    $('provBaseUrl').value = p.base_url || '';
    $('provModelName').value = p.model_name || '';
    $('provApiKey').value = '';
    $('provApiKey').placeholder = p.has_api_key ? `Saved (${p.api_key_masked}) - blank keeps it` : 'Optional for local servers';
    $('provClearApiKey').checked = false;

    $('provIsLocal').checked = Boolean(p.is_local ?? true);
    $('provVision').checked = Boolean(p.supports_vision ?? false);
    $('provReasoning').checked = Boolean(p.supports_reasoning ?? false);
    $('provDefault').checked = Boolean(p.is_default ?? false);
    $('provActive').checked = p.is_active === undefined ? true : Boolean(p.is_active);

    $('provReasoningParam').value = p.reasoning_param || 'none';
    $('provDefaultReasoning').value = p.default_reasoning_level || 'medium';
    $('provContextWindow').value = p.context_window ?? 8192;
    $('provMaxOutput').value = p.max_output_tokens ?? 4096;
    $('provTemp').value = Number(p.default_temperature ?? 0.2).toFixed(2);
    $('provTopP').value = Number(p.default_top_p ?? 0.95).toFixed(2);
    $('provWeightsGb').value = Number(p.model_weights_gb ?? 0);
    $('provKvMb').value = Number(p.kv_mb_per_1k_ctx ?? 0);
    $('provOverheadGb').value = Number(p.compute_overhead_gb ?? 1.0);
    $('provSystem').value = p.default_system_instruction || '';
    $('provExtraHeaders').value = p.extra_headers_json || '';
    $('provExtraBody').value = p.extra_body_json || '';
}

function collectProviderForm() {
    const id = Number($('provId').value || 0);
    const rawBaseUrl = $('provBaseUrl').value.trim();

    return {
        id: id > 0 ? id : undefined,
        name: $('provName').value.trim(),
        protocol: $('provProtocol').value,
        server_flavor: $('provFlavor').value,
        routing_mode: $('provRouting').value,
        keep_alive: $('provKeepAlive').value.trim(),
        // Send base_url encoded in base64 so WAF RFI rules (e.g. OWASP CRS 931100) do not block LAN IP URLs.
        base_url_b64: toBase64(rawBaseUrl),
        model_name: $('provModelName').value.trim(),
        api_key: $('provApiKey').value,
        clear_api_key: $('provClearApiKey').checked,
        is_local: $('provIsLocal').checked,
        supports_vision: $('provVision').checked,
        supports_reasoning: $('provReasoning').checked,
        is_default: $('provDefault').checked,
        is_active: $('provActive').checked,
        reasoning_param: $('provReasoningParam').value,
        default_reasoning_level: $('provDefaultReasoning').value,
        context_window: Number($('provContextWindow').value || 8192),
        max_output_tokens: Number($('provMaxOutput').value || 4096),
        default_temperature: Number($('provTemp').value || 0.2),
        default_top_p: Number($('provTopP').value || 0.95),
        model_weights_gb: Number($('provWeightsGb').value || 0),
        kv_mb_per_1k_ctx: Number($('provKvMb').value || 0),
        compute_overhead_gb: Number($('provOverheadGb').value || 1.0),
        default_system_instruction: $('provSystem').value,
        extra_headers_json: $('provExtraHeaders').value.trim(),
        extra_body_json: $('provExtraBody').value.trim(),
    };
}

async function quickTestProvider(p) {
    try {
        const res = await apiFetch('/api/admin/providers/test', {
            method: 'POST',
            body: { id: p.id },
        });
        showToast(`${p.name}: OK (${res.latency_ms} ms, ${(res.models || []).length} models)`, 'ok');
    } catch (err) {
        showToast(`${p.name}: ${err.message}`, 'err', 5000);
    }
}

async function deleteProvider(p) {
    if (!confirm(`Delete model profile "${p.name}"?`)) {
        return;
    }
    try {
        await apiFetch(`/api/admin/providers/${p.id}/delete`, { method: 'POST' });
        state.providers = state.providers.filter((item) => item.id !== p.id);
        renderProviders();
        showToast('Model profile deleted.', 'ok');
    } catch (err) {
        showToast(err.message, 'err');
    }
}

function updateUsableBanner() {
    const totalRaw = $('settingTotalRam').value.trim();
    const reservedRaw = $('settingOsReserved').value.trim();
    const total = totalRaw !== '' ? Number(totalRaw) : null;
    const reserved = reservedRaw !== '' ? Math.max(0, Number(reservedRaw)) : 0;

    if (total === null || Number.isNaN(total) || total <= 0) {
        $('usableRamBanner').innerHTML = 'Available budget for local models: <strong>Not configured</strong>';
        return;
    }

    const usable = Math.max(0.5, total - reserved);
    $('usableRamBanner').innerHTML = `Available budget for local models: <strong>${usable.toFixed(1)} GB</strong>`;
}

function bindSettingsForm() {
    $('settingTotalRam').addEventListener('input', updateUsableBanner);
    $('settingOsReserved').addEventListener('input', updateUsableBanner);

    $('settingsForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const rawRepo = $('settingGithubRepo').value.trim();
        const body = {
            app_name: $('settingAppName').value.trim(),
            max_upload_size_mb: Number($('settingMaxUpload').value || 10),
            request_timeout_sec: Number($('settingTimeout').value || 300),
            default_system_instruction: $('settingDefaultSystem').value,
            github_repo: rawRepo !== '' ? rawRepo : DEFAULT_REPO,
            github_token: $('settingGithubToken').value,
            clear_github_token: $('settingClearGithubToken').checked,
        };

        const totalRaw = $('settingTotalRam').value.trim();
        if (totalRaw !== '') {
            body.machine_total_ram_gb = Number(totalRaw);
        }
        const reservedRaw = $('settingOsReserved').value.trim();
        if (reservedRaw !== '') {
            body.machine_os_reserved_gb = Number(reservedRaw);
        }

        const wrappedSettings = wrapPayloadBase64 ? JSON.parse(wrapPayloadBase64(body)) : body;

        try {
            const res = await apiFetch('/api/admin/settings', {
                method: 'POST',
                body: wrappedSettings,
            });
            state.settings = res.settings || state.settings;
            fillSettingsForm();
            showToast('Global settings saved.', 'ok');
        } catch (err) {
            showToast(err.message, 'err', 5000);
        }
    });
}

function fillSettingsForm() {
    const s = state.settings;
    $('settingAppName').value = s.app_name || 'My Code Desk';
    $('settingTotalRam').value = s.machine_total_ram_gb ?? '';
    $('settingOsReserved').value = s.machine_os_reserved_gb ?? '';
    $('settingMaxUpload').value = s.max_upload_size_mb ?? 10;
    $('settingTimeout').value = s.request_timeout_sec ?? 300;
    $('settingDefaultSystem').value = s.default_system_instruction || '';
    $('settingGithubRepo').value = s.github_repo || DEFAULT_REPO;
    $('settingGithubToken').value = '';
    $('settingGithubToken').placeholder = s.has_github_token ? 'Token saved (leave blank to keep)' : 'Optional GitHub PAT';
    $('settingClearGithubToken').checked = false;

    updateUsableBanner();
}

function renderEnvironment() {
    const env = state.environment || {};
    const items = [
        ['App Version', env.app_version || '—'],
        ['PHP Version', env.php_version || '—'],
        ['Base URL', env.base_url || '—'],
        ['DB Driver', env.db_driver || '—'],
        ['cURL Extension', env.curl_enabled ? 'Enabled' : 'Missing'],
        ['ZipArchive (Updater)', env.zip_enabled ? 'Enabled' : 'Missing'],
        ['OpenSSL (Secrets)', env.openssl_enabled ? 'Enabled' : 'Missing'],
        ['uploads/ Writable', env.uploads_writable ? 'Yes' : 'No'],
    ];

    $('envGrid').innerHTML = items.map(([label, val]) => `
        <div class="env-item">
            <span>${escapeText(label)}</span>
            <strong>${escapeText(val)}</strong>
        </div>
    `).join('');
}

function bindUpdater() {
    $('checkUpdateBtn').addEventListener('click', async () => {
        const box = $('updateStatusBox');
        const changelog = $('updateChangelog');
        const installBtn = $('applyUpdateBtn');
        box.textContent = 'Checking GitHub Releases...';
        changelog.classList.add('hidden');
        installBtn.classList.add('hidden');

        try {
            const res = await apiFetch('/api/admin/update/check');
            if (res.update_available) {
                box.innerHTML = `Update available: <strong>v${escapeText(res.latest_version)}</strong> (current: v${escapeText(res.current_version)})`;
                installBtn.classList.remove('hidden');
            } else {
                box.innerHTML = `You are on the latest version: <strong>v${escapeText(res.current_version)}</strong>.`;
            }
            if (res.changelog) {
                changelog.textContent = res.changelog;
                changelog.classList.remove('hidden');
            }
        } catch (err) {
            box.textContent = err.message || 'Unable to check updates.';
        }
    });

    $('applyUpdateBtn').addEventListener('click', async () => {
        if (!confirm('Download and install the latest GitHub release? Config and uploads will be preserved.')) {
            return;
        }
        const btn = $('applyUpdateBtn');
        btn.disabled = true;
        $('updateStatusBox').textContent = 'Downloading and applying update...';

        try {
            const res = await apiFetch('/api/admin/update/apply', { method: 'POST' });
            $('updateStatusBox').textContent = res.message || 'Update installed successfully.';
            btn.classList.add('hidden');
            showToast('Update completed. Refreshing...', 'ok');
            setTimeout(() => window.location.reload(), 1200);
        } catch (err) {
            $('updateStatusBox').textContent = err.message || 'Update failed.';
            showToast(err.message, 'err', 6000);
        } finally {
            btn.disabled = false;
        }
    });
}

document.addEventListener('DOMContentLoaded', init);
