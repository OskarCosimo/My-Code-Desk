<?php
// app/Views/admin/index.php

use App\Core\Config;
use App\Core\Security;
?>
<div class="admin-shell">
    <header class="admin-topbar">
        <div class="brand-inline">
            <span class="brand-mark sm">MCD</span>
            <div>
                <h1>Admin Panel</h1>
                <small>Configure local AI servers, API models, RAM budget, and updates</small>
            </div>
        </div>
        <div class="admin-topbar-actions">
            <a href="<?= Security::e(Config::url('/')) ?>" class="btn btn-secondary btn-sm">← Back to Desk</a>
            <form method="post" action="<?= Security::e(Config::url('/logout')) ?>" class="inline-form">
                <input type="hidden" name="_csrf" value="<?= Security::e(Security::csrfToken()) ?>">
                <button type="submit" class="btn btn-ghost btn-sm">Logout</button>
            </form>
        </div>
    </header>

    <nav class="admin-tabs">
        <button type="button" class="tab-btn active" data-tab="providers">Models &amp; Providers</button>
        <button type="button" class="tab-btn" data-tab="settings">Machine &amp; Settings</button>
        <button type="button" class="tab-btn" data-tab="updates">Updates &amp; Diagnostics</button>
    </nav>

    <main class="admin-content">
        <!-- Tab 1: Providers -->
        <section class="tab-panel active" id="tab-providers">
            <div class="section-header">
                <div>
                    <h2>Configured AI Profiles</h2>
                    <p>Each local or API model stores its own endpoint, protocol, vision/reasoning flags, and VRAM footprint.</p>
                </div>
                <button type="button" class="btn btn-primary" id="addProviderBtn">+ Add Model Profile</button>
            </div>

            <div class="providers-grid" id="providersGrid"></div>
        </section>

        <!-- Tab 2: Settings -->
        <section class="tab-panel" id="tab-settings">
            <form id="settingsForm" class="card form-stack">
                <h2>Machine Memory &amp; Global Defaults</h2>

                <div class="grid-3">
                    <label class="field">
                        <span>Application Name</span>
                        <input type="text" id="settingAppName" value="My Code Desk">
                    </label>
                    <label class="field">
                        <span>Total Machine RAM / VRAM (GB)</span>
                        <input type="number" id="settingTotalRam" min="1" max="1024" step="0.5" placeholder="e.g. 16">
                    </label>
                    <label class="field">
                        <span>OS Reserved RAM (GB)</span>
                        <input type="number" id="settingOsReserved" min="0" max="512" step="0.5" placeholder="e.g. 4">
                    </label>
                </div>

                <div class="info-banner" id="usableRamBanner">
                    Available budget for local models: <strong>Not configured</strong>
                </div>

                <div class="grid-2">
                    <label class="field">
                        <span>Max Upload Size (MB)</span>
                        <input type="number" id="settingMaxUpload" min="1" max="100" value="10">
                    </label>
                    <label class="field">
                        <span>Stream Timeout (seconds)</span>
                        <input type="number" id="settingTimeout" min="30" max="1200" value="300">
                    </label>
                </div>

                <label class="field">
                    <span>Global Default System Instruction</span>
                    <textarea id="settingDefaultSystem" rows="5"></textarea>
                </label>

                <hr class="divider">
                <h3>GitHub Auto-Update Source</h3>
                <div class="grid-2">
                    <label class="field">
                        <span>GitHub Repository (<code>owner/repo</code> or URL)</span>
                        <input type="text" id="settingGithubRepo" placeholder="username/my-code-desk">
                    </label>
                    <label class="field">
                        <span>GitHub Token (optional, for private repos)</span>
                        <input type="password" id="settingGithubToken" placeholder="Leave blank to keep existing">
                    </label>
                </div>
                <label class="checkbox-inline">
                    <input type="checkbox" id="settingClearGithubToken">
                    <span>Clear saved GitHub token</span>
                </label>

                <div class="form-actions">
                    <button type="submit" class="btn btn-primary">Save Settings</button>
                </div>
            </form>
        </section>

        <!-- Tab 3: Updates & Diagnostics -->
        <section class="tab-panel" id="tab-updates">
            <div class="card">
                <div class="section-header">
                    <div>
                        <h2>GitHub Release Updater</h2>
                        <p>Checks the latest release ZIP from the configured repository while preserving <code>config/config.php</code> and <code>uploads/</code>.</p>
                    </div>
                    <div class="btn-row">
                        <button type="button" class="btn btn-secondary" id="checkUpdateBtn">Check for Updates</button>
                        <button type="button" class="btn btn-primary hidden" id="applyUpdateBtn">Install Update</button>
                    </div>
                </div>
                <div id="updateStatusBox" class="info-banner">Click "Check for Updates" to query GitHub Releases.</div>
                <pre id="updateChangelog" class="changelog-box hidden"></pre>
            </div>

            <div class="card">
                <h2>Environment Diagnostics</h2>
                <div class="env-grid" id="envGrid"></div>
            </div>
        </section>
    </main>
