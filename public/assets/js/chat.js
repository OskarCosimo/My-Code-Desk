// public/assets/js/chat.js

import { apiFetch, apiUrl, getCsrfToken, showToast, wrapPayloadBase64 } from './api.js';
import { bindCodeBlockActions, renderMarkdown } from './markdown.js';
import { estimateTextTokens, estimateVram } from './vram.js';

const state = {
    providers: [],
    conversations: [],
    settings: {},
    activeConversation: null,
    messages: [],
    attachments: [],
    isStreaming: false,
    abortController: null,
    searchQuery: '',
};

const el = {};

function cacheElements() {
    const ids = [
        'deskShell', 'newChatBtn', 'conversationSearch', 'conversationList',
        'toggleLeftBtn', 'toggleRightBtn', 'conversationTitleInput', 'headerVramPill',
        'messagesContainer', 'emptyState', 'dropOverlay', 'draftAttachments',
        'fileInput', 'attachBtn', 'promptInput', 'stopBtn', 'sendBtn', 'composerTokenHint',
        'providerSelect', 'providerFlavorBadge', 'providerCaps',
        'ctxTokensLabel', 'ctxMeterFill', 'ctxBreakdownLabel',
        'vramBlock', 'vramLabel', 'vramMeterFill', 'vramBreakdownLabel', 'vramWarning',
        'systemInstruction', 'reasoningField', 'reasoningLevel',
        'paramTemp', 'paramTopP', 'paramMaxOutput', 'paramCtxOverride', 'saveRunSettingsBtn',
        'statTotalPrompt', 'statTotalComp', 'statLastReal',
    ];
    for (const id of ids) {
        el[id] = document.getElementById(id);
    }
}

function activeProvider() {
    const id = Number(el.providerSelect.value || state.activeConversation?.provider_id || 0);
    return state.providers.find((p) => p.id === id) || state.providers[0] || null;
}

function draftAttachmentsList() {
    return state.attachments.filter((a) => a.message_id === null);
}

function attachmentsForMessage(messageId) {
    return state.attachments.filter((a) => Number(a.message_id) === Number(messageId));
}

function formatNumber(n) {
    return Number(n || 0).toLocaleString();
}

function escapeText(str) {
    const div = document.createElement('div');
    div.textContent = String(str ?? '');
    return div.innerHTML;
}

async function init() {
    cacheElements();
    bindEvents();
    bindCodeBlockActions(el.messagesContainer, showToast);

    try {
        const data = await apiFetch('/api/chat/bootstrap');
        state.providers = data.providers || [];
        state.conversations = data.conversations || [];
        state.settings = data.settings || {};

        renderProviderSelect();
        renderConversationList();

        if (state.providers.length === 0) {
            showToast('No active AI models configured. Open Admin to add one.', 'err', 6000);
        }

        if (state.conversations.length > 0) {
            await loadConversation(state.conversations[0].id);
        } else {
            await createConversation();
        }
    } catch (err) {
        showToast(err.message || 'Failed to load workspace.', 'err', 5000);
    }
}

