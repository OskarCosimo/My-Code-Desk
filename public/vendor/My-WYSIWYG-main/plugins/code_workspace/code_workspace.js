// plugins/code_workspace.js

/**
 * plugins/code_workspace.js
 * Split code workspace plugin for My WYSIWYG.
 * Provides a collapsible file explorer, tabbed editor, synchronized line numbers,
 * lightweight syntax highlighting, status badges, and clipboard copy support.
 */
class MyWysiwygCodeWorkspace {
    /**
     * @param {MyWysiwyg} editor
     * @param {object} [options]
     */
    constructor(editor, options = {}) {
        this.name = 'codeWorkspace';
        this.version = '1.0.0';
        this.editor = editor;
        this.options = Object.assign({
            autoOpen: false,
            showToolbarButton: true,
            toolbarPosition: 'code', // Inserts right after the core 'code' button if present
            sidebarWidth: 220,
            minSidebarWidth: 150,
            maxSidebarWidth: 420,
            tabSize: 4,
            syntaxHighlight: true,
            syncToTextarea: false,
            allowCreateFile: true,
            allowDeleteFile: true,
            files: [] // Array of { path, content, status?: 'created'|'modified'|'unchanged', language?: string }
        }, options);

        // Fallback dictionary strings in case core i18n file lacks plugin keys
        this.i18n = {
            en: {
                codeWorkspace: 'Code Workspace',
                explorer: 'Explorer',
                files: 'Files',
                copyCode: 'Copy',
                copied: 'Copied!',
                newFile: 'New File',
                deleteFile: 'Delete File',
                fileNamePlaceholder: 'path/to/file.js',
                noFiles: 'No files yet',
                line: 'Ln',
                col: 'Col',
                statusCreated: 'Created',
                statusModified: 'Modified',
                closeWorkspace: 'Back to Editor'
            }
        };

        this.toolbarActions = {
            codeWorkspace: {
                title: 'Code Workspace',
                toggle: true,
                allowInReadOnly: true,
                allowInHtmlView: true,
                icon: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="9" y1="3" x2="9" y2="21"></line><polyline points="14 9 12 12 14 15"></polyline><polyline points="17 9 19 12 17 15"></polyline></svg>',
                onClick: () => this.toggle()
            }
        };

        this._files = new Map();
        this._openTabs = [];
        this._collapsedDirs = new Set();
        this._activePath = null;
        this._isOpen = false;
        this._isSidebarOpen = true;
        this._isReadOnly = false;
        this._copyTimer = null;
        this._isResizing = false;
        this._highlightRaf = null;
        this._boundResizeMove = this._onResizeMove.bind(this);
        this._boundResizeEnd = this._onResizeEnd.bind(this);

        // DOM references
        this.root = null;
        this.sidebar = null;
        this.treeEl = null;
        this.newFileForm = null;
        this.newFileInput = null;
        this.splitter = null;
        this.tabsBar = null;
        this.tabsList = null;
        this.copyBtn = null;
        this.breadcrumbEl = null;
        this.gutterEl = null;
        this.highlightPre = null;
        this.highlightCode = null;
        this.codeInput = null;
        this.emptyState = null;
        this.statusBar = null;
        this.statusLeft = null;
        this.statusRight = null;
        this.activeLineHighlight = null;
        this._lastLineCount = 0;
    }

    /* --- PLUGIN LIFECYCLE HOOKS --- */

    init(editor) {
        this.editor = editor;
        this._isReadOnly = Boolean(editor.isReadOnly);

        this._buildDOM();

        // Mount split workspace right after the toolbar inside the core container
        if (editor.toolbar && editor.toolbar.nextSibling) {
            editor.container.insertBefore(this.root, editor.toolbar.nextSibling);
        } else {
            editor.container.appendChild(this.root);
        }

        if (this.options.showToolbarButton && !editor.toolbarButtons.has('codeWorkspace')) {
            const pos = editor.toolbarButtons.has(this.options.toolbarPosition)
                ? this.options.toolbarPosition
                : 'end';
            editor.addToolbarButton('codeWorkspace', this.toolbarActions.codeWorkspace, pos);
        }

        if (Array.isArray(this.options.files) && this.options.files.length > 0) {
            this.setFiles(this.options.files);
        } else {
            this._renderAll();
        }

        this._applyReadOnlyState();

        if (this.options.autoOpen) {
            this.open();
        }
    }

    onThemeChange() {
        // Styles respond automatically via --my-wysiwyg-* theme variables
    }

    onReadOnlyChange(editor, flag) {
        this._isReadOnly = Boolean(flag);
        this._applyReadOnlyState();
    }

    onFullscreenToggle(editor, isFullscreen) {
        if (this.root) {
            this.root.classList.toggle('mw-cw-fullscreen', isFullscreen);
        }
    }

    onHtmlViewToggle(editor, isHtmlView) {
        if (isHtmlView && this._isOpen) {
            this.close();
        }
    }

    onBeforeSync(editor) {
        if (!this.options.syncToTextarea || !this._isOpen) {
            return false;
        }
        editor.textarea.value = JSON.stringify({
            activeFile: this._activePath,
            files: this.getFiles()
        });
        return true;
    }

    onDestroy() {
        if (this._copyTimer) {
            clearTimeout(this._copyTimer);
            this._copyTimer = null;
        }
        if (this._highlightRaf !== null) {
            cancelAnimationFrame(this._highlightRaf);
            this._highlightRaf = null;
        }
        document.removeEventListener('mousemove', this._boundResizeMove);
        document.removeEventListener('mouseup', this._boundResizeEnd);

        if (this.editor && this.editor.container) {
            this.editor.container.classList.remove('mw-cw-active');
        }
        if (this.editor && this.editor.editor) {
            this.editor.editor.classList.remove('my-wysiwyg-hidden');
        }
        if (this.editor && this.editor.statusbar) {
            this.editor.statusbar.classList.remove('my-wysiwyg-hidden');
        }
        if (this.root && this.root.parentNode) {
            this.root.parentNode.removeChild(this.root);
        }
    }

    /* --- PUBLIC API --- */

    /**
     * Opens the split code workspace view
     * @param {Array<object>} [files] - Optional files array to load before opening
     * @param {string} [activePath] - Optional file path to activate
     */
    open(files, activePath) {
        if (Array.isArray(files)) {
            this.setFiles(files, activePath);
        } else if (activePath && this._files.has(activePath)) {
            this.selectFile(activePath);
        }

        if (this._isOpen) return;
        this._isOpen = true;

        this.editor.container.classList.add('mw-cw-active');
        this.editor.editor.classList.add('my-wysiwyg-hidden');
        this.editor.statusbar.classList.add('my-wysiwyg-hidden');
        this.root.classList.remove('my-wysiwyg-hidden');

        // Close any open rich-text popovers
        if (this.editor._closeDialog) this.editor._closeDialog();
        if (this.editor._hideLinkTooltip) this.editor._hideLinkTooltip();
        if (this.editor.emojiPicker) this.editor.emojiPicker.classList.remove('show');

        this.editor.updateToolbarButtonState('codeWorkspace', true);
        this._syncEditorDimensions();
        this._renderAll();
        this.editor.emit('mywysiwyg:workspace-open', { files: this.getFiles(), activeFile: this._activePath });
    }

