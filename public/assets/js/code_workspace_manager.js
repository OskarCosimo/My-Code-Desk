// public/assets/js/code_workspace_manager.js

import { extractCodeFiles } from './markdown.js';

const STORAGE_KEY_RENDERER = 'mcd_code_renderer';
const STORAGE_KEY_WS_OPEN = 'mcd_workspace_panel_open';

let hostIdCounter = 1;

/**
 * Returns the saved default code renderer ('wysiwyg' | 'hljs').
 */
export function getPreferredRenderer() {
    try {
        const saved = window.localStorage.getItem(STORAGE_KEY_RENDERER);
        if (saved === 'hljs' || saved === 'wysiwyg') {
            return saved;
        }
    } catch (_) {
        // Ignore storage errors (e.g. private browsing restrictions).
    }
    return 'wysiwyg';
}

/**
 * Persists the default code renderer preference ('wysiwyg' | 'hljs').
 */
export function setPreferredRenderer(mode) {
    const normalized = mode === 'hljs' ? 'hljs' : 'wysiwyg';
    try {
        window.localStorage.setItem(STORAGE_KEY_RENDERER, normalized);
    } catch (_) {
        // Ignore storage errors.
    }
    return normalized;
}

/**
 * Returns whether the dedicated conversation Code Workspace panel was left open.
 */
export function getWorkspacePanelOpenPref() {
    try {
        return window.localStorage.getItem(STORAGE_KEY_WS_OPEN) === '1';
    } catch (_) {
        return false;
    }
}

/**
 * Persists the open/closed state of the dedicated conversation Code Workspace panel.
 */
export function setWorkspacePanelOpenPref(isOpen) {
    try {
        window.localStorage.setItem(STORAGE_KEY_WS_OPEN, isOpen ? '1' : '0');
    } catch (_) {
        // Ignore storage errors.
    }
}

/**
 * Resolves the MyWysiwyg constructor from window, globalThis, or top-level lexical scope.
 */
function getMyWysiwygConstructor() {
    if (typeof window.MyWysiwyg === 'function') {
        return window.MyWysiwyg;
    }
    if (typeof globalThis.MyWysiwyg === 'function') {
        return globalThis.MyWysiwyg;
    }
    // Top-level `class MyWysiwyg` in classic scripts lives in the global lexical environment, not on `window`.
    if (typeof MyWysiwyg === 'function') {
        return MyWysiwyg;
    }
    return null;
}

/**
 * Checks whether My-WYSIWYG and the codeWorkspace plugin are loaded and registered.
 */
export function isCodeWorkspaceAvailable() {
    const WysiwygCtor = getMyWysiwygConstructor();
    if (!WysiwygCtor) {
        return false;
    }
    if (typeof WysiwygCtor.getRegisteredPlugins === 'function') {
        const plugins = WysiwygCtor.getRegisteredPlugins();
        return Array.isArray(plugins) && plugins.includes('codeWorkspace');
    }
    return true;
}

/**
 * Formats user-edited workspace files as a markdown block for the next AI prompt.
 */
export function formatEditedFilesForPrompt(editedFiles) {
    const entries = editedFiles instanceof Map
        ? Array.from(editedFiles.values())
        : (Array.isArray(editedFiles) ? editedFiles : []);

    if (entries.length === 0) {
        return '';
    }

    const sections = entries.map((file) => {
        const path = String(file.path || 'file.txt');
        const base = path.split('/').pop() || path;
        const dotIdx = base.lastIndexOf('.');
        const lang = dotIdx >= 0 ? base.slice(dotIdx + 1).toLowerCase() : 'text';
        const safeContent = String(file.content ?? '');
        return `File: \`${path}\`\n\`\`\`${lang}\n${safeContent}\n\`\`\``;
    });

    return `[Updated files edited by user in Code Workspace]\n\n${sections.join('\n\n')}`;
}

/**
 * Normalizes a file array into the format expected by the codeWorkspace plugin.
 */
function toPluginFiles(files) {
    return (Array.isArray(files) ? files : []).map((file) => ({
        path: String(file.path || 'snippet.txt'),
        content: String(file.content ?? ''),
        status: file.status === 'modified' ? 'modified' : 'created',
    }));
}

/**
 * Aggregates code files across all assistant messages in a conversation.
 * Explicit paths appearing again in later turns are marked as 'modified'.
 */