function bindEvents() {
    el.newChatBtn.addEventListener('click', () => createConversation());

    el.conversationSearch.addEventListener('input', () => {
        state.searchQuery = el.conversationSearch.value.trim().toLowerCase();
        renderConversationList();
    });

    el.toggleLeftBtn.addEventListener('click', () => {
        if (window.innerWidth <= 780) {
            el.deskShell.classList.toggle('show-left-mobile');
            el.deskShell.classList.remove('show-right-mobile');
        } else {
            el.deskShell.classList.toggle('hide-left');
        }
    });

    el.toggleRightBtn.addEventListener('click', () => {
        if (window.innerWidth <= 1120) {
            el.deskShell.classList.toggle('show-right-mobile');
            el.deskShell.classList.remove('show-left-mobile');
        } else {
            el.deskShell.classList.toggle('hide-right');
        }
    });

    el.conversationTitleInput.addEventListener('change', async () => {
        if (!state.activeConversation) {
            return;
        }
        const title = el.conversationTitleInput.value.trim() || 'New Conversation';
        el.conversationTitleInput.value = title;
        await saveConversationPatch({ title }, true);
    });

    el.providerSelect.addEventListener('change', async () => {
        const provider = activeProvider();
        renderProviderMeta(provider);
        if (provider) {
            // Apply model's specific default system instruction if defined
            if (provider.default_system_instruction) {
                el.systemInstruction.value = provider.default_system_instruction;
            } else if (!el.systemInstruction.value.trim()) {
                el.systemInstruction.value = state.settings.default_system_instruction || '';
            }

            el.paramTemp.value = Number(provider.default_temperature).toFixed(2);
            el.paramTopP.value = Number(provider.default_top_p).toFixed(2);
            el.reasoningLevel.value = provider.default_reasoning_level || 'medium';

            if (state.activeConversation) {
                await saveConversationPatch({
                    provider_id: provider.id,
                    system_instruction: el.systemInstruction.value,
                    temperature: Number(el.paramTemp.value),
                    top_p: Number(el.paramTopP.value),
                    reasoning_level: el.reasoningLevel.value,
                }, true);
            }
        }
        updateMeters();
    });

    [el.systemInstruction, el.paramCtxOverride, el.paramTemp, el.paramTopP, el.paramMaxOutput, el.reasoningLevel].forEach((node) => {
        node.addEventListener('input', () => updateMeters());
    });

    el.saveRunSettingsBtn.addEventListener('click', () => saveRunSettings());

    el.promptInput.addEventListener('input', () => {
        autoResizeTextarea();
        updateMeters();
    });

    el.promptInput.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            sendMessage();
        }
    });

    el.sendBtn.addEventListener('click', () => sendMessage());
    el.stopBtn.addEventListener('click', () => stopStreaming());

    el.attachBtn.addEventListener('click', () => el.fileInput.click());
    el.fileInput.addEventListener('change', async () => {
        const files = Array.from(el.fileInput.files || []);
        el.fileInput.value = '';
        if (files.length > 0) {
            await uploadFiles(files);
        }
    });

    // Drag & drop uploads over main workspace.
    const deskMain = document.getElementById('deskMain');
    let dragDepth = 0;
    deskMain.addEventListener('dragenter', (e) => {
        if (!e.dataTransfer?.types?.includes('Files')) {
            return;
        }
        e.preventDefault();
        dragDepth++;
        el.dropOverlay.classList.remove('hidden');
    });
    deskMain.addEventListener('dragover', (e) => {
        if (!e.dataTransfer?.types?.includes('Files')) {
            return;
        }
        e.preventDefault();
    });
    deskMain.addEventListener('dragleave', () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) {
            el.dropOverlay.classList.add('hidden');
        }
    });
    deskMain.addEventListener('drop', async (e) => {
        e.preventDefault();
        dragDepth = 0;
        el.dropOverlay.classList.add('hidden');
        const files = Array.from(e.dataTransfer?.files || []);
        if (files.length > 0) {
            await uploadFiles(files);
        }
    });

    // Support deleting individual messages.
    el.messagesContainer.addEventListener('click', async (e) => {
        const delBtn = e.target.closest('[data-delete-msg]');
        if (!delBtn || !state.activeConversation || state.isStreaming) {
            return;
        }
        const msgId = Number(delBtn.getAttribute('data-delete-msg'));
        if (!confirm('Delete this message from conversation history?')) {
            return;
        }
        try {
            await apiFetch(`/api/conversations/${state.activeConversation.id}/messages/${msgId}/delete`, {
                method: 'POST',
            });
            state.messages = state.messages.filter((m) => m.id !== msgId);
            state.attachments = state.attachments.filter((a) => Number(a.message_id) !== msgId);
            renderMessages();
            updateMeters();
        } catch (err) {
            showToast(err.message, 'err');
        }
    });
}

function autoResizeTextarea() {
    el.promptInput.style.height = 'auto';
    el.promptInput.style.height = Math.min(220, el.promptInput.scrollHeight) + 'px';
}

function renderProviderSelect() {
    el.providerSelect.innerHTML = '';
    if (state.providers.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No active models';
        el.providerSelect.appendChild(opt);
        renderProviderMeta(null);
        return;
    }

    for (const p of state.providers) {
        const opt = document.createElement('option');
        opt.value = String(p.id);
        opt.textContent = `${p.name} (${p.server_flavor})`;
        el.providerSelect.appendChild(opt);
    }

    renderProviderMeta(activeProvider());
}