</div>

<!-- Provider Modal -->
<div class="modal-backdrop hidden" id="providerModalBackdrop">
    <div class="modal">
        <div class="modal-header">
            <h3 id="providerModalTitle">Add Model Profile</h3>
            <button type="button" class="icon-btn" id="closeProviderModalBtn">✕</button>
        </div>

        <div class="preset-bar">
            <span>Quick Presets:</span>
            <button type="button" class="btn btn-ghost btn-sm preset-btn" data-preset="mlx-lm">MLX-LM Server</button>
            <button type="button" class="btn btn-ghost btn-sm preset-btn" data-preset="mlx-vlm">MLX-VLM Server</button>
            <button type="button" class="btn btn-ghost btn-sm preset-btn" data-preset="ollama">Ollama Local</button>
            <button type="button" class="btn btn-ghost btn-sm preset-btn" data-preset="gemini">Gemini API</button>
        </div>

        <form id="providerForm" class="modal-body form-stack">
            <input type="hidden" id="provId">

            <div class="grid-2">
                <label class="field">
                    <span>Profile Name *</span>
                    <input type="text" id="provName" required placeholder="e.g. Local Coding Model">
                </label>
                <label class="field">
                    <span>Protocol</span>
                    <select id="provProtocol">
                        <option value="openai-mlx">OpenAI / MLX Compatible</option>
                        <option value="ollama">Ollama Native</option>
                        <option value="gemini">Google Gemini API</option>
                    </select>
                </label>
            </div>

            <div class="grid-3">
                <label class="field">
                    <span>Server Flavor</span>
                    <select id="provFlavor">
                        <option value="mlx-lm">mlx-lm.server</option>
                        <option value="mlx-vlm">mlx-vlm.server</option>
                        <option value="ollama">ollama</option>
                        <option value="lm-studio">LM Studio</option>
                        <option value="generic-openai">Generic OpenAI</option>
                        <option value="gemini">Gemini Cloud</option>
                    </select>
                </label>
                <label class="field">
                    <span>Routing Mode</span>
                    <select id="provRouting">
                        <option value="proxy">Server Proxy (PHP LAN)</option>
                        <option value="direct">Browser Direct</option>
                    </select>
                </label>
                <label class="field">
                    <span>Keep Alive (Ollama)</span>
                    <input type="text" id="provKeepAlive" value="10m" placeholder="10m">
                </label>
            </div>

            <label class="field">
                <span>Base URL *</span>
                <input type="url" id="provBaseUrl" required placeholder="http://192.168.1.50:8080">
            </label>

            <div class="grid-2">
                <label class="field">
                    <span>Model Name / ID *</span>
                    <input type="text" id="provModelName" required placeholder="gemma-3-12b-it-4bit" list="discoveredModelsList">
                    <datalist id="discoveredModelsList"></datalist>
                </label>
                <label class="field">
                    <span>API Key (optional for local)</span>
                    <input type="password" id="provApiKey" placeholder="Leave blank to keep existing">
                </label>
            </div>

            <div class="test-row">
                <button type="button" class="btn btn-secondary btn-sm" id="testProviderBtn">Test Connection &amp; Fetch Models</button>
                <span id="testProviderStatus" class="test-status"></span>
            </div>

            <div class="checkbox-row">
                <label class="checkbox-inline"><input type="checkbox" id="provIsLocal" checked><span>Local Model (RAM/VRAM check)</span></label>
                <label class="checkbox-inline"><input type="checkbox" id="provVision"><span>Supports Images (Vision)</span></label>
                <label class="checkbox-inline"><input type="checkbox" id="provReasoning"><span>Supports Reasoning</span></label>
                <label class="checkbox-inline"><input type="checkbox" id="provDefault"><span>Set as Default</span></label>
                <label class="checkbox-inline"><input type="checkbox" id="provActive" checked><span>Active</span></label>
            </div>

            <div class="grid-2">
                <label class="field">
                    <span>Reasoning Parameter</span>
                    <select id="provReasoningParam">
                        <option value="none">None / Inline &lt;think&gt; tags</option>
                        <option value="openai_effort">OpenAI reasoning_effort</option>
                        <option value="ollama_think">Ollama think flag</option>
                        <option value="gemini_budget">Gemini thinkingBudget</option>
                    </select>
                </label>
                <label class="field">
                    <span>Default Reasoning Level</span>
                    <select id="provDefaultReasoning">
                        <option value="off">Off</option>
                        <option value="low">Low</option>
                        <option value="medium" selected>Medium</option>
                        <option value="high">High</option>
                    </select>
                </label>
            </div>

            <div class="grid-4">
                <label class="field">
                    <span>Context Window</span>
                    <input type="number" id="provContextWindow" min="512" step="512" value="8192">
                </label>
                <label class="field">
                    <span>Max Output</span>
                    <input type="number" id="provMaxOutput" min="64" step="128" value="4096">
                </label>
                <label class="field">
                    <span>Temperature</span>
                    <input type="number" id="provTemp" min="0" max="2" step="0.05" value="0.20">
                </label>
                <label class="field">
                    <span>Top-P</span>
                    <input type="number" id="provTopP" min="0.05" max="1" step="0.05" value="0.95">
                </label>
            </div>

            <div class="grid-3">
                <label class="field">
                    <span>Model Weights (GB)</span>
                    <input type="number" id="provWeightsGb" min="0" step="0.1" value="7.5">
                </label>
                <label class="field">
                    <span>KV Cache (MB / 1k ctx)</span>
                    <input type="number" id="provKvMb" min="0" step="1" value="180">
                </label>
                <label class="field">
                    <span>Compute Overhead (GB)</span>
                    <input type="number" id="provOverheadGb" min="0" step="0.1" value="1.0">
                </label>
            </div>

            <label class="field">
                <span>Model Default System Instruction</span>
                <textarea id="provSystem" rows="3" placeholder="Optional override for this model..."></textarea>
            </label>

            <div class="grid-2">
                <label class="field">
                    <span>Extra Headers (JSON)</span>
                    <textarea id="provExtraHeaders" rows="2" placeholder='{"X-Custom":"value"}'></textarea>
                </label>
                <label class="field">
                    <span>Extra Body Params (JSON)</span>
                    <textarea id="provExtraBody" rows="2" placeholder='{"repetition_penalty":1.05}'></textarea>
                </label>
            </div>

            <label class="checkbox-inline" id="clearApiKeyRow">
                <input type="checkbox" id="provClearApiKey">
                <span>Clear saved API key</span>
            </label>

            <div class="modal-footer">
                <button type="button" class="btn btn-ghost" id="cancelProviderModalBtn">Cancel</button>
                <button type="submit" class="btn btn-primary">Save Profile</button>
            </div>
        </form>
    </div>
</div>

<div class="toast-container" id="toastContainer"></div>