export function aggregateConversationFiles(messages, streamingContent = null) {
    const fileMap = new Map();
    const order = [];
    let unnamedCounter = 1;

    const processContent = (rawContent) => {
        if (!rawContent) {
            return;
        }
        const extracted = extractCodeFiles(rawContent);
        if (!extracted.hasCode) {
            return;
        }

        for (const file of extracted.files) {
            let targetPath = file.path;

            // Give unnamed snippets sequential names across turns so they do not overwrite each other.
            if (!file.explicitPath) {
                const baseName = targetPath.split('/').pop() || 'snippet.txt';
                const dotIdx = baseName.lastIndexOf('.');
                const ext = dotIdx >= 0 ? baseName.slice(dotIdx) : '.txt';
                targetPath = `snippet-${unnamedCounter++}${ext}`;
            }

            const existing = fileMap.get(targetPath);
            if (existing) {
                fileMap.set(targetPath, {
                    path: targetPath,
                    content: file.content,
                    lang: file.lang,
                    status: 'modified',
                    closed: file.closed,
                    lineCount: file.lineCount,
                    explicitPath: file.explicitPath,
                });
            } else {
                order.push(targetPath);
                fileMap.set(targetPath, {
                    path: targetPath,
                    content: file.content,
                    lang: file.lang,
                    status: 'created',
                    closed: file.closed,
                    lineCount: file.lineCount,
                    explicitPath: file.explicitPath,
                });
            }
        }
    };

    for (const msg of Array.isArray(messages) ? messages : []) {
        if (msg && msg.role === 'assistant') {
            processContent(msg.content || '');
        }
    }

    if (typeof streamingContent === 'string' && streamingContent.length > 0) {
        processContent(streamingContent);
    }

    return order.map((path) => fileMap.get(path)).filter(Boolean);
}

/**
 * Updates the active visual state of the top-left Explorer toggle button.
 */
function syncExplorerToggleButton(editor) {
    if (!editor?.container || typeof editor.updateToolbarButtonState !== 'function') {
        return;
    }
    const root = editor.container.querySelector('.mw-cw-root');
    const isCollapsed = root ? root.classList.contains('mw-cw-sidebar-collapsed') : false;
    editor.updateToolbarButtonState('mcdToggleExplorer', !isCollapsed);
}

/**
 * Sets sidebar collapsed state safely without assuming toggleSidebar(boolean) polarity.
 */
function setSidebarCollapsedState(editor, ws, shouldCollapse) {
    if (!editor?.container || typeof ws?.toggleSidebar !== 'function') {
        return;
    }
    const root = editor.container.querySelector('.mw-cw-root');
    if (!root) {
        return;
    }
    const isCollapsed = root.classList.contains('mw-cw-sidebar-collapsed');
    if (shouldCollapse && !isCollapsed) {
        ws.toggleSidebar();
    } else if (!shouldCollapse && isCollapsed) {
        ws.toggleSidebar();
    }
    syncExplorerToggleButton(editor);
}

/**
 * Creates a managed My-WYSIWYG Code Workspace controller bound to a textarea element.
 */