function renderProviderMeta(provider) {
    if (!provider) {
        el.providerFlavorBadge.textContent = '—';
        el.providerCaps.innerHTML = '';
        return;
    }

    el.providerFlavorBadge.textContent = provider.server_flavor || provider.protocol;

    const badges = [];
    badges.push(`<span class="badge ${provider.is_local ? 'ok' : 'accent'}">${provider.is_local ? 'Local' : 'Cloud API'}</span>`);
    badges.push(`<span class="badge">${provider.routing_mode === 'proxy' ? 'Proxy' : 'Direct'}</span>`);
    if (provider.supports_vision) {
        badges.push('<span class="badge accent">Vision</span>');
    }
    if (provider.supports_reasoning) {
        badges.push('<span class="badge warn">Reasoning</span>');
    }
    el.providerCaps.innerHTML = badges.join('');

    el.reasoningField.classList.toggle('hidden', !provider.supports_reasoning);
}

function renderConversationList() {
    const query = state.searchQuery;
    const filtered = state.conversations.filter((c) => {
        if (!query) {
            return true;
        }
        return (c.title || '').toLowerCase().includes(query)
            || (c.provider_name || '').toLowerCase().includes(query);
    });

    el.conversationList.innerHTML = '';
    for (const conv of filtered) {
        const item = document.createElement('div');
        item.className = 'conv-item' + (state.activeConversation?.id === conv.id ? ' active' : '');
        item.innerHTML = `
            <div class="conv-item-info">
                <div class="conv-item-title">${escapeText(conv.title)}</div>
                <div class="conv-item-meta">${escapeText(conv.provider_name || 'No model')} · ${formatNumber((conv.total_prompt_tokens || 0) + (conv.total_completion_tokens || 0))} tok</div>
            </div>
            <button type="button" class="conv-del-btn" title="Delete conversation">✕</button>
        `;

        item.addEventListener('click', async (e) => {
            if (e.target.closest('.conv-del-btn')) {
                e.stopPropagation();
                await deleteConversation(conv.id);
                return;
            }
            if (state.isStreaming) {
                showToast('Wait for current response or press Stop first.', 'err');
                return;
            }
            await loadConversation(conv.id);
            el.deskShell.classList.remove('show-left-mobile');
        });

        el.conversationList.appendChild(item);
    }
}

async function createConversation() {
    if (state.isStreaming) {
        return;
    }
    const provider = activeProvider();
    const defaultSys = provider?.default_system_instruction || state.settings.default_system_instruction || '';

    try {
        const data = await apiFetch('/api/conversations', {
            method: 'POST',
            body: {
                provider_id: provider ? provider.id : null,
                title: 'New Conversation',
                system_instruction: defaultSys,
            },
        });
        state.conversations.unshift(data.conversation);
        applyConversation(data.conversation, [], []);
        renderConversationList();
    } catch (err) {
        showToast(err.message, 'err');
    }
}

async function loadConversation(id) {
    try {
        const data = await apiFetch(`/api/conversations/${id}`);
        applyConversation(data.conversation, data.messages || [], data.attachments || []);
        renderConversationList();
    } catch (err) {
        showToast(err.message, 'err');
    }
}

function applyConversation(conv, messages, attachments) {
    state.activeConversation = conv;
    state.messages = messages;
    state.attachments = attachments;

    el.conversationTitleInput.value = conv.title || 'New Conversation';
    if (conv.provider_id && state.providers.some((p) => p.id === conv.provider_id)) {
        el.providerSelect.value = String(conv.provider_id);
    } else if (state.providers.length > 0) {
        el.providerSelect.value = String(state.providers[0].id);
    }

    const provider = activeProvider();
    let sys = conv.system_instruction;
    if (!sys && provider?.default_system_instruction) {
        sys = provider.default_system_instruction;
    }
    if (!sys) {
        sys = state.settings.default_system_instruction || '';
    }

    el.systemInstruction.value = sys;
    el.reasoningLevel.value = conv.reasoning_level || provider?.default_reasoning_level || 'medium';
    el.paramTemp.value = Number(conv.temperature ?? provider?.default_temperature ?? 0.2).toFixed(2);
    el.paramTopP.value = Number(conv.top_p ?? provider?.default_top_p ?? 0.95).toFixed(2);
    el.paramMaxOutput.value = conv.max_output_tokens ? String(conv.max_output_tokens) : '';
    el.paramCtxOverride.value = conv.context_window_override ? String(conv.context_window_override) : '';

    renderProviderMeta(provider);
    renderStats(conv);
    renderMessages();
    renderDraftAttachments();
    updateMeters();
}