    /**
     * Closes the split code workspace and returns to the rich-text editor
     */
    close() {
        if (!this._isOpen) return;
        this._isOpen = false;

        this.editor.container.classList.remove('mw-cw-active');
        this.root.classList.add('my-wysiwyg-hidden');
        this.editor.editor.classList.remove('my-wysiwyg-hidden');
        this.editor.statusbar.classList.remove('my-wysiwyg-hidden');

        this.editor.updateToolbarButtonState('codeWorkspace', false);
        this.editor.emit('mywysiwyg:workspace-close', { files: this.getFiles() });
    }

    /**
     * Toggles the split code workspace view
     */
    toggle() {
        if (this._isOpen) {
            this.close();
        } else {
            this.open();
        }
    }

    /**
     * Returns whether the workspace view is currently open
     * @returns {boolean}
     */
    isOpen() {
        return this._isOpen;
    }

    /**
     * Toggles or forces visibility of the left file explorer sidebar
     * @param {boolean|null} [force]
     */
    toggleSidebar(force = null) {
        this._isSidebarOpen = force !== null ? Boolean(force) : !this._isSidebarOpen;
        this.root.classList.toggle('mw-cw-sidebar-collapsed', !this._isSidebarOpen);
    }

    /**
     * Replaces all files in the workspace
     * @param {Array<{path: string, content?: string, status?: string, language?: string}>} files
     * @param {string} [activePath]
     */
    setFiles(files, activePath) {
        this._files.clear();
        this._openTabs = [];
        this._activePath = null;

        if (Array.isArray(files)) {
            files.forEach(item => {
                if (!item || !item.path) return;
                const cleanPath = this._normalizePath(item.path);
                if (!cleanPath) return;
                const record = {
                    path: cleanPath,
                    content: typeof item.content === 'string' ? item.content : '',
                    status: this._normalizeStatus(item.status || 'created'),
                    language: item.language || this._detectLanguage(cleanPath)
                };
                this._files.set(cleanPath, record);
                this._openTabs.push(cleanPath);
            });
        }

        if (activePath && this._files.has(this._normalizePath(activePath))) {
            this._activePath = this._normalizePath(activePath);
        } else if (this._openTabs.length > 0) {
            this._activePath = this._openTabs[0];
        }

        this._renderAll();
    }

    /**
     * Adds a new file or updates an existing file entry
     * @param {string} path
     * @param {string} [content='']
     * @param {string} [status='created']
     * @param {boolean} [activate=true]
     * @returns {object|null}
     */
    addFile(path, content = '', status = 'created', activate = true) {
        const cleanPath = this._normalizePath(path);
        if (!cleanPath) return null;

        const existed = this._files.has(cleanPath);
        const record = {
            path: cleanPath,
            content: typeof content === 'string' ? content : '',
            status: this._normalizeStatus(status || (existed ? 'modified' : 'created')),
            language: this._detectLanguage(cleanPath)
        };

        this._files.set(cleanPath, record);
        if (!this._openTabs.includes(cleanPath)) {
            this._openTabs.push(cleanPath);
        }

        if (activate || !this._activePath) {
            this._activePath = cleanPath;
        }

        this._renderAll();
        this.editor.emit(existed ? 'mywysiwyg:workspace-file-change' : 'mywysiwyg:workspace-file-create', {
            file: this._cloneFile(record)
        });
        return this._cloneFile(record);
    }

    /**
     * Updates the content of an existing file (creates it if absent)
     * @param {string} path
     * @param {string} content
     * @param {string} [status='modified']
     * @returns {object|null}
     */
    updateFile(path, content, status = 'modified') {
        const cleanPath = this._normalizePath(path);
        if (!cleanPath) return null;

        if (!this._files.has(cleanPath)) {
            return this.addFile(cleanPath, content, status || 'created', true);
        }

        const record = this._files.get(cleanPath);
        record.content = typeof content === 'string' ? content : '';
        if (status) {
            record.status = this._normalizeStatus(status);
        }

        if (this._activePath === cleanPath) {
            this._loadActiveFileIntoEditor(true);
        }
        this._renderExplorer();
        this._renderTabs();
        this._renderStatusBar();

        this.editor.emit('mywysiwyg:workspace-file-change', { file: this._cloneFile(record) });
        return this._cloneFile(record);
    }

    /**
     * Appends a text chunk to a file (useful for live generation streaming)
     * @param {string} path
     * @param {string} chunk
     * @param {boolean} [activate=true]
     * @returns {object|null}
     */
    appendToFile(path, chunk, activate = true) {
        const cleanPath = this._normalizePath(path);
        if (!cleanPath || typeof chunk !== 'string') return null;

        if (!this._files.has(cleanPath)) {
            return this.addFile(cleanPath, chunk, 'created', activate);
        }

        const record = this._files.get(cleanPath);
        record.content += chunk;

        if (activate && this._activePath !== cleanPath) {
            this.selectFile(cleanPath);
        } else if (this._activePath === cleanPath) {
            this._loadActiveFileIntoEditor(false);
            // Keep latest streamed lines visible
            this.codeInput.scrollTop = this.codeInput.scrollHeight;
            this._syncScroll();
        }

        this._renderStatusBar();
        this.editor.emit('mywysiwyg:workspace-file-change', { file: this._cloneFile(record) });
        return this._cloneFile(record);
    }

    /**
     * Removes a file from the workspace
     * @param {string} path
     * @returns {boolean}
     */
    removeFile(path) {
        const cleanPath = this._normalizePath(path);
        if (!this._files.has(cleanPath)) return false;

        this._files.delete(cleanPath);
        this._openTabs = this._openTabs.filter(p => p !== cleanPath);

        if (this._activePath === cleanPath) {
            this._activePath = this._openTabs.length > 0
                ? this._openTabs[this._openTabs.length - 1]
                : (this._files.size > 0 ? this._files.keys().next().value : null);
        }

        this._renderAll();
        this.editor.emit('mywysiwyg:workspace-file-delete', { path: cleanPath });
        return true;
    }

    /**
     * Selects a file and opens its tab
     * @param {string} path
     */
    selectFile(path) {
        const cleanPath = this._normalizePath(path);
        if (!this._files.has(cleanPath)) return;

        if (!this._openTabs.includes(cleanPath)) {
            this._openTabs.push(cleanPath);
        }
        this._activePath = cleanPath;
        this._renderAll();
        this.editor.emit('mywysiwyg:workspace-file-select', { file: this.getActiveFile() });
    }