export function createWorkspaceController(hostTextarea, options = {}) {
    const WysiwygCtor = getMyWysiwygConstructor();
    if (!hostTextarea || !WysiwygCtor || !isCodeWorkspaceAvailable()) {
        return null;
    }

    if (!hostTextarea.id) {
        hostTextarea.id = `mcd-ws-host-${hostIdCounter++}`;
    }

    const initialFiles = toPluginFiles(options.files || []);
    const activePath = options.activePath || (initialFiles[0]?.path ?? null);
    const collapseWhenSingle = Boolean(options.collapseSidebarWhenSingleFile);
    let onUserFileChange = typeof options.onUserFileChange === 'function' ? options.onUserFileChange : null;

    let editor = null;
    try {
        editor = new WysiwygCtor(`#${hostTextarea.id}`, {
            lang: options.lang || 'en',
            theme: options.theme || 'dark',
            minHeight: options.minHeight || '280px',
            maxHeight: options.maxHeight || '560px',
            showWordCount: false,
            readOnly: false,
            toolbar: ['fullscreen'],
            plugins: [
                [
                    'codeWorkspace',
                    {
                        autoOpen: true,
                        sidebarWidth: options.sidebarWidth ?? 210,
                        minSidebarWidth: options.minSidebarWidth ?? 150,
                        maxSidebarWidth: options.maxSidebarWidth ?? 380,
                        tabSize: 4,
                        syntaxHighlight: true,
                        syncToTextarea: false,
                        allowCreateFile: Boolean(options.allowCreateFile),
                        allowDeleteFile: Boolean(options.allowDeleteFile),
                        files: initialFiles,
                    },
                ],
            ],
        });
    } catch (err) {
        console.error('Failed to initialize My-WYSIWYG Code Workspace:', err);
        return null;
    }

    const ws = typeof editor.getPlugin === 'function' ? editor.getPlugin('codeWorkspace') : null;
    if (!ws) {
        try {
            editor.destroy();
        } catch (_) {
            // Ignore teardown errors.
        }
        return null;
    }

    // Add a visible Explorer toggle button on the left side of the toolbar (same row as fullscreen).
    if (typeof editor.addToolbarButton === 'function') {
        editor.addToolbarButton('mcdToggleExplorer', {
            title: 'Show / Hide File Explorer',
            toggle: true,
            allowInReadOnly: true,
            allowInHtmlView: true,
            icon: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="9" y1="3" x2="9" y2="21"></line></svg><span class="mcd-explorer-btn-label">Files</span>',
            onClick: () => {
                if (typeof ws.toggleSidebar === 'function') {
                    ws.toggleSidebar();
                    syncExplorerToggleButton(editor);
                }
            },
        }, 'start');
    }

    let isProgrammaticSync = true;
    try {
        if (typeof ws.isOpen === 'function' && !ws.isOpen()) {
            ws.open(initialFiles, activePath);
        } else if (activePath && initialFiles.length > 0 && typeof ws.selectFile === 'function') {
            ws.selectFile(activePath);
        }
        if (collapseWhenSingle && initialFiles.length === 1) {
            setSidebarCollapsedState(editor, ws, true);
        } else {
            syncExplorerToggleButton(editor);
        }
    } finally {
        isProgrammaticSync = false;
    }

    const lastContents = new Map();
    const lastStatuses = new Map();
    for (const file of initialFiles) {
        lastContents.set(file.path, file.content);
        lastStatuses.set(file.path, file.status);
    }

    let destroyed = false;

    const handleContainerClick = (event) => {
        if (destroyed || !editor?.container) {
            return;
        }
        // Keep the top Explorer toggle state synced if the bottom statusbar button is clicked.
        if (event.target.closest('.mw-cw-status-btn')) {
            requestAnimationFrame(() => syncExplorerToggleButton(editor));
            return;
        }
        // If closing the last open tab leaves the editor empty while Explorer is collapsed, open Explorer automatically.
        if (event.target.closest('.mw-cw-tab-close')) {
            requestAnimationFrame(() => {
                if (destroyed || !editor?.container) {
                    return;
                }
                const remainingTabs = editor.container.querySelectorAll('.mw-cw-tab').length;
                if (remainingTabs === 0) {
                    setSidebarCollapsedState(editor, ws, false);
                }
            });
        }
    };

    if (editor.container) {
        editor.container.addEventListener('click', handleContainerClick);
    }

    const handleUserFileChange = (event) => {
        if (destroyed || isProgrammaticSync) {
            return;
        }
        const file = event?.detail?.file;
        if (!file || !file.path) {
            return;
        }
        const path = String(file.path);
        const nextContent = String(file.content ?? '');
        const prevContent = lastContents.get(path);
        if (prevContent === nextContent) {
            return;
        }
        lastContents.set(path, nextContent);
        lastStatuses.set(path, 'modified');

        if (typeof onUserFileChange === 'function') {
            onUserFileChange({
                path,
                content: nextContent,
                status: 'modified',
            });
        }
    };

    hostTextarea.addEventListener('mywysiwyg:workspace-file-change', handleUserFileChange);

    const syncFiles = (nextRawFiles, syncOptions = {}) => {
        if (destroyed) {
            return;
        }

        const nextFiles = toPluginFiles(nextRawFiles);
        const {
            activePath: requestedActive = null,
            isStreaming = false,
            forceReset = false,
            selectNewFile = isStreaming,
        } = syncOptions;

        const nextPaths = new Set(nextFiles.map((f) => f.path));
        const hasRemovedFile = Array.from(lastContents.keys()).some((path) => !nextPaths.has(path));

        isProgrammaticSync = true;
        try {
            if (forceReset || hasRemovedFile) {
                const currentActive = ws.getActiveFile?.()?.path || null;
                const targetActive = requestedActive && nextPaths.has(requestedActive)
                    ? requestedActive
                    : (currentActive && nextPaths.has(currentActive) ? currentActive : (nextFiles[0]?.path ?? null));

                ws.setFiles(nextFiles, targetActive);
                lastContents.clear();
                lastStatuses.clear();
                for (const file of nextFiles) {
                    lastContents.set(file.path, file.content);
                    lastStatuses.set(file.path, file.status);
                }
            } else {
                let newlyAddedPath = null;
                let lastUpdatedPath = null;

                for (const file of nextFiles) {
                    if (!lastContents.has(file.path)) {
                        ws.addFile(file.path, file.content, file.status, Boolean(selectNewFile));
                        lastContents.set(file.path, file.content);
                        lastStatuses.set(file.path, file.status);
                        newlyAddedPath = file.path;
                        continue;
                    }

                    const prevContent = lastContents.get(file.path) ?? '';
                    const prevStatus = lastStatuses.get(file.path) ?? 'created';

                    if (file.content !== prevContent) {
                        if (
                            isStreaming
                            && file.status === prevStatus
                            && file.content.startsWith(prevContent)
                            && file.content.length > prevContent.length
                        ) {
                            const chunk = file.content.slice(prevContent.length);
                            ws.appendToFile(file.path, chunk, true);
                        } else {
                            ws.updateFile(file.path, file.content, file.status);
                        }
                        lastContents.set(file.path, file.content);
                        lastStatuses.set(file.path, file.status);
                        lastUpdatedPath = file.path;
                    } else if (file.status !== prevStatus) {
                        ws.updateFile(file.path, file.content, file.status);
                        lastStatuses.set(file.path, file.status);
                    }
                }

                if (requestedActive && nextPaths.has(requestedActive)) {
                    ws.selectFile(requestedActive);
                } else if (isStreaming && selectNewFile && !newlyAddedPath && lastUpdatedPath) {
                    const active = ws.getActiveFile?.();
                    if (!active || active.path !== lastUpdatedPath) {
                        ws.selectFile(lastUpdatedPath);
                    }
                }
            }

            if (collapseWhenSingle) {
                if (nextFiles.length === 1) {
                    setSidebarCollapsedState(editor, ws, true);
                } else if (nextFiles.length > 1) {
                    setSidebarCollapsedState(editor, ws, false);
                }
            }
        } finally {
            isProgrammaticSync = false;
        }
    };

    const selectFile = (path) => {
        if (!destroyed && path && typeof ws.selectFile === 'function') {
            ws.selectFile(path);
        }
    };

    const setOnUserFileChange = (fn) => {
        onUserFileChange = typeof fn === 'function' ? fn : null;
    };

    const destroy = () => {
        if (destroyed) {
            return;
        }
        destroyed = true;
        if (editor?.container) {
            editor.container.removeEventListener('click', handleContainerClick);
        }
        hostTextarea.removeEventListener('mywysiwyg:workspace-file-change', handleUserFileChange);
        lastContents.clear();
        lastStatuses.clear();
        try {
            editor.destroy();
        } catch (_) {
            // Ignore teardown errors if the host DOM node was already removed.
        }
    };

    return {
        hostTextarea,
        editor,
        ws,
        syncFiles,
        selectFile,
        setOnUserFileChange,
        destroy,
        getFiles: () => (destroyed ? [] : ws.getFiles()),
        getActiveFile: () => (destroyed ? null : ws.getActiveFile()),
    };
}

/**
 * Manages multiple inline Code Workspace instances keyed by message identifier.
 */
export function createInlineWorkspaceManager() {
    const instances = new Map();

    const destroy = (key) => {
        const existing = instances.get(key);
        if (!existing) {
            return;
        }
        existing.destroy();
        instances.delete(key);
    };

    const destroyAll = () => {
        for (const controller of instances.values()) {
            controller.destroy();
        }
        instances.clear();
    };

    const get = (key) => instances.get(key) || null;

    const mountOrSync = (key, hostTextarea, files, options = {}) => {
        const existing = instances.get(key);
        if (existing && existing.hostTextarea === hostTextarea) {
            if ('onUserFileChange' in options) {
                existing.setOnUserFileChange(options.onUserFileChange);
            }
            existing.syncFiles(files, options);
            return existing;
        }

        if (existing) {
            existing.destroy();
            instances.delete(key);
        }

        const created = createWorkspaceController(hostTextarea, Object.assign({}, options, { files }));
        if (created) {
            instances.set(key, created);
        }
        return created;
    };

    return {
        get,
        mountOrSync,
        destroy,
        destroyAll,
    };
}