function renderStats(conv) {
    el.statTotalPrompt.textContent = formatNumber(conv?.total_prompt_tokens || 0);
    el.statTotalComp.textContent = formatNumber(conv?.total_completion_tokens || 0);
    el.statLastReal.textContent = conv?.last_real_prompt_tokens ? formatNumber(conv.last_real_prompt_tokens) : '—';
}

async function deleteConversation(id) {
    if (!confirm('Delete this conversation and its uploaded files?')) {
        return;
    }
    try {
        await apiFetch(`/api/conversations/${id}/delete`, { method: 'POST' });
        state.conversations = state.conversations.filter((c) => c.id !== id);
        if (state.activeConversation?.id === id) {
            if (state.conversations.length > 0) {
                await loadConversation(state.conversations[0].id);
            } else {
                await createConversation();
            }
        }
        renderConversationList();
    } catch (err) {
        showToast(err.message, 'err');
    }
}

async function saveRunSettings() {
    if (!state.activeConversation) {
        return;
    }
    const provider = activeProvider();
    await saveConversationPatch({
        title: el.conversationTitleInput.value.trim() || 'New Conversation',
        provider_id: provider ? provider.id : null,
        system_instruction: el.systemInstruction.value,
        reasoning_level: el.reasoningLevel.value,
        temperature: Number(el.paramTemp.value || 0.2),
        top_p: Number(el.paramTopP.value || 0.95),
        max_output_tokens: el.paramMaxOutput.value ? Number(el.paramMaxOutput.value) : null,
        context_window_override: el.paramCtxOverride.value ? Number(el.paramCtxOverride.value) : null,
    }, false);
}

async function saveConversationPatch(patch, silent = false) {
    if (!state.activeConversation) {
        return;
    }
    try {
        const data = await apiFetch(`/api/conversations/${state.activeConversation.id}/update`, {
            method: 'POST',
            body: patch,
        });
        state.activeConversation = data.conversation;
        const idx = state.conversations.findIndex((c) => c.id === data.conversation.id);
        if (idx >= 0) {
            state.conversations[idx] = data.conversation;
        }
        renderConversationList();
        if (!silent) {
            showToast('Conversation settings saved.', 'ok');
        }
    } catch (err) {
        showToast(err.message, 'err');
    }
}

async function uploadFiles(files) {
    if (!state.activeConversation) {
        return;
    }
    const provider = activeProvider();
    for (const file of files) {
        if (file.type.startsWith('image/') && provider && !provider.supports_vision) {
            showToast(`Note: "${provider.name}" has Vision disabled in Admin.`, 'err', 4500);
        }

        const formData = new FormData();
        formData.append('file', file);

        try {
            const data = await apiFetch(`/api/conversations/${state.activeConversation.id}/attachments`, {
                method: 'POST',
                body: formData,
            });
            state.attachments.push(data.attachment);
            renderDraftAttachments();
            updateMeters();
        } catch (err) {
            showToast(`${file.name}: ${err.message}`, 'err', 4500);
        }
    }
}