    /**
     * Returns a shallow copy of a file record by path
     * @param {string} path
     * @returns {object|null}
     */
    getFile(path) {
        const record = this._files.get(this._normalizePath(path));
        return record ? this._cloneFile(record) : null;
    }

    /**
     * Returns shallow copies of all workspace files
     * @returns {Array<object>}
     */
    getFiles() {
        return Array.from(this._files.values()).map(f => this._cloneFile(f));
    }

    /**
     * Returns a shallow copy of the currently active file
     * @returns {object|null}
     */
    getActiveFile() {
        if (!this._activePath || !this._files.has(this._activePath)) return null;
        return this._cloneFile(this._files.get(this._activePath));
    }

    /**
     * Copies the active file's code to the clipboard
     * @returns {Promise<boolean>}
     */
    async copyActiveFile() {
        const file = this.getActiveFile();
        if (!file) return false;

        let copied = false;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(file.content);
                copied = true;
            }
        } catch (err) {
            copied = false;
        }

        if (!copied) {
            const temp = document.createElement('textarea');
            temp.value = file.content;
            temp.style.position = 'fixed';
            temp.style.opacity = '0';
            document.body.appendChild(temp);
            temp.select();
            try {
                copied = document.execCommand('copy');
            } catch (e) {
                copied = false;
            }
            document.body.removeChild(temp);
        }

        if (copied && this.copyBtn) {
            this.copyBtn.classList.add('copied');
            this.copyBtn.setAttribute('title', this._t('copied', 'Copied!'));
            const labelEl = this.copyBtn.querySelector('.mw-cw-copy-label');
            if (labelEl) labelEl.textContent = this._t('copied', 'Copied!');

            if (this._copyTimer) clearTimeout(this._copyTimer);
            this._copyTimer = setTimeout(() => {
                this.copyBtn.classList.remove('copied');
                this.copyBtn.setAttribute('title', this._t('copyCode', 'Copy'));
                if (labelEl) labelEl.textContent = this._t('copyCode', 'Copy');
                this._copyTimer = null;
            }, 1600);
        }

        this.editor.emit('mywysiwyg:workspace-copy', { path: file.path, content: file.content, success: copied });
        return copied;
    }

    /* --- DOM CONSTRUCTION --- */

    _buildDOM() {
        this.root = document.createElement('div');
        this.root.className = 'mw-cw-root my-wysiwyg-hidden';
        this.root.style.setProperty('--mw-cw-sidebar-width', `${this.options.sidebarWidth}px`);
        this.root.style.setProperty('--mw-cw-tab-size', String(this.options.tabSize));

        const body = document.createElement('div');
        body.className = 'mw-cw-body';

        // Left Sidebar (Explorer)
        this.sidebar = document.createElement('aside');
        this.sidebar.className = 'mw-cw-sidebar';
        this.sidebar.setAttribute('aria-label', this._t('explorer', 'Explorer'));

        const sidebarHeader = document.createElement('div');
        sidebarHeader.className = 'mw-cw-sidebar-header';

        const sidebarTitle = document.createElement('span');
        sidebarTitle.className = 'mw-cw-sidebar-title';
        sidebarTitle.textContent = this._t('explorer', 'Explorer');
        sidebarHeader.appendChild(sidebarTitle);

        const sidebarActions = document.createElement('div');
        sidebarActions.className = 'mw-cw-sidebar-actions';

        if (this.options.allowCreateFile) {
            const newFileBtn = document.createElement('button');
            newFileBtn.type = 'button';
            newFileBtn.className = 'mw-cw-icon-btn mw-cw-new-file-btn';
            newFileBtn.title = this._t('newFile', 'New File');
            newFileBtn.setAttribute('aria-label', newFileBtn.title);
            newFileBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="12" x2="12" y2="18"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>';
            newFileBtn.addEventListener('click', () => this._openNewFileForm());
            sidebarActions.appendChild(newFileBtn);
            this._newFileBtn = newFileBtn;
        }

        sidebarHeader.appendChild(sidebarActions);
        this.sidebar.appendChild(sidebarHeader);

        // Inline New File Form
        this.newFileForm = document.createElement('form');
        this.newFileForm.className = 'mw-cw-new-file-form my-wysiwyg-hidden';
        this.newFileInput = document.createElement('input');
        this.newFileInput.type = 'text';
        this.newFileInput.className = 'mw-cw-new-file-input';
        this.newFileInput.placeholder = this._t('fileNamePlaceholder', 'path/to/file.js');
        this.newFileInput.spellcheck = false;
        this.newFileForm.appendChild(this.newFileInput);

        this.newFileForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const val = this.newFileInput.value.trim();
            if (val && !this._isReadOnly) {
                this.addFile(val, '', 'created', true);
                this._closeNewFileForm();
                this.codeInput.focus();
            }
        });
        this.newFileInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                this._closeNewFileForm();
            }
        });
        this.newFileInput.addEventListener('blur', () => {
            if (!this.newFileInput.value.trim()) {
                this._closeNewFileForm();
            }
        });
        this.sidebar.appendChild(this.newFileForm);

        this.treeEl = document.createElement('div');
        this.treeEl.className = 'mw-cw-tree';
        this.treeEl.setAttribute('role', 'tree');
        this.sidebar.appendChild(this.treeEl);

        // Draggable Splitter
        this.splitter = document.createElement('div');
        this.splitter.className = 'mw-cw-splitter';
        this.splitter.setAttribute('role', 'separator');
        this.splitter.setAttribute('aria-orientation', 'vertical');
        this.splitter.addEventListener('mousedown', (e) => this._onResizeStart(e));

        // Main Editor Pane
        const mainPane = document.createElement('div');
        mainPane.className = 'mw-cw-main';

        // Tabs Bar
        this.tabsBar = document.createElement('div');
        this.tabsBar.className = 'mw-cw-tabs-bar';

        this.tabsList = document.createElement('div');
        this.tabsList.className = 'mw-cw-tabs-list';
        this.tabsList.setAttribute('role', 'tablist');
        this.tabsBar.appendChild(this.tabsList);

        const tabActions = document.createElement('div');
        tabActions.className = 'mw-cw-tab-actions';

        this.copyBtn = document.createElement('button');
        this.copyBtn.type = 'button';
        this.copyBtn.className = 'mw-cw-action-btn';
        this.copyBtn.title = this._t('copyCode', 'Copy');
        this.copyBtn.innerHTML = `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg><span class="mw-cw-copy-label">${this._escapeHtml(this._t('copyCode', 'Copy'))}</span>`;
        this.copyBtn.addEventListener('click', () => this.copyActiveFile());
        tabActions.appendChild(this.copyBtn);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'mw-cw-icon-btn';
        closeBtn.title = this._t('closeWorkspace', 'Back to Editor');
        closeBtn.setAttribute('aria-label', closeBtn.title);
        closeBtn.innerHTML = '<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
        closeBtn.addEventListener('click', () => this.close());
        tabActions.appendChild(closeBtn);

        this.tabsBar.appendChild(tabActions);
        mainPane.appendChild(this.tabsBar);

        // Breadcrumb Bar
        this.breadcrumbEl = document.createElement('div');
        this.breadcrumbEl.className = 'mw-cw-breadcrumb';
        mainPane.appendChild(this.breadcrumbEl);

        // Code Surface (Gutter + Highlight Overlay + Editable Textarea)
        this.surface = document.createElement('div');
        this.surface.className = 'mw-cw-surface';

        this.gutterEl = document.createElement('div');
        this.gutterEl.className = 'mw-cw-gutter';
        this.gutterEl.setAttribute('aria-hidden', 'true');

        this.editorWrap = document.createElement('div');
        this.editorWrap.className = 'mw-cw-code-wrap';

        this.activeLineHighlight = document.createElement('div');
        this.activeLineHighlight.className = 'mw-cw-active-line';
        this.activeLineHighlight.setAttribute('aria-hidden', 'true');

        this.highlightPre = document.createElement('pre');
        this.highlightPre.className = 'mw-cw-highlight';
        this.highlightPre.setAttribute('aria-hidden', 'true');
        this.highlightCode = document.createElement('code');
        this.highlightPre.appendChild(this.highlightCode);

        this.codeInput = document.createElement('textarea');
        this.codeInput.className = 'mw-cw-input';
        this.codeInput.spellcheck = false;
        this.codeInput.setAttribute('autocomplete', 'off');
        this.codeInput.setAttribute('autocorrect', 'off');
        this.codeInput.setAttribute('autocapitalize', 'off');
        this.codeInput.setAttribute('wrap', 'off');
        this.codeInput.setAttribute('aria-label', 'Code editor');

        this.codeInput.addEventListener('input', () => this._handleCodeInput());
        this.codeInput.addEventListener('scroll', () => this._syncScroll());
        this.codeInput.addEventListener('keydown', (e) => this._handleCodeKeydown(e));
        this.codeInput.addEventListener('click', () => this._updateCursorState());
        this.codeInput.addEventListener('keyup', () => this._updateCursorState());
        this.codeInput.addEventListener('select', () => this._updateCursorState());

        this.editorWrap.appendChild(this.activeLineHighlight);
        this.editorWrap.appendChild(this.highlightPre);
        this.editorWrap.appendChild(this.codeInput);

        this.surface.appendChild(this.gutterEl);
        this.surface.appendChild(this.editorWrap);
        mainPane.appendChild(this.surface);

        // Empty State Overlay
        this.emptyState = document.createElement('div');
        this.emptyState.className = 'mw-cw-empty my-wysiwyg-hidden';
        this.emptyState.textContent = this._t('noFiles', 'No files yet');
        mainPane.appendChild(this.emptyState);

        body.appendChild(this.sidebar);
        body.appendChild(this.splitter);
        body.appendChild(mainPane);

        // Workspace Status Bar
        this.statusBar = document.createElement('div');
        this.statusBar.className = 'mw-cw-statusbar';

        this.statusLeft = document.createElement('div');
        this.statusLeft.className = 'mw-cw-status-left';

        const sidebarToggleBtn = document.createElement('button');
        sidebarToggleBtn.type = 'button';
        sidebarToggleBtn.className = 'mw-cw-status-btn';
        sidebarToggleBtn.title = this._t('explorer', 'Explorer');
        sidebarToggleBtn.innerHTML = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="9" y1="3" x2="9" y2="21"></line></svg>';
        sidebarToggleBtn.addEventListener('click', () => this.toggleSidebar());

        this.statusMeta = document.createElement('span');
        this.statusMeta.className = 'mw-cw-status-meta';

        this.statusLeft.appendChild(sidebarToggleBtn);
        this.statusLeft.appendChild(this.statusMeta);

        this.statusRight = document.createElement('div');
        this.statusRight.className = 'mw-cw-status-right';

        this.statusBar.appendChild(this.statusLeft);
        this.statusBar.appendChild(this.statusRight);

        this.root.appendChild(body);
        this.root.appendChild(this.statusBar);
    }

    _syncEditorDimensions() {
        const minH = parseInt(this.editor.options.minHeight, 10) || 150;
        const maxH = parseInt(this.editor.options.maxHeight, 10) || 400;
        const targetMin = Math.max(minH, 280);
        const targetMax = Math.max(maxH, 420);
        this.root.style.setProperty('--mw-cw-min-height', `${targetMin}px`);
        this.root.style.setProperty('--mw-cw-max-height', `${targetMax}px`);
    }

    _applyReadOnlyState() {
        if (this.codeInput) {
            this.codeInput.readOnly = this._isReadOnly;
        }
        if (this._newFileBtn) {
            this._newFileBtn.disabled = this._isReadOnly;
        }
        if (this.root) {
            this.root.classList.toggle('mw-cw-readonly', this._isReadOnly);
        }
        this._renderExplorer();
    }

    _openNewFileForm() {
        if (this._isReadOnly || !this.options.allowCreateFile) return;
        this.toggleSidebar(true);
        this.newFileForm.classList.remove('my-wysiwyg-hidden');
        this.newFileInput.value = '';
        this.newFileInput.focus();
    }

    _closeNewFileForm() {
        this.newFileForm.classList.add('my-wysiwyg-hidden');
        this.newFileInput.value = '';
    }

    /* --- SIDEBAR RESIZING --- */

    _onResizeStart(e) {
        if (!this._isSidebarOpen) return;
        e.preventDefault();
        this._isResizing = true;
        this.root.classList.add('mw-cw-resizing');
        document.addEventListener('mousemove', this._boundResizeMove);
        document.addEventListener('mouseup', this._boundResizeEnd);
    }

    _onResizeMove(e) {
        if (!this._isResizing) return;
        const rect = this.root.getBoundingClientRect();
        const rawWidth = e.clientX - rect.left;
        const clamped = Math.max(this.options.minSidebarWidth, Math.min(this.options.maxSidebarWidth, rawWidth));
        this.options.sidebarWidth = clamped;
        this.root.style.setProperty('--mw-cw-sidebar-width', `${clamped}px`);
    }

    _onResizeEnd() {
        if (!this._isResizing) return;
        this._isResizing = false;
        this.root.classList.remove('mw-cw-resizing');
        document.removeEventListener('mousemove', this._boundResizeMove);
        document.removeEventListener('mouseup', this._boundResizeEnd);
    }

    /* --- RENDERING --- */

    _renderAll() {
        this._renderExplorer();
        this._renderTabs();
        this._renderBreadcrumb();
        this._loadActiveFileIntoEditor(true);
        this._renderStatusBar();
    }

    _buildFileTreeStructure() {
        const root = { name: '', path: '', dirs: new Map(), files: [] };

        for (const file of this._files.values()) {
            const parts = file.path.split('/').filter(Boolean);
            const fileName = parts.pop();
            let current = root;
            let currentPath = '';

            for (const dirName of parts) {
                currentPath = currentPath ? `${currentPath}/${dirName}` : dirName;
                if (!current.dirs.has(dirName)) {
                    current.dirs.set(dirName, { name: dirName, path: currentPath, dirs: new Map(), files: [] });
                }
                current = current.dirs.get(dirName);
            }

            current.files.push({ name: fileName, file });
        }

        return root;
    }

    _renderExplorer() {
        if (!this.treeEl) return;
        this.treeEl.innerHTML = '';

        if (this._files.size === 0) {
            const empty = document.createElement('div');
            empty.className = 'mw-cw-tree-empty';
            empty.textContent = this._t('noFiles', 'No files yet');
            this.treeEl.appendChild(empty);
            return;
        }

        const tree = this._buildFileTreeStructure();
        const fragment = document.createDocumentFragment();
        this._renderTreeNode(tree, 0, fragment);
        this.treeEl.appendChild(fragment);
    }

    _renderTreeNode(node, depth, container) {
        const sortedDirs = Array.from(node.dirs.values()).sort((a, b) => a.name.localeCompare(b.name));
        const sortedFiles = node.files.slice().sort((a, b) => a.name.localeCompare(b.name));

        sortedDirs.forEach(dir => {
            const isCollapsed = this._collapsedDirs.has(dir.path);
            const row = document.createElement('div');
            row.className = 'mw-cw-tree-item mw-cw-tree-dir';
            row.setAttribute('role', 'treeitem');
            row.setAttribute('aria-expanded', String(!isCollapsed));
            row.style.paddingLeft = `${8 + depth * 14}px`;

            const chevron = document.createElement('span');
            chevron.className = `mw-cw-chevron${isCollapsed ? ' collapsed' : ''}`;
            chevron.innerHTML = '<svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg>';

            const folderIcon = document.createElement('span');
            folderIcon.className = 'mw-cw-file-icon mw-cw-folder-icon';
            folderIcon.innerHTML = isCollapsed
                ? '<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>'
                : '<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v1H6a2 2 0 0 0-2 2v8"></path></svg>';

            const label = document.createElement('span');
            label.className = 'mw-cw-tree-label';
            label.textContent = dir.name;

            row.appendChild(chevron);
            row.appendChild(folderIcon);
            row.appendChild(label);
            row.addEventListener('click', () => {
                if (this._collapsedDirs.has(dir.path)) {
                    this._collapsedDirs.delete(dir.path);
                } else {
                    this._collapsedDirs.add(dir.path);
                }
                this._renderExplorer();
            });

            container.appendChild(row);
            if (!isCollapsed) {
                this._renderTreeNode(dir, depth + 1, container);
            }
        });

        sortedFiles.forEach(({ name, file }) => {
            const isActive = file.path === this._activePath;
            const row = document.createElement('div');
            row.className = `mw-cw-tree-item mw-cw-tree-file${isActive ? ' active' : ''}`;
            row.setAttribute('role', 'treeitem');
            row.setAttribute('aria-selected', String(isActive));
            row.title = file.path;
            row.style.paddingLeft = `${22 + depth * 14}px`;

            const iconInfo = this._getFileIcon(name);
            const icon = document.createElement('span');
            icon.className = 'mw-cw-file-icon';
            icon.style.color = iconInfo.color;
            icon.innerHTML = iconInfo.svg;

            const label = document.createElement('span');
            label.className = `mw-cw-tree-label${file.status === 'created' ? ' is-created' : (file.status === 'modified' ? ' is-modified' : '')}`;
            label.textContent = name;

            row.appendChild(icon);
            row.appendChild(label);

            if (file.status === 'created' || file.status === 'modified') {
                const badge = document.createElement('span');
                const isCreated = file.status === 'created';
                badge.className = `mw-cw-status-badge ${isCreated ? 'created' : 'modified'}`;
                badge.textContent = isCreated ? 'A' : 'M';
                badge.title = isCreated
                    ? this._t('statusCreated', 'Created')
                    : this._t('statusModified', 'Modified');
                row.appendChild(badge);
            }

            if (this.options.allowDeleteFile && !this._isReadOnly) {
                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'mw-cw-tree-delete';
                delBtn.title = this._t('deleteFile', 'Delete File');
                delBtn.setAttribute('aria-label', delBtn.title);
                delBtn.innerHTML = '<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
                delBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.removeFile(file.path);
                });
                row.appendChild(delBtn);
            }

            row.addEventListener('click', () => this.selectFile(file.path));
            container.appendChild(row);
        });
    }

    _renderTabs() {
        if (!this.tabsList) return;
        this.tabsList.innerHTML = '';

        const fragment = document.createDocumentFragment();
        this._openTabs.forEach(path => {
            const file = this._files.get(path);
            if (!file) return;

            const fileName = path.split('/').pop();
            const isActive = path === this._activePath;
            const iconInfo = this._getFileIcon(fileName);

            const tab = document.createElement('div');
            tab.className = `mw-cw-tab${isActive ? ' active' : ''}`;
            tab.setAttribute('role', 'tab');
            tab.setAttribute('aria-selected', String(isActive));
            tab.title = path;

            const icon = document.createElement('span');
            icon.className = 'mw-cw-file-icon';
            icon.style.color = iconInfo.color;
            icon.innerHTML = iconInfo.svg;

            const label = document.createElement('span');
            label.className = 'mw-cw-tab-label';
            label.textContent = fileName;

            tab.appendChild(icon);
            tab.appendChild(label);

            if (file.status === 'created' || file.status === 'modified') {
                const dot = document.createElement('span');
                dot.className = `mw-cw-tab-dot ${file.status}`;
                dot.title = file.status === 'created'
                    ? this._t('statusCreated', 'Created')
                    : this._t('statusModified', 'Modified');
                tab.appendChild(dot);
            }

            const closeTab = document.createElement('button');
            closeTab.type = 'button';
            closeTab.className = 'mw-cw-tab-close';
            closeTab.setAttribute('aria-label', `Close ${fileName}`);
            closeTab.innerHTML = '<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
            closeTab.addEventListener('click', (e) => {
                e.stopPropagation();
                this._closeTab(path);
            });
            tab.appendChild(closeTab);

            tab.addEventListener('click', () => this.selectFile(path));
            fragment.appendChild(tab);
        });

        this.tabsList.appendChild(fragment);
    }

    _closeTab(path) {
        this._openTabs = this._openTabs.filter(p => p !== path);
        if (this._activePath === path) {
            this._activePath = this._openTabs.length > 0 ? this._openTabs[this._openTabs.length - 1] : null;
        }
        this._renderAll();
    }

    _renderBreadcrumb() {
        if (!this.breadcrumbEl) return;
        this.breadcrumbEl.innerHTML = '';

        if (!this._activePath) {
            this.breadcrumbEl.classList.add('my-wysiwyg-hidden');
            return;
        }
        this.breadcrumbEl.classList.remove('my-wysiwyg-hidden');

        const parts = this._activePath.split('/').filter(Boolean);
        parts.forEach((part, idx) => {
            if (idx > 0) {
                const sep = document.createElement('span');
                sep.className = 'mw-cw-crumb-sep';
                sep.textContent = '›';
                this.breadcrumbEl.appendChild(sep);
            }
            const item = document.createElement('span');
            item.className = `mw-cw-crumb${idx === parts.length - 1 ? ' current' : ''}`;
            item.textContent = part;
            this.breadcrumbEl.appendChild(item);
        });
    }

    _loadActiveFileIntoEditor(resetScroll = false) {
        const file = this._activePath ? this._files.get(this._activePath) : null;
        const hasFile = Boolean(file);

        this.surface.classList.toggle('my-wysiwyg-hidden', !hasFile);
        this.emptyState.classList.toggle('my-wysiwyg-hidden', hasFile);
        if (this.copyBtn) this.copyBtn.disabled = !hasFile;

        if (!hasFile) {
            this.codeInput.value = '';
            this.highlightCode.innerHTML = '';
            this.gutterEl.innerHTML = '';
            this._lastLineCount = 0;
            return;
        }

        const prevStart = this.codeInput.selectionStart;
        const prevEnd = this.codeInput.selectionEnd;

        if (this.codeInput.value !== file.content) {
            this.codeInput.value = file.content;
            if (!resetScroll) {
                try {
                    this.codeInput.setSelectionRange(
                        Math.min(prevStart, file.content.length),
                        Math.min(prevEnd, file.content.length)
                    );
                } catch (e) { }
            }
        }

        this.root.classList.toggle('mw-cw-no-highlight', !this.options.syntaxHighlight);
        this._updateLineNumbersAndHighlight();

        if (resetScroll) {
            this.codeInput.scrollTop = 0;
            this.codeInput.scrollLeft = 0;
        }
        this._syncScroll();
        this._updateCursorState();
    }

    _renderStatusBar() {
        if (!this.statusMeta || !this.statusRight) return;
        const file = this._activePath ? this._files.get(this._activePath) : null;
        const count = this._files.size;
        const filesLabel = `${count} ${this._t('files', 'Files')}`;

        if (file) {
            const statusLabel = file.status === 'created'
                ? this._t('statusCreated', 'Created')
                : (file.status === 'modified' ? this._t('statusModified', 'Modified') : '');
            this.statusMeta.textContent = statusLabel ? `${filesLabel} · ${statusLabel}` : filesLabel;
        } else {
            this.statusMeta.textContent = filesLabel;
        }

        const { line, col } = this._getCursorPosition();
        const lang = file ? file.language : 'Plain Text';
        const lnLabel = this._t('line', 'Ln');
        const colLabel = this._t('col', 'Col');

        this.statusRight.innerHTML = '';
        const items = [
            `${lnLabel} ${line}, ${colLabel} ${col}`,
            `Spaces: ${this.options.tabSize}`,
            'UTF-8',
            lang
        ];
        items.forEach(txt => {
            const span = document.createElement('span');
            span.className = 'mw-cw-status-item';
            span.textContent = txt;
            this.statusRight.appendChild(span);
        });
    }

    /* --- CODE EDITING, LINE NUMBERS & SCROLL SYNC --- */

    _handleCodeInput() {
        if (!this._activePath || !this._files.has(this._activePath)) return;
        const record = this._files.get(this._activePath);
        record.content = this.codeInput.value;

        if (record.status === 'unchanged') {
            record.status = 'modified';
            this._renderExplorer();
            this._renderTabs();
        }

        this._scheduleHighlight();
        this._updateCursorState();

        if (this.options.syncToTextarea) {
            this.editor._syncTextarea();
        }
        this.editor.emit('mywysiwyg:workspace-file-change', { file: this._cloneFile(record) });
    }

    _handleCodeKeydown(e) {
        // Save shortcut
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            const active = this.getActiveFile();
            if (active) {
                this.editor.emit('mywysiwyg:workspace-file-save', { file: active });
            }
            return;
        }

        if (this._isReadOnly) return;

        // Tab / Shift+Tab indentation
        if (e.key === 'Tab') {
            e.preventDefault();
            const indent = ' '.repeat(this.options.tabSize);
            const start = this.codeInput.selectionStart;
            const end = this.codeInput.selectionEnd;
            const value = this.codeInput.value;

            if (start === end && !e.shiftKey) {
                this._replaceSelection(start, end, indent, start + indent.length, start + indent.length);
            } else {
                const lineStart = value.lastIndexOf('\n', start - 1) + 1;
                const lineEndIdx = value.indexOf('\n', end);
                const blockEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
                const block = value.slice(lineStart, blockEnd);
                const lines = block.split('\n');
                let deltaFirst = 0;
                let deltaTotal = 0;

                const updatedLines = lines.map((ln, idx) => {
                    if (e.shiftKey) {
                        const match = ln.match(new RegExp(`^ {1,${this.options.tabSize}}|^\\t`));
                        const removeLen = match ? match[0].length : 0;
                        if (idx === 0) deltaFirst = -removeLen;
                        deltaTotal -= removeLen;
                        return ln.slice(removeLen);
                    }
                    if (idx === 0) deltaFirst = indent.length;
                    deltaTotal += indent.length;
                    return indent + ln;
                });

                const nextStart = Math.max(lineStart, start + deltaFirst);
                const nextEnd = Math.max(nextStart, end + deltaTotal);
                this._replaceSelection(lineStart, blockEnd, updatedLines.join('\n'), nextStart, nextEnd);
            }
            this._handleCodeInput();
            return;
        }

        // Auto-indent on Enter
        if (e.key === 'Enter') {
            const start = this.codeInput.selectionStart;
            const end = this.codeInput.selectionEnd;
            const value = this.codeInput.value;
            const lineStart = value.lastIndexOf('\n', start - 1) + 1;
            const currentLine = value.slice(lineStart, start);
            const indentMatch = currentLine.match(/^[\t ]*/);
            let nextIndent = indentMatch ? indentMatch[0] : '';

            if (/[\{\[\(]\s*$/.test(currentLine)) {
                nextIndent += ' '.repeat(this.options.tabSize);
            }

            if (nextIndent) {
                e.preventDefault();
                const insert = `\n${nextIndent}`;
                this._replaceSelection(start, end, insert, start + insert.length, start + insert.length);
                this._handleCodeInput();
            }
        }
    }

    _replaceSelection(start, end, replacement, selStart, selEnd) {
        const value = this.codeInput.value;
        this.codeInput.value = value.slice(0, start) + replacement + value.slice(end);
        this.codeInput.setSelectionRange(selStart, selEnd);
    }

    _scheduleHighlight() {
        if (this._highlightRaf !== null) return;
        this._highlightRaf = requestAnimationFrame(() => {
            this._highlightRaf = null;
            this._updateLineNumbersAndHighlight();
        });
    }

    _updateLineNumbersAndHighlight() {
        const content = this.codeInput.value;
        const lineCount = Math.max(1, content.split('\n').length);

        if (lineCount !== this._lastLineCount) {
            this._lastLineCount = lineCount;
            const linesHtml = [];
            for (let i = 1; i <= lineCount; i++) {
                linesHtml.push(`<div class="mw-cw-line-num">${i}</div>`);
            }
            this.gutterEl.innerHTML = linesHtml.join('');
        }

        if (this.options.syntaxHighlight) {
            const file = this._activePath ? this._files.get(this._activePath) : null;
            const lang = file ? file.language : 'Plain Text';
            // Trailing newline ensures overlay height matches textarea scrollHeight
            this.highlightCode.innerHTML = this._highlightCode(content, lang) + '\n';
        } else {
            this.highlightCode.textContent = content + '\n';
        }

        this._highlightActiveLine();
    }

    _syncScroll() {
        const top = this.codeInput.scrollTop;
        const left = this.codeInput.scrollLeft;
        this.gutterEl.scrollTop = top;
        this.highlightPre.scrollTop = top;
        this.highlightPre.scrollLeft = left;
        this._positionActiveLineHighlight();
    }

    _getCursorPosition() {
        if (!this.codeInput) return { line: 1, col: 1 };
        const pos = this.codeInput.selectionStart || 0;
        const before = this.codeInput.value.slice(0, pos);
        const lines = before.split('\n');
        return {
            line: lines.length,
            col: lines[lines.length - 1].length + 1
        };
    }

    _updateCursorState() {
        this._highlightActiveLine();
        this._renderStatusBar();
    }

    _highlightActiveLine() {
        const { line } = this._getCursorPosition();
        const prev = this.gutterEl.querySelector('.mw-cw-line-num.active');
        if (prev) prev.classList.remove('active');
        const next = this.gutterEl.children[line - 1];
        if (next) next.classList.add('active');
        this._positionActiveLineHighlight(line);
    }

    _positionActiveLineHighlight(lineOverride) {
        if (!this.activeLineHighlight || !this.codeInput) return;
        const line = lineOverride || this._getCursorPosition().line;
        const lineHeight = parseFloat(getComputedStyle(this.codeInput).lineHeight) || 21;
        const padTop = parseFloat(getComputedStyle(this.codeInput).paddingTop) || 12;
        const top = padTop + (line - 1) * lineHeight - this.codeInput.scrollTop;
        this.activeLineHighlight.style.top = `${top}px`;
        this.activeLineHighlight.style.height = `${lineHeight}px`;
    }

    /* --- LIGHTWEIGHT SINGLE-PASS SYNTAX HIGHLIGHTER --- */

    _highlightCode(code, language) {
        if (!code) return '';

        const lang = (language || '').toLowerCase();
        if (lang === 'plain text') {
            return this._escapeHtml(code);
        }

        if (lang === 'html' || lang === 'xml') {
            return this._highlightMarkup(code);
        }

        let pattern;
        if (lang === 'json') {
            pattern = /("(?:\\.|[^"\\])*"(?=\s*:))|("(?:\\.|[^"\\])*")|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
            return this._applySinglePass(code, pattern, (m) => {
                if (m[1]) return this._wrapToken('prop', m[1]);
                if (m[2]) return this._wrapToken('str', m[2]);
                if (m[3]) return this._wrapToken('kw', m[3]);
                if (m[4]) return this._wrapToken('num', m[4]);
                return this._escapeHtml(m[0]);
            });
        }

        if (lang === 'css' || lang === 'scss') {
            pattern = /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(--[a-zA-Z0-9_-]+)|([a-zA-Z-]+(?=\s*:))|(#[0-9a-fA-F]{3,8}\b)|(\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg)?\b)|(@[a-zA-Z-]+)/g;
            return this._applySinglePass(code, pattern, (m) => {
                if (m[1]) return this._wrapToken('cmt', m[1]);
                if (m[2]) return this._wrapToken('str', m[2]);
                if (m[3]) return this._wrapToken('var', m[3]);
                if (m[4]) return this._wrapToken('prop', m[4]);
                if (m[5]) return this._wrapToken('num', m[5]);
                if (m[6]) return this._wrapToken('num', m[6]);
                if (m[7]) return this._wrapToken('kw', m[7]);
                return this._escapeHtml(m[0]);
            });
        }

        // Script / backend languages (JS, TS, PHP, Python, SQL, PowerShell, Shell)
        const keywords = this._getKeywordsForLanguage(lang);
        pattern = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|<!--[\s\S]*?-->|#[^\n]*)|(`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\$[a-zA-Z_][a-zA-Z0-9_]*)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b/g;

        return this._applySinglePass(code, pattern, (m) => {
            if (m[1]) {
                // Keep # directives non-comment in JS/TS/PHP when not a shell/python/ps1 comment
                if (m[1].startsWith('#') && !['python', 'shell', 'powershell', 'yaml'].includes(lang)) {
                    return this._escapeHtml(m[1]);
                }
                return this._wrapToken('cmt', m[1]);
            }
            if (m[2]) return this._wrapToken('str', m[2]);
            if (m[3]) return this._wrapToken('var', m[3]);
            if (m[4]) return this._wrapToken('num', m[4]);
            if (m[5]) {
                const word = m[5];
                if (keywords.has(word) || (lang === 'sql' && keywords.has(word.toUpperCase()))) {
                    return this._wrapToken('kw', word);
                }
                if (/^[A-Z][A-Za-z0-9_]*$/.test(word)) {
                    return this._wrapToken('type', word);
                }
                return this._escapeHtml(word);
            }
            return this._escapeHtml(m[0]);
        });
    }

    _highlightMarkup(code) {
        const pattern = /(<!--[\s\S]*?-->)|(<\/?)([a-zA-Z0-9:-]+)|(\s[a-zA-Z0-9:-]+)(?==)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
        return this._applySinglePass(code, pattern, (m) => {
            if (m[1]) return this._wrapToken('cmt', m[1]);
            if (m[2] && m[3]) return `${this._escapeHtml(m[2])}${this._wrapToken('tag', m[3])}`;
            if (m[4]) return this._wrapToken('prop', m[4]);
            if (m[5]) return this._wrapToken('str', m[5]);
            return this._escapeHtml(m[0]);
        });
    }

    _applySinglePass(code, regex, replacer) {
        let result = '';
        let lastIndex = 0;
        let match;
        while ((match = regex.exec(code)) !== null) {
            if (match.index > lastIndex) {
                result += this._escapeHtml(code.slice(lastIndex, match.index));
            }
            result += replacer(match);
            lastIndex = regex.lastIndex;
            if (match[0].length === 0) regex.lastIndex++;
        }
        if (lastIndex < code.length) {
            result += this._escapeHtml(code.slice(lastIndex));
        }
        return result;
    }

    _wrapToken(cls, text) {
        return `<span class="mw-cw-tok-${cls}">${this._escapeHtml(text)}</span>`;
    }

    _getKeywordsForLanguage(lang) {
        if (lang === 'sql') {
            return new Set([
                'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET',
                'DELETE', 'CREATE', 'TABLE', 'ALTER', 'DROP', 'INDEX', 'JOIN', 'LEFT',
                'RIGHT', 'INNER', 'ON', 'AS', 'AND', 'OR', 'NOT', 'NULL', 'PRIMARY',
                'KEY', 'ORDER', 'BY', 'GROUP', 'LIMIT', 'DESC', 'ASC', 'DISTINCT'
            ]);
        }
        if (lang === 'python') {
            return new Set([
                'def', 'class', 'return', 'import', 'from', 'as', 'if', 'elif', 'else',
                'for', 'while', 'break', 'continue', 'try', 'except', 'finally', 'with',
                'pass', 'lambda', 'True', 'False', 'None', 'and', 'or', 'not', 'in', 'is', 'async', 'await'
            ]);
        }
        if (lang === 'powershell') {
            return new Set([
                'function', 'param', 'if', 'elseif', 'else', 'foreach', 'for', 'while',
                'return', 'try', 'catch', 'finally', 'switch', 'true', 'false', 'null'
            ]);
        }
        return new Set([
            'const', 'let', 'var', 'function', 'class', 'extends', 'new', 'return',
            'if', 'else', 'switch', 'case', 'default', 'break', 'continue', 'for',
            'while', 'do', 'try', 'catch', 'finally', 'throw', 'import', 'export',
            'from', 'async', 'await', 'true', 'false', 'null', 'undefined', 'this',
            'super', 'static', 'public', 'private', 'protected', 'namespace', 'use',
            'echo', 'array', 'foreach', 'as', 'typeof', 'instanceof', 'interface', 'type'
        ]);
    }

    /* --- FILE ICONS & LANGUAGE DETECTION --- */

    _detectLanguage(path) {
        const ext = (path.split('.').pop() || '').toLowerCase();
        const map = {
            js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JavaScript',
            ts: 'TypeScript', tsx: 'TypeScript',
            php: 'PHP', phtml: 'PHP',
            html: 'HTML', htm: 'HTML',
            xml: 'XML', svg: 'XML',
            css: 'CSS', scss: 'SCSS', sass: 'SCSS',
            json: 'JSON',
            md: 'Markdown', markdown: 'Markdown',
            py: 'Python',
            sql: 'SQL',
            ps1: 'PowerShell', psm1: 'PowerShell',
            sh: 'Shell', bash: 'Shell', zsh: 'Shell',
            yml: 'YAML', yaml: 'YAML',
            txt: 'Plain Text', log: 'Plain Text'
        };
        return map[ext] || 'Plain Text';
    }

    _getFileIcon(fileName) {
        const lower = fileName.toLowerCase();
        const ext = lower.includes('.') ? lower.split('.').pop() : '';

        const palette = {
            js: { color: '#eab308', glyph: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><path d="M10 13v3a1 1 0 0 1-1 1"></path><path d="M15 13c-.8 0-1.5.4-1.5 1s.7 1 1.5 1 1.5.4 1.5 1-.7 1-1.5 1"></path></svg>' },
            ts: { color: '#3b82f6', glyph: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="9" y1="13" x2="15" y2="13"></line><line x1="12" y1="13" x2="12" y2="18"></line></svg>' },
            php: { color: '#8b5cf6', glyph: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><polyline points="10 13 8 15 10 17"></polyline><polyline points="14 13 16 15 14 17"></polyline></svg>' },
            html: { color: '#f97316', glyph: '<svg viewBox="0 0 24 24"><polyline points="8 7 3 12 8 17"></polyline><polyline points="16 7 21 12 16 17"></polyline><line x1="13" y1="5" x2="11" y2="19"></line></svg>' },
            css: { color: '#06b6d4', glyph: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><circle cx="12" cy="15" r="2.5"></circle></svg>' },
            json: { color: '#f59e0b', glyph: '<svg viewBox="0 0 24 24"><path d="M8 4c-2 0-2 2-2 4v2c0 1-1 2-2 2 1 0 2 1 2 2v2c0 2 0 4 2 4"></path><path d="M16 4c2 0 2 2 2 4v2c0 1 1 2 2 2-1 0-2 1-2 2v2c0 2 0 4-2 4"></path></svg>' },
            md: { color: '#64748b', glyph: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"></rect><path d="M7 15V9l3 3 3-3v6"></path><path d="M17 9v6m-2-2 2 2 2-2"></path></svg>' },
            sql: { color: '#10b981', glyph: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="8" ry="3"></ellipse><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"></path><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"></path></svg>' },
            py: { color: '#22c55e', glyph: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="9" y1="15" x2="15" y2="15"></line></svg>' },
            ps1: { color: '#0ea5e9', glyph: '<svg viewBox="0 0 24 24"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>' }
        };

        const alias = {
            mjs: 'js', cjs: 'js', jsx: 'js',
            tsx: 'ts',
            phtml: 'php',
            htm: 'html', xml: 'html', svg: 'html',
            scss: 'css', sass: 'css',
            markdown: 'md',
            psm1: 'ps1', sh: 'ps1', bash: 'ps1', zsh: 'ps1',
            yml: 'json', yaml: 'json'
        };

        const key = alias[ext] || ext;
        if (palette[key]) {
            return { color: palette[key].color, svg: palette[key].glyph };
        }

        return {
            color: 'currentColor',
            svg: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>'
        };
    }

    /* --- HELPERS --- */

    _normalizePath(path) {
        if (!path || typeof path !== 'string') return '';
        return path.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
    }

    _normalizeStatus(status) {
        const s = String(status || '').toLowerCase();
        if (s === 'created' || s === 'new' || s === 'added') return 'created';
        if (s === 'modified' || s === 'updated' || s === 'edited') return 'modified';
        return 'unchanged';
    }

    _cloneFile(record) {
        return {
            path: record.path,
            content: record.content,
            status: record.status,
            language: record.language
        };
    }

    _t(key, fallback) {
        return (this.editor && this.editor.i18n && this.editor.i18n[key]) || fallback;
    }

    _escapeHtml(str) {
        return String(str).replace(/[&<>'"]/g, tag => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
        }[tag] || tag));
    }
}

// Auto-register globally when loaded after my_wysiwyg.js
if (typeof MyWysiwyg !== 'undefined' && typeof MyWysiwyg.registerPlugin === 'function') {
    MyWysiwyg.registerPlugin('codeWorkspace', MyWysiwygCodeWorkspace);
}