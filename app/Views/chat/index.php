<?php
// app/Views/chat/index.php

use App\Core\Config;
use App\Core\Security;

$currentUser = $currentUser ?? Security::currentUser();
?>
<div class="desk-shell" id="deskShell">
    <!-- Left Sidebar: Conversations -->
    <aside class="sidebar-left" id="sidebarLeft">
        <div class="sidebar-header">
            <div class="brand-inline">
                <span class="brand-mark sm">MCD</span>
                <span class="brand-title">My Code Desk</span>
            </div>
            <div class="sidebar-header-actions">
                <button type="button" class="btn btn-primary btn-sm" id="newChatBtn" title="New Conversation">+ New</button>
                <button type="button" class="icon-btn mobile-drawer-close" id="closeLeftBtn" title="Close conversations" aria-label="Close conversations">✕</button>
            </div>
        </div>

        <div class="sidebar-search">
            <input type="search" id="conversationSearch" placeholder="Search chats...">
        </div>

        <div class="conversation-list" id="conversationList"></div>

        <div class="sidebar-footer">
            <div class="user-chip">
                <span class="user-dot"></span>
                <span class="user-name"><?= Security::e($currentUser['username'] ?? 'user') ?></span>
            </div>
            <div class="sidebar-footer-actions">
                <?php if (Security::isAdmin()): ?>
                    <a href="<?= Security::e(Config::url('/admin')) ?>" class="btn btn-ghost btn-sm">Admin</a>
                <?php endif; ?>
                <form method="post" action="<?= Security::e(Config::url('/logout')) ?>" class="inline-form">
                    <input type="hidden" name="_csrf" value="<?= Security::e(Security::csrfToken()) ?>">
                    <button type="submit" class="btn btn-ghost btn-sm">Logout</button>
                </form>
            </div>
        </div>
    </aside>

    <!-- Center Workspace: Chat & Composer -->
    <main class="desk-main" id="deskMain">
        <header class="topbar">
            <div class="topbar-left">
                <button type="button" class="icon-btn" id="toggleLeftBtn" title="Toggle conversations">☰</button>
                <input
                    type="text"
                    id="conversationTitleInput"
                    class="title-input"
                    value="New Conversation"
                    aria-label="Conversation title"
                >
            </div>
            <div class="topbar-right">
                <div class="renderer-switch" id="codeRendererSwitch" role="group" aria-label="Default code renderer">
                    <button type="button" class="renderer-switch-btn active" data-renderer="wysiwyg" title="Render generated code with My-WYSIWYG Code Workspace">WYSIWYG</button>
                    <button type="button" class="renderer-switch-btn" data-renderer="hljs" title="Render generated code with Highlight.js">Highlight</button>
                </div>
                <button type="button" class="btn btn-secondary btn-sm workspace-toggle-btn" id="toggleWorkspaceBtn" title="Toggle dedicated conversation Code Workspace">
                    <span>Workspace</span>
                    <span class="workspace-count-badge" id="workspaceFileCount">0</span>
                </button>
                <span class="status-pill" id="headerVramPill" title="Estimated VRAM / Context usage">0 tok</span>
                <button type="button" class="icon-btn" id="toggleRightBtn" title="Toggle model inspector">⚙</button>
            </div>
        </header>

        <div class="desk-content-split" id="deskContentSplit">
            <section class="messages-container" id="messagesContainer">
                <div class="empty-state" id="emptyState">
                    <h2>Ready to code</h2>
                    <p>Select a local model (Ollama / MLX) or Gemini API, attach PHP/Java/CSS/JS files or screenshots, and start a conversation.</p>
                </div>
            </section>

            <!-- Dedicated Conversation Code Workspace Panel (Option B) -->
            <aside class="workspace-panel hidden" id="workspacePanel" aria-label="Conversation Code Workspace">
                <div class="workspace-panel-header">
                    <div class="workspace-panel-title">
                        <strong>Code Workspace</strong>
                        <span class="badge" id="workspacePanelCount">0 files</span>
                    </div>
                    <div class="workspace-panel-actions">
                        <button type="button" class="code-action-btn" id="workspaceRefreshBtn" title="Sync files from conversation">Sync</button>
                        <button type="button" class="icon-btn workspace-close-btn" id="closeWorkspaceBtn" title="Close workspace">✕</button>
                    </div>
                </div>
                <div class="workspace-panel-body" id="workspacePanelBody">
                    <textarea id="conversationWorkspaceHost" class="hidden" aria-hidden="true"></textarea>
                </div>
            </aside>
        </div>

        <div class="drop-overlay hidden" id="dropOverlay">
            <div class="drop-overlay-box">Drop code files or images to attach</div>
        </div>

        <footer class="composer-wrap">
            <div class="composer-attachments hidden" id="draftAttachments"></div>
            <div class="composer-box">
                <input
                    type="file"
                    id="fileInput"
                    class="hidden"
                    multiple
                    accept=".php,.phtml,.java,.js,.mjs,.cjs,.ts,.tsx,.jsx,.css,.scss,.sass,.less,.html,.htm,.xml,.svg,.sql,.json,.yaml,.yml,.toml,.ini,.conf,.sh,.bash,.py,.rb,.go,.rs,.c,.h,.cpp,.hpp,.cs,.kt,.swift,.dart,.vue,.svelte,.txt,.md,.csv,.log,.diff,.patch,.png,.jpg,.jpeg,.webp,.gif"
                >
                <button type="button" class="icon-btn composer-attach-btn" id="attachBtn" title="Attach code or image">📎</button>
                <textarea
                    id="promptInput"
                    rows="1"
                    placeholder="Ask about your code, paste a snippet, or drop files... (Ctrl/Cmd+Enter to send)"
                ></textarea>
                <button type="button" class="btn btn-danger btn-sm hidden" id="stopBtn">Stop</button>
                <button type="button" class="btn btn-primary btn-sm" id="sendBtn">Send</button>
            </div>
            <div class="composer-meta">
                <span id="composerHint">Full chat history is sent with every turn.</span>
                <span id="composerTokenHint">Draft: 0 tok</span>
            </div>
        </footer>
    </main>

    <!-- Right Panel: Model Inspector & Token/VRAM Monitor -->
    <aside class="sidebar-right" id="sidebarRight">
        <div class="panel-header">
            <h3>Run Settings</h3>
            <div class="panel-header-actions">
                <span class="badge" id="providerFlavorBadge">—</span>
                <button type="button" class="icon-btn mobile-drawer-close" id="closeRightBtn" title="Close model inspector" aria-label="Close model inspector">✕</button>
            </div>
        </div>

        <div class="panel-scroll">
            <label class="field">
                <span>Model Profile</span>
                <select id="providerSelect"></select>
            </label>

            <div class="capability-row" id="providerCaps"></div>

            <!-- Token & VRAM Live Monitor -->
            <div class="meter-card">
                <div class="meter-row">
                    <span>Context Tokens</span>
                    <strong id="ctxTokensLabel">0 / 0</strong>
                </div>
                <div class="meter-bar">
                    <div class="meter-fill ok" id="ctxMeterFill" style="width: 0%"></div>
                </div>
                <div class="meter-sub" id="ctxBreakdownLabel">Prompt + history + attachments</div>

                <div class="vram-block" id="vramBlock">
                    <div class="meter-row">
                        <span>Est. RAM / VRAM</span>
                        <strong id="vramLabel">0.0 / 0.0 GB</strong>
                    </div>
                    <div class="meter-bar">
                        <div class="meter-fill ok" id="vramMeterFill" style="width: 0%"></div>
                    </div>
                    <div class="meter-sub" id="vramBreakdownLabel">Weights + KV cache + overhead</div>
                </div>
                <div class="alert alert-warn hidden" id="vramWarning"></div>
            </div>

            <label class="field">
                <span>System Instructions</span>
                <textarea id="systemInstruction" rows="6" placeholder="You are a senior software engineer..."></textarea>
            </label>

            <label class="field" id="reasoningField">
                <span>Reasoning Level</span>
                <select id="reasoningLevel">
                    <option value="off">Off</option>
                    <option value="low">Low</option>
                    <option value="medium" selected>Medium</option>
                    <option value="high">High</option>
                </select>
            </label>

            <div class="grid-2">
                <label class="field">
                    <span>Temperature</span>
                    <input type="number" id="paramTemp" min="0" max="2" step="0.05" value="0.20">
                </label>
                <label class="field">
                    <span>Top-P</span>
                    <input type="number" id="paramTopP" min="0.05" max="1" step="0.05" value="0.95">
                </label>
            </div>

            <div class="grid-2">
                <label class="field">
                    <span>Max Output</span>
                    <input type="number" id="paramMaxOutput" min="64" max="65536" step="128" placeholder="Default">
                </label>
                <label class="field">
                    <span>Context Override</span>
                    <input type="number" id="paramCtxOverride" min="512" max="1048576" step="512" placeholder="Default">
                </label>
            </div>

            <button type="button" class="btn btn-secondary btn-block" id="saveRunSettingsBtn">Save Conversation Settings</button>

            <div class="stats-card">
                <div class="stats-row"><span>Total Prompt Tokens</span><strong id="statTotalPrompt">0</strong></div>
                <div class="stats-row"><span>Total Output Tokens</span><strong id="statTotalComp">0</strong></div>
                <div class="stats-row"><span>Last Real Prompt</span><strong id="statLastReal">—</strong></div>
            </div>
        </div>
    </aside>
</div>

<div class="toast-container" id="toastContainer"></div>