function renderDraftAttachments() {
    const drafts = draftAttachmentsList();
    if (drafts.length === 0) {
        el.draftAttachments.classList.add('hidden');
        el.draftAttachments.innerHTML = '';
        return;
    }

    el.draftAttachments.classList.remove('hidden');
    el.draftAttachments.innerHTML = '';

    for (const att of drafts) {
        const chip = document.createElement('div');
        chip.className = 'att-chip';
        const thumb = att.file_kind === 'image'
            ? `<img class="att-thumb" src="${escapeText(att.download_url)}" alt="">`
            : '📄';
        chip.innerHTML = `
            ${thumb}
            <span title="${escapeText(att.original_name)}">${escapeText(att.original_name)} (${formatNumber(att.estimated_tokens)} tok)</span>
            <button type="button" title="Remove">✕</button>
        `;
        chip.querySelector('button').addEventListener('click', async () => {
            try {
                await apiFetch(`/api/attachments/${att.id}/delete`, { method: 'POST' });
                state.attachments = state.attachments.filter((a) => a.id !== att.id);
                renderDraftAttachments();
                updateMeters();
            } catch (err) {
                showToast(err.message, 'err');
            }
        });
        el.draftAttachments.appendChild(chip);
    }
}

function renderMessages() {
    el.messagesContainer.innerHTML = '';

    if (state.messages.length === 0) {
        el.messagesContainer.appendChild(el.emptyState);
        el.emptyState.classList.remove('hidden');
        return;
    }

    for (const msg of state.messages) {
        el.messagesContainer.appendChild(buildMessageElement(msg, attachmentsForMessage(msg.id)));
    }
    scrollToBottom();
}

function buildMessageElement(msg, msgAttachments = [], isStreaming = false) {
    const card = document.createElement('article');
    card.className = `msg ${msg.role}`;
    card.dataset.msgId = String(msg.id || 'streaming');

    const roleLabel = msg.role === 'assistant'
        ? (msg.model_name_snapshot ? `Assistant · ${msg.model_name_snapshot}` : 'Assistant')
        : (msg.role === 'user' ? 'You' : 'System');

    const tokenLabel = msg.real_completion_tokens
        ? `${formatNumber(msg.real_completion_tokens)} out`
        : (msg.real_prompt_tokens
            ? `${formatNumber(msg.real_prompt_tokens)} in`
            : `~${formatNumber(msg.estimated_tokens)} tok`);

    const timeLabel = msg.generation_ms ? ` · ${(msg.generation_ms / 1000).toFixed(1)}s` : '';

    const header = document.createElement('div');
    header.className = 'msg-header';
    header.innerHTML = `
        <span class="msg-role">${escapeText(roleLabel)}</span>
        <div class="msg-meta-actions">
            <span class="msg-tokens">${escapeText(tokenLabel + timeLabel)}</span>
            ${msg.id ? `<button type="button" class="code-action-btn" data-delete-msg="${msg.id}" title="Delete message">Delete</button>` : ''}
        </div>
    `;
    card.appendChild(header);

    if (msgAttachments.length > 0) {
        const attWrap = document.createElement('div');
        attWrap.className = 'msg-attachments';
        for (const att of msgAttachments) {
            if (att.file_kind === 'image') {
                const img = document.createElement('img');
                img.className = 'msg-image-preview';
                img.src = att.download_url;
                img.alt = att.original_name;
                attWrap.appendChild(img);
            } else {
                const link = document.createElement('a');
                link.className = 'att-chip';
                link.href = att.download_url;
                link.target = '_blank';
                link.innerHTML = `📄 <span>${escapeText(att.original_name)}</span>`;
                attWrap.appendChild(link);
            }
        }
        card.appendChild(attWrap);
    }

    if (isStreaming) {
        const loading = document.createElement('div');
        loading.className = 'stream-loading';
        loading.innerHTML = `
            <div class="stream-loading-text">
                <span class="stream-loading-label">Connecting to model...</span>
                <span class="stream-loading-timer">0s</span>
            </div>
            <div class="stream-progress-track">
                <div class="stream-progress-bar"></div>
            </div>
        `;
        card.appendChild(loading);
    }

    if (msg.reasoning_content || isStreaming) {
        const thinkDetails = document.createElement('details');
        thinkDetails.className = 'thinking-box' + (msg.reasoning_content ? '' : ' hidden');
        thinkDetails.open = isStreaming && Boolean(msg.reasoning_content);
        thinkDetails.innerHTML = `
            <summary>Reasoning / Thinking</summary>
            <div class="thinking-content">${escapeText(msg.reasoning_content || '')}</div>
        `;
        card.appendChild(thinkDetails);
    }

    const body = document.createElement('div');
    body.className = 'msg-body';
    body.innerHTML = renderMarkdown(msg.content || '', { isStreaming });
    card.appendChild(body);

    return card;
}

function scrollToBottom() {
    el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
}

function updateMeters() {
    const provider = activeProvider();
    const draftText = el.promptInput.value || '';
    const draftTokens = estimateTextTokens(draftText);
    const sysTokens = estimateTextTokens(el.systemInstruction.value || '');

    let historyTokens = 0;
    for (const msg of state.messages) {
        historyTokens += Number(msg.estimated_tokens || estimateTextTokens(msg.content || ''));
    }

    let draftAttTokens = 0;
    for (const att of draftAttachmentsList()) {
        draftAttTokens += Number(att.estimated_tokens || 0);
    }

    const totalPrompt = sysTokens + historyTokens + draftAttTokens + draftTokens;
    el.composerTokenHint.textContent = `Draft: ${formatNumber(draftTokens + draftAttTokens)} tok`;

    const ctxOverride = el.paramCtxOverride.value ? Number(el.paramCtxOverride.value) : null;
    const est = estimateVram({
        provider,
        settings: state.settings,
        promptTokens: totalPrompt,
        contextOverride: ctxOverride,
    });

    el.ctxTokensLabel.textContent = `${formatNumber(est.promptTokens)} / ${formatNumber(est.contextWindow)}`;
    el.ctxMeterFill.style.width = `${Math.min(100, est.contextPercent)}%`;
    el.ctxMeterFill.className = `meter-fill ${est.contextPercent >= 95 ? 'critical' : (est.contextPercent >= 80 ? 'warning' : 'ok')}`;
    el.ctxBreakdownLabel.textContent = `Sys ${formatNumber(sysTokens)} · Chat ${formatNumber(historyTokens)} · Draft ${formatNumber(draftTokens + draftAttTokens)}`;

    if (est.isLocal) {
        el.vramBlock.classList.remove('hidden');
        if (est.ramConfigured && est.usableRam !== null) {
            el.vramLabel.textContent = `${est.estimatedVramGb.toFixed(1)} / ${est.usableRam.toFixed(1)} GB`;
            el.vramMeterFill.style.width = `${Math.min(100, est.vramPercent)}%`;
            el.vramMeterFill.className = `meter-fill ${est.status}`;
            el.headerVramPill.textContent = `${est.estimatedVramGb.toFixed(1)}G / ${formatNumber(est.promptTokens)} tok`;
        } else {
            el.vramLabel.textContent = `${est.estimatedVramGb.toFixed(1)} GB / RAM not set`;
            el.vramMeterFill.style.width = '0%';
            el.vramMeterFill.className = 'meter-fill ok';
            el.headerVramPill.textContent = `${est.estimatedVramGb.toFixed(1)}G / ${formatNumber(est.promptTokens)} tok`;
        }
        el.vramBreakdownLabel.textContent = `Weights ${est.weightsGb.toFixed(1)}G + KV ${est.kvCurrentGb.toFixed(2)}G (max ctx ${est.estimatedMaxVramGb.toFixed(1)}G) + OH ${est.overheadGb.toFixed(1)}G`;
    } else {
        el.vramBlock.classList.add('hidden');
        el.headerVramPill.textContent = `${formatNumber(est.promptTokens)} / ${formatNumber(est.contextWindow)} tok`;
    }

    el.headerVramPill.className = `status-pill ${est.status}`;

    if (est.warning) {
        el.vramWarning.textContent = est.warning;
        el.vramWarning.classList.remove('hidden');
    } else {
        el.vramWarning.classList.add('hidden');
    }
}

function setStreamingUi(active) {
    state.isStreaming = active;
    el.sendBtn.classList.toggle('hidden', active);
    el.stopBtn.classList.toggle('hidden', !active);
    el.promptInput.disabled = active;
    el.attachBtn.disabled = active;
}

function stopStreaming() {
    if (state.abortController) {
        state.abortController.abort();
        state.abortController = null;
    }
}

async function sendMessage() {
    if (state.isStreaming || !state.activeConversation) {
        return;
    }

    const provider = activeProvider();
    if (!provider) {
        showToast('Please configure an active AI model in Admin first.', 'err');
        return;
    }

    const prompt = el.promptInput.value.trim();
    const drafts = draftAttachmentsList();
    if (!prompt && drafts.length === 0) {
        return;
    }

    const payload = {
        content: prompt,
        attachment_ids: drafts.map((a) => a.id),
        provider_id: provider.id,
        system_instruction: el.systemInstruction.value,
        reasoning_level: el.reasoningLevel.value,
        temperature: Number(el.paramTemp.value || 0.2),
        top_p: Number(el.paramTopP.value || 0.95),
        max_output_tokens: el.paramMaxOutput.value ? Number(el.paramMaxOutput.value) : null,
        context_window_override: el.paramCtxOverride.value ? Number(el.paramCtxOverride.value) : null,
    };

    el.promptInput.value = '';
    autoResizeTextarea();
    setStreamingUi(true);

    const controller = new AbortController();
    state.abortController = controller;

    // Show immediate loading card right away so the user always gets instant visual feedback.
    el.emptyState.classList.add('hidden');
    let streamCard = buildMessageElement({
        id: null,
        role: 'assistant',
        content: '',
        reasoning_content: '',
        model_name_snapshot: provider.model_name,
        estimated_tokens: 0,
    }, [], true);
    let streamBody = streamCard.querySelector('.msg-body');
    let streamThinkBox = streamCard.querySelector('.thinking-box');
    let streamThinkContent = streamCard.querySelector('.thinking-content');
    let streamLoadingBox = streamCard.querySelector('.stream-loading');
    let streamLoadingLabel = streamCard.querySelector('.stream-loading-label');
    let streamLoadingTimer = streamCard.querySelector('.stream-loading-timer');
    let streamRoleEl = streamCard.querySelector('.msg-role');

    el.messagesContainer.appendChild(streamCard);
    scrollToBottom();

    const startedAt = Date.now();
    const timerHandle = setInterval(() => {
        if (streamLoadingTimer) {
            const secs = Math.floor((Date.now() - startedAt) / 1000);
            streamLoadingTimer.textContent = `${secs}s`;
        }
    }, 1000);

    let rawAnswer = '';
    let rawReasoning = '';
    let rafPending = false;
    let receivedDone = false;
    let receivedError = false;

    const hideLoading = () => {
        if (streamLoadingBox) {
            streamLoadingBox.classList.add('hidden');
        }
    };

    const scheduleRender = () => {
        if (rafPending || !streamBody) {
            return;
        }
        rafPending = true;
        requestAnimationFrame(() => {
            rafPending = false;
            const shouldStick = (el.messagesContainer.scrollHeight - el.messagesContainer.scrollTop - el.messagesContainer.clientHeight) < 120;
            if (rawReasoning && streamThinkBox && streamThinkContent) {
                streamThinkBox.classList.remove('hidden');
                streamThinkContent.textContent = rawReasoning;
            }
            if (rawAnswer || rawReasoning) {
                hideLoading();
            }
            streamBody.innerHTML = renderMarkdown(rawAnswer, { isStreaming: true });
            if (shouldStick) {
                scrollToBottom();
            }
        });
    };

    try {
        const response = await fetch(apiUrl(`/api/conversations/${state.activeConversation.id}/stream`), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-TOKEN': getCsrfToken(),
                'Accept': 'text/event-stream',
            },
            body: wrapPayloadBase64 ? wrapPayloadBase64(payload) : JSON.stringify(payload),
            signal: controller.signal,
        });

        if (!response.ok || !response.body) {
            let errText = `Stream failed (HTTP ${response.status})`;
            try {
                const json = await response.json();
                errText = json.error || errText;
            } catch (_) {
                // Keep default error text.
            }
            throw new Error(errText);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { value, done } = await reader.read();
            if (done) {
                break;
            }

            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split(/\r?\n\r?\n/);
            buffer = blocks.pop() || '';

            for (const block of blocks) {
                let eventName = 'message';
                let dataLines = [];
                for (const line of block.split(/\r?\n/)) {
                    if (line.startsWith(':')) {
                        continue;
                    }
                    if (line.startsWith('event:')) {
                        eventName = line.slice(6).trim();
                    } else if (line.startsWith('data:')) {
                        dataLines.push(line.slice(5).trim());
                    }
                }
                const dataLine = dataLines.join('\n');
                if (!dataLine) {
                    continue;
                }

                let eventData;
                try {
                    eventData = JSON.parse(dataLine);
                } catch (_) {
                    continue;
                }

                if (eventName === 'start') {
                    if (streamLoadingLabel) {
                        streamLoadingLabel.textContent = `Waiting for ${eventData.provider?.model_name || provider.model_name}...`;
                    }
                    if (streamRoleEl && eventData.provider?.model_name) {
                        streamRoleEl.textContent = `Assistant · ${eventData.provider.model_name}`;
                    }
                    if (eventData.conversation) {
                        state.activeConversation = eventData.conversation;
                        el.conversationTitleInput.value = eventData.conversation.title;
                        const idx = state.conversations.findIndex((c) => c.id === eventData.conversation.id);
                        if (idx >= 0) {
                            state.conversations[idx] = eventData.conversation;
                        }
                        renderConversationList();
                    }
                    if (eventData.user_message) {
                        state.messages.push(eventData.user_message);
                        const linked = eventData.user_attachments || [];
                        for (const att of linked) {
                            const localAtt = state.attachments.find((a) => a.id === att.id);
                            if (localAtt) {
                                localAtt.message_id = eventData.user_message.id;
                            }
                        }
                        const userEl = buildMessageElement(eventData.user_message, linked);
                        el.messagesContainer.insertBefore(userEl, streamCard);
                        renderDraftAttachments();
                        scrollToBottom();
                    }
                } else if (eventName === 'reasoning') {
                    rawReasoning += eventData.text || '';
                    scheduleRender();
                } else if (eventName === 'delta') {
                    rawAnswer += eventData.text || '';
                    scheduleRender();
                } else if (eventName === 'done') {
                    receivedDone = true;
                    hideLoading();
                    if (eventData.assistant_message) {
                        state.messages.push(eventData.assistant_message);
                        const finalCard = buildMessageElement(eventData.assistant_message, [], false);
                        streamCard.replaceWith(finalCard);
                    }
                    if (eventData.conversation) {
                        state.activeConversation = eventData.conversation;
                        const idx = state.conversations.findIndex((c) => c.id === eventData.conversation.id);
                        if (idx >= 0) {
                            state.conversations[idx] = eventData.conversation;
                        }
                        renderStats(eventData.conversation);
                        renderConversationList();
                    }
                    scrollToBottom();
                } else if (eventName === 'error') {
                    receivedError = true;
                    hideLoading();
                    const errMsg = eventData.message || 'Streaming error.';
                    showToast(errMsg, 'err', 7000);
                    if (streamBody) {
                        streamBody.innerHTML = (rawAnswer ? renderMarkdown(rawAnswer, { isStreaming: false }) : '')
                            + `<div class="alert alert-error">${escapeText(errMsg)}</div>`;
                    }
                }
            }
        }

        if (!receivedDone && !receivedError) {
            hideLoading();
            const warnMsg = 'Stream ended unexpectedly before completion (possible server/proxy timeout). Check server error logs or model name.';
            showToast(warnMsg, 'err', 7000);
            if (streamBody) {
                streamBody.innerHTML = (rawAnswer ? renderMarkdown(rawAnswer, { isStreaming: false }) : '')
                    + `<div class="alert alert-error">${escapeText(warnMsg)}</div>`;
            }
        }
    } catch (err) {
        hideLoading();
        if (err.name === 'AbortError') {
            showToast('Generation stopped.', 'ok');
            if (streamBody) {
                streamBody.innerHTML = renderMarkdown((rawAnswer || '') + '\n\n*(Stopped)*', { isStreaming: false });
            }
        } else {
            showToast(err.message || 'Failed to send message.', 'err', 7000);
            if (streamBody && !rawAnswer) {
                streamBody.innerHTML = `<div class="alert alert-error">${escapeText(err.message || 'Failed to send message.')}</div>`;
            }
        }
    } finally {
        clearInterval(timerHandle);
        state.abortController = null;
        setStreamingUi(false);
        updateMeters();
        el.promptInput.focus();
    }
}

document.addEventListener('DOMContentLoaded', init);
