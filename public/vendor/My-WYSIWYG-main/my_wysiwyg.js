// my_wysiwyg.js

/**
 * my_wysiwyg.js
 * Core class for My WYSIWYG with extensible plugin architecture
 */
class MyWysiwyg {
    static _pluginRegistry = new Map();

    /**
     * Registers a reusable plugin definition globally by name
     * @param {string} name
     * @param {object|Function} plugin
     */
    static registerPlugin(name, plugin) {
        if (!name || typeof name !== 'string') {
            console.error('MyWysiwyg.registerPlugin: Plugin name must be a non-empty string.');
            return;
        }
        if (!plugin || (typeof plugin !== 'object' && typeof plugin !== 'function')) {
            console.error(`MyWysiwyg.registerPlugin: Invalid plugin definition for "${name}".`);
            return;
        }
        MyWysiwyg._pluginRegistry.set(name, plugin);
    }

    /**
     * Unregisters a global plugin definition
     * @param {string} name
     * @returns {boolean}
     */
    static unregisterPlugin(name) {
        return MyWysiwyg._pluginRegistry.delete(name);
    }

    /**
     * Lists globally registered plugin names
     * @returns {string[]}
     */
    static getRegisteredPlugins() {
        return Array.from(MyWysiwyg._pluginRegistry.keys());
    }

    constructor(selector, options = {}) {
        this.textarea = typeof selector === 'string' ? document.querySelector(selector) : selector;

        if (!this.textarea || this.textarea.tagName !== 'TEXTAREA') {
            console.error('MyWysiwyg: Target element must be a textarea.');
            return;
        }

        // Default options with full formatting suite, themes, callbacks, and plugin support
        this.options = Object.assign({
            lang: 'en',
            theme: 'light', // 'light', 'dark', or 'auto'
            maxChars: Infinity,
            minHeight: '150px',
            maxHeight: '400px',
            placeholder: this.textarea.getAttribute('placeholder') || '',
            showWordCount: true,
            readOnly: false,
            onImageUpload: null, // Optional async callback: (file) => Promise<string>
            plugins: [],         // Array of plugin names, objects, classes, factories, or [plugin, options] tuples
            pluginOptions: {},   // Optional map of per-plugin options keyed by plugin name
            toolbar: [
                'heading', 'fontName', 'fontSize', 'foreColor', 'hiliteColor', '|',
                'bold', 'italic', 'underline', 'strikeThrough', 'removeFormat', '|',
                'alignLeft', 'alignCenter', 'alignRight', 'alignJustify', '|',
                'ul', 'ol', 'blockquote', '|',
                'link', 'image', 'video', 'emoji', '|',
                'code', 'hr', '|',
                'undo', 'redo', '|',
                'fullscreen', 'html'
            ],
            emojis: {
                'Smileys': ['😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '🥲', '☺️', '😊', '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚', '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥸', '🤩', '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '☹️', '😣', '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠', '😡', '🤬', '🤯', '😳', '🥵', '🥶', '😱', '😨', '😰', '😥', '😓', '🤗', '🤔', '🤭', '🤫', '🤥', '😶', '😐', '😑', '😬', '🙄', '😯', '😦', '😧', '😮', '😲', '🥱', '😴', '🤤', '😪', '😵', '🤐', '🥴', '🤢', '🤮', '🤧', '😷', '🤒', '🤕'],
                'Gestures & People': ['👋', '🤚', '🖐', '✋', '🖖', '👌', '🤌', '🤏', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '🖕', '👇', '☝️', '👍', '👎', '✊', '👊', '🤛', '🤜', '👏', '🙌', '👐', '🤲', '🤝', '🙏', '✍️', '💅', '🤳', '💪', '🦾', '🦿', '🦵', '🦶', '👂', '🦻', '👃', '🧠', '🫀', '🫁', '🦷', '👀', '👁', '👅', '👄', '💋', '🩸'],
                'Nature': ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐻‍❄️', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🐦', '🐤', '🦆', '🦅', '🦉', '🦇', '🐺', '🐗', '🐴', '🦄', '🐝', '🐛', '🦋', '🐌', '🐞', '🐜', '🕷', '🦂', '🐢', '🐍', '🦎', '🦖', '🦕', '🐙', '🦑', '🦐', '🦞', '🦀', '🐡', '🐠', '🐟', '🐬', '🐳', '🦈', '🐊', '🐅', '🐆', '🦓', '🦍', '🐘', '🦛', '🦏', '🐪', '🦒', '🦘', '🐃', '🐂', '🐄', '🐎', '🐖', '🐏', '🐑', '🦙', '🐐', '🦌', '🐕', '🐈', '🌲', '🌳', '🌴', '🌵', '🌾', '🌿', '☘️', '🍀', '🍁', '🍂', '🍃', '🍄', '🌍', '🌕', '☀️', '⭐', '☁️', '⛈', '🌤', '🌧', '🌨', '🌩', '🌪', '🌈', '⚡', '❄️', '🔥', '💧', '🌊'],
                'Food & Drink': ['🍏', '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🍈', '🍒', '🍑', '🥭', '🍍', '🥥', '🥝', '🍅', '🍆', '🥑', '🥦', '🥬', '🥒', '🌶', '🌽', '🥕', '🧄', '🧅', '🥔', '🍠', '🥐', '🥯', '🍞', '🥖', '🥨', '🧀', '🥚', '🍳', '🧈', '🥞', '🧇', '🥓', '🥩', '🍗', '🍖', '🌭', '🍔', '🍟', '🍕', '🥪', '🌮', '🌯', '🥗', '🥘', '🥫', '🍝', '🍜', '🍲', '🍛', '🍣', '🍱', '🥟', '🍤', '🍙', '🍚', '🍘', '🍧', '🍨', '🍦', '🥧', '🧁', '🍰', '🎂', '🍮', '🍭', '🍬', '🍫', '🍿', '🍩', '🍪', '🌰', '🥜', '🍯', '🥛', '🍼', '☕', '🍵', '🧃', '🥤', '🍺', '🍻', '🥂', '🍷', '🥃', '🍸', '🍹', '🍾', '🧊'],
                'Objects & Symbols': ['⌚', '📱', '💻', '⌨️', '🖥', '🖨', '🖱', '📷', '📹', '🎥', '📞', '☎️', '📺', '📻', '🎙', '⏱', '⏰', '⏳', '🔋', '🔌', '💡', '🔦', '💸', '💵', '💶', '💷', '💰', '💳', '💎', '⚖️', '🧰', '🔧', '🔨', '⚒', '⚙️', '🧱', '🔫', '💣', '🧨', '🔪', '🗡', '⚔️', '🛡', '🚬', '🔮', '🩹', '🩺', '💊', '💉', '🩸', '🧬', '🦠', '🧪', '🌡', '🧹', '🧻', '🚽', '🚿', '🛁', '🧼', '🔑', '🚪', '🛏', '🧸', '🖼', '🛍', '🛒', '🎁', '🎈', '🎀', '🎊', '🎉', '✉️', '📦', '📊', '📈', '📉', '🗓', '📅', '🗑', '📋', '📁', '📂', '📰', '📓', '📚', '📖', '🔖', '🔗', '📎', '✂️', '🖊', '✏️', '🔍', '🔎', '🔒', '🔓', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '✅', '❌', '⭕', '🛑', '⛔', '🚫', '💯', '❗', '❓', '❕', '❔', '🎵', '🎶']
            }
        }, options);

        const baseI18n = typeof MyWysiwygI18n !== 'undefined' && MyWysiwygI18n[this.options.lang]
            ? MyWysiwygI18n[this.options.lang]
            : { chars: 'Chars', words: 'Words', editLink: 'Edit', removeLink: 'Unlink' };
        this.i18n = Object.assign({}, baseI18n);

        this.isHtmlView = false;
        this.isFullscreen = false;
        this.isReadOnly = Boolean(this.options.readOnly);
        this.isInitialized = false;
        this.savedSelection = null;
        this.activeLinkNode = null;
        this.toolbarButtons = new Map();
        this.toolbarControls = [];
        this.headingSelect = null;
        this.fontSelect = null;
        this.sizeSelect = null;
        this._plugins = new Map();
        this._pluginToolbarActions = new Map();
        this._emojiPickerBuilt = false;
        this._isEmpty = null;
        this._limitReached = false;
        this._limitEventDispatched = false;
        this._stateRafId = null;
        this._boundDocClick = this._handleDocumentClick.bind(this);
        this._boundSelectionChange = this._handleSelectionChange.bind(this);

        this._preparePlugins();
        this._init();
    }

    _init() {
        this.textarea.classList.add('my-wysiwyg-hidden');
        this.container = document.createElement('div');
        this.container.className = 'my-wysiwyg-container';
        this.container.setAttribute('role', 'region');
        this.container.setAttribute('aria-label', 'Rich Text Editor');
        this.setTheme(this.options.theme);

        this._buildEmojiPicker();
        this._buildDialogPopover();
        this._buildToolbar();
        this._buildEditor();
        this._buildLinkTooltip();
        this._buildStatusBar();

        const fragment = document.createDocumentFragment();
        fragment.appendChild(this.toolbar);
        fragment.appendChild(this.editor);
        fragment.appendChild(this.linkTooltip);
        fragment.appendChild(this.emojiPicker);
        fragment.appendChild(this.dialogPopover);
        fragment.appendChild(this.statusbar);
        this.container.appendChild(fragment);

        this.textarea.parentNode.insertBefore(this.container, this.textarea);

        document.addEventListener('click', this._boundDocClick);
        document.addEventListener('selectionchange', this._boundSelectionChange);

        try {
            document.execCommand('defaultParagraphSeparator', false, 'p');
        } catch (e) {
            // Ignore in environments that do not support defaultParagraphSeparator
        }

        this.editor.innerHTML = this._sanitizeHtml(this.textarea.value);
        this.setReadOnly(this.isReadOnly);
        this._updateStatusCounts();
        this._checkEmptyState();

        this.isInitialized = true;
        this._initPlugins();
        this._runPluginHook('onReady', this);
        this._dispatchEvent('mywysiwyg:ready', { instance: this });
    }

    /* --- PLUGIN SYSTEM --- */

    /**
     * Resolves and stages configured plugins before the toolbar is built
     */
    _preparePlugins() {
        if (!Array.isArray(this.options.plugins)) return;
        this.options.plugins.forEach(entry => {
            this._registerPluginEntry(entry, undefined, false);
        });
    }

    /**
     * Normalizes a plugin entry (string, object, class, factory, or tuple)
     * @param {string|object|Function|Array} rawEntry
     * @param {object} [explicitOptions]
     * @returns {{name: string, api: object, options: object}|null}
     */
    _resolvePlugin(rawEntry, explicitOptions) {
        let target = rawEntry;
        let tupleOptions = {};

        if (Array.isArray(rawEntry)) {
            target = rawEntry[0];
            tupleOptions = (rawEntry[1] && typeof rawEntry[1] === 'object') ? rawEntry[1] : {};
        }

        let registryName = null;
        if (typeof target === 'string') {
            registryName = target;
            if (!MyWysiwyg._pluginRegistry.has(target)) {
                console.warn(`MyWysiwyg: Plugin "${target}" is not registered.`);
                return null;
            }
            target = MyWysiwyg._pluginRegistry.get(target);
        }

        const pluginOptionsMap = this.options.pluginOptions && typeof this.options.pluginOptions === 'object'
            ? this.options.pluginOptions
            : {};

        const baseName = registryName || (target && target.name ? String(target.name) : null);
        const mappedOptions = baseName && pluginOptionsMap[baseName] && typeof pluginOptionsMap[baseName] === 'object'
            ? pluginOptionsMap[baseName]
            : {};

        const mergedOptions = Object.assign({}, mappedOptions, tupleOptions, explicitOptions || {});
        let api = null;

        try {
            if (typeof target === 'function') {
                const fnSource = Function.prototype.toString.call(target);
                const isClass = /^class\s/.test(fnSource) || Boolean(target.prototype && typeof target.prototype.init === 'function');
                api = isClass ? new target(this, mergedOptions) : target(this, mergedOptions);
            } else if (target && typeof target === 'object') {
                api = target;
            }
        } catch (err) {
            console.error(`MyWysiwyg: Failed to instantiate plugin "${baseName || 'anonymous'}".`, err);
            return null;
        }

        if (!api || typeof api !== 'object') {
            console.warn(`MyWysiwyg: Plugin "${baseName || 'anonymous'}" did not return a valid plugin object.`);
            return null;
        }

        const resolvedName = api.name || registryName;
        if (!resolvedName || typeof resolvedName !== 'string') {
            console.warn('MyWysiwyg: Plugin must define a unique string "name".');
            return null;
        }

        const finalOptions = mappedOptions !== pluginOptionsMap[resolvedName] && pluginOptionsMap[resolvedName]
            ? Object.assign({}, pluginOptionsMap[resolvedName], mergedOptions)
            : mergedOptions;

        return { name: resolvedName, api, options: finalOptions };
    }

    /**
     * Registers a plugin entry on this instance and merges its i18n and toolbar metadata
     * @param {string|object|Function|Array} rawEntry
     * @param {object} [explicitOptions]
     * @param {boolean} [initImmediately]
     * @returns {object|null}
     */
    _registerPluginEntry(rawEntry, explicitOptions, initImmediately = false) {
        const resolved = this._resolvePlugin(rawEntry, explicitOptions);
        if (!resolved) return null;

        if (this._plugins.has(resolved.name)) {
            console.warn(`MyWysiwyg: Plugin "${resolved.name}" is already attached to this instance.`);
            return this._plugins.get(resolved.name).api;
        }

        this._plugins.set(resolved.name, {
            name: resolved.name,
            api: resolved.api,
            options: resolved.options,
            initialized: false
        });

        // Merge plugin-provided fallback i18n strings without overriding existing dictionary entries
        if (resolved.api.i18n && typeof resolved.api.i18n === 'object') {
            this.registerI18n(resolved.api.i18n);
        }

        // Register plugin-provided toolbar actions
        if (resolved.api.toolbarActions && typeof resolved.api.toolbarActions === 'object') {
            for (const [actionName, config] of Object.entries(resolved.api.toolbarActions)) {
                if (config && typeof config === 'object') {
                    this._pluginToolbarActions.set(actionName, config);
                }
            }
        }

        if (initImmediately && this.isInitialized) {
            this._initializeSinglePlugin(this._plugins.get(resolved.name));
            if (typeof resolved.api.onReady === 'function') {
                try {
                    resolved.api.onReady(this);
                } catch (err) {
                    console.error(`MyWysiwyg: Plugin "${resolved.name}" threw in onReady.`, err);
                }
            }
            this._dispatchEvent('mywysiwyg:plugin-added', { name: resolved.name, plugin: resolved.api });
        }

        return resolved.api;
    }

    /**
     * Initializes all staged plugins after the editor DOM is ready
     */
    _initPlugins() {
        this._plugins.forEach(entry => {
            this._initializeSinglePlugin(entry);
        });
    }

    /**
     * Safely executes a plugin's init hook once
     * @param {{name: string, api: object, options: object, initialized: boolean}} entry
     */
    _initializeSinglePlugin(entry) {
        if (!entry || entry.initialized) return;
        entry.initialized = true;
        if (typeof entry.api.init === 'function') {
            try {
                entry.api.init(this, entry.options);
            } catch (err) {
                console.error(`MyWysiwyg: Plugin "${entry.name}" threw during init.`, err);
            }
        }
    }

    /**
     * Invokes a lifecycle hook on all attached plugins.
     * Stops early and returns true if any plugin returns strict true.
     * @param {string} hookName
     * @param {...*} args
     * @returns {boolean}
     */
    _runPluginHook(hookName, ...args) {
        let handled = false;
        for (const entry of this._plugins.values()) {
            const fn = entry.api && entry.api[hookName];
            if (typeof fn !== 'function') continue;
            try {
                if (fn.apply(entry.api, args) === true) {
                    handled = true;
                    break;
                }
            } catch (err) {
                console.error(`MyWysiwyg: Plugin "${entry.name}" threw in ${hookName}.`, err);
            }
        }
        return handled;
    }

    /**
     * Runs a value-transforming pipeline hook across all attached plugins
     * @param {string} hookName
     * @param {*} initialValue
     * @returns {*}
     */
    _pipePluginHook(hookName, initialValue) {
        let value = initialValue;
        for (const entry of this._plugins.values()) {
            const fn = entry.api && entry.api[hookName];
            if (typeof fn !== 'function') continue;
            try {
                const nextValue = fn.call(entry.api, this, value);
                if (nextValue !== undefined) {
                    value = nextValue;
                }
            } catch (err) {
                console.error(`MyWysiwyg: Plugin "${entry.name}" threw in ${hookName}.`, err);
            }
        }
        return value;
    }

    /**
     * Installs a plugin at runtime on this editor instance
     * @param {string|object|Function|Array} plugin
     * @param {object} [pluginOptions]
     * @returns {object|null}
     */
    use(plugin, pluginOptions) {
        return this._registerPluginEntry(plugin, pluginOptions, true);
    }

    /**
     * Returns an attached plugin API object by name
     * @param {string} name
     * @returns {object|null}
     */
    getPlugin(name) {
        const entry = this._plugins.get(name);
        return entry ? entry.api : null;
    }

    /**
     * Checks whether a plugin is attached to this instance
     * @param {string} name
     * @returns {boolean}
     */
    hasPlugin(name) {
        return this._plugins.has(name);
    }

    /**
     * Merges fallback i18n strings for the current language without overriding existing keys
     * @param {object} langMap - Object keyed by language code (e.g. { en: {...}, it: {...} })
     */
    registerI18n(langMap) {
        if (!langMap || typeof langMap !== 'object') return;
        const fallback = langMap.en && typeof langMap.en === 'object' ? langMap.en : {};
        const localized = langMap[this.options.lang] && typeof langMap[this.options.lang] === 'object'
            ? langMap[this.options.lang]
            : {};
        const merged = Object.assign({}, fallback, localized);
        for (const [key, val] of Object.entries(merged)) {
            if (!(key in this.i18n)) {
                this.i18n[key] = val;
            }
        }
    }

    /**
     * Dynamically injects a custom button into the toolbar
     * @param {string} action
     * @param {object} config - { icon, title, toggle, allowInReadOnly, allowInHtmlView, onClick }
     * @param {string|number} [position='end'] - 'start', 'end', or existing action name to insert after
     * @returns {HTMLButtonElement|null}
     */
    addToolbarButton(action, config, position = 'end') {
        if (!this.toolbar || !action || !config || typeof config !== 'object') return null;

        if (this.toolbarButtons.has(action)) {
            return this.toolbarButtons.get(action);
        }

        this._pluginToolbarActions.set(action, config);

        const btn = this._createButton(action);
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            this._executeCommand(action, null, btn);
        });

        this.toolbarButtons.set(action, btn);
        this.toolbarControls.push(btn);

        if (this.isReadOnly && !config.allowInReadOnly) {
            btn.disabled = true;
        }

        const expandBtn = this.toolbar.querySelector('.expand-btn');

        if (position === 'start') {
            this.toolbar.insertBefore(btn, this.toolbar.firstChild);
        } else if (typeof position === 'string' && position !== 'end' && this.toolbarButtons.has(position)) {
            const ref = this.toolbarButtons.get(position);
            this.toolbar.insertBefore(btn, ref.nextSibling);
        } else if (expandBtn) {
            this.toolbar.insertBefore(btn, expandBtn);
        } else {
            this.toolbar.appendChild(btn);
        }

        return btn;
    }

    /**
     * Updates the visual active state and aria-pressed attribute of a toolbar button
     * @param {string} action
     * @param {boolean} active
     */
    updateToolbarButtonState(action, active) {
        const btn = this.toolbarButtons.get(action);
        if (!btn) return;
        const isActive = Boolean(active);
        btn.classList.toggle('active', isActive);
        if (btn.hasAttribute('aria-pressed')) {
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        }
    }

    /**
     * Public helper to emit a custom editor event from plugins
     * @param {string} name
     * @param {object} [detail]
     */
    emit(name, detail = {}) {
        this._dispatchEvent(name, detail);
    }

    /* --- CORE EVENTS & STATE --- */

    /**
     * Handles outside clicks to close open popups efficiently
     * @param {MouseEvent} e
     */
    _handleDocumentClick(e) {
        if (this.emojiPicker && this.emojiPicker.classList.contains('show') &&
            !e.target.closest('.my-wysiwyg-emoji-picker') &&
            !e.target.closest('.btn-emoji-trigger')) {
            this.emojiPicker.classList.remove('show');
        }
        if (this.dialogPopover && this.dialogPopover.classList.contains('show') &&
            !e.target.closest('.my-wysiwyg-dialog') &&
            !e.target.closest('.my-wysiwyg-btn') &&
            !e.target.closest('.my-wysiwyg-link-tooltip')) {
            this._closeDialog();
        }
        if (this.linkTooltip && this.linkTooltip.classList.contains('show') &&
            !e.target.closest('.my-wysiwyg-editor') &&
            !e.target.closest('.my-wysiwyg-link-tooltip')) {
            this._hideLinkTooltip();
        }
    }

    /**
     * Throttles toolbar active-state synchronization on selection changes
     */
    _handleSelectionChange() {
        if (this.isHtmlView || this.isReadOnly) return;
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount) return;
        if (!this.editor.contains(selection.anchorNode)) return;

        this._scheduleToolbarStateUpdate();
        this._runPluginHook('onSelectionChange', this);
    }

    _scheduleToolbarStateUpdate() {
        if (this._stateRafId !== null) return;
        this._stateRafId = requestAnimationFrame(() => {
            this._stateRafId = null;
            this._updateToolbarState();
        });
    }

    /**
     * Syncs active classes, aria-pressed attributes, and dropdown values with current selection
     */
    _updateToolbarState() {
        if (this.isHtmlView) return;

        const commandMap = {
            bold: 'bold',
            italic: 'italic',
            underline: 'underline',
            strikeThrough: 'strikeThrough',
            alignLeft: 'justifyLeft',
            alignCenter: 'justifyCenter',
            alignRight: 'justifyRight',
            alignJustify: 'justifyFull',
            ul: 'insertUnorderedList',
            ol: 'insertOrderedList'
        };

        for (const [action, cmd] of Object.entries(commandMap)) {
            const btn = this.toolbarButtons.get(action);
            if (!btn) continue;
            let active = false;
            try {
                active = document.queryCommandState(cmd);
            } catch (e) {
                active = false;
            }
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        }

        // Detect enclosing block element for headings and blockquote
        const blockTag = this._getCurrentBlockTag();
        const quoteBtn = this.toolbarButtons.get('blockquote');
        if (quoteBtn) {
            const isQuote = blockTag === 'blockquote';
            quoteBtn.classList.toggle('active', isQuote);
            quoteBtn.setAttribute('aria-pressed', isQuote ? 'true' : 'false');
        }
        if (this.headingSelect) {
            const supported = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote'];
            this.headingSelect.value = supported.includes(blockTag) ? blockTag : 'p';
        }

        // Sync font family dropdown if a known font matches
        if (this.fontSelect) {
            try {
                const fontVal = (document.queryCommandValue('fontName') || '').replace(/['"]/g, '').split(',')[0].trim();
                if (fontVal) {
                    const match = Array.from(this.fontSelect.options).find(opt => opt.value.toLowerCase() === fontVal.toLowerCase());
                    if (match) this.fontSelect.value = match.value;
                }
            } catch (e) { }
        }

        // Sync font size dropdown
        if (this.sizeSelect) {
            try {
                const sizeVal = String(document.queryCommandValue('fontSize') || '');
                if (sizeVal) {
                    const match = Array.from(this.sizeSelect.options).find(opt => opt.value === sizeVal);
                    if (match) this.sizeSelect.value = match.value;
                }
            } catch (e) { }
        }
    }

    /**
     * Finds the nearest block-level tag enclosing the current selection
     * @returns {string}
     */
    _getCurrentBlockTag() {
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount) return 'p';
        let node = selection.anchorNode;
        const blocks = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE']);
        while (node && node !== this.editor) {
            if (node.nodeType === 1 && blocks.has(node.tagName)) {
                return node.tagName.toLowerCase();
            }
            node = node.parentNode;
        }
        return 'p';
    }

    /**
     * Sets the active theme ('light', 'dark', or 'auto')
     * @param {string} theme
     */
    setTheme(theme) {
        const validThemes = ['light', 'dark', 'auto'];
        const resolved = validThemes.includes(theme) ? theme : 'light';
        this.options.theme = resolved;
        if (this.container) {
            this.container.setAttribute('data-theme', resolved);
        }
        this._runPluginHook('onThemeChange', this, resolved);
    }

    /**
     * Toggles or sets read-only mode
     * @param {boolean} flag
     */
    setReadOnly(flag) {
        this.isReadOnly = Boolean(flag);
        if (this.container) {
            if (this.isReadOnly) {
                this.container.setAttribute('data-readonly', 'true');
            } else {
                this.container.removeAttribute('data-readonly');
            }
        }
        if (this.editor) {
            this.editor.setAttribute('contenteditable', String(!this.isReadOnly));
        }
        this.toolbarControls.forEach(ctrl => {
            if (ctrl.dataset.action === 'fullscreen' || ctrl.dataset.allowReadOnly === 'true') return;
            ctrl.disabled = this.isReadOnly;
        });
        if (this.isReadOnly) {
            this._closeDialog();
            this._hideLinkTooltip();
            if (this.emojiPicker) this.emojiPicker.classList.remove('show');
        }
        this._runPluginHook('onReadOnlyChange', this, this.isReadOnly);
    }

    /**
     * Toggles or forces fullscreen editing mode
     * @param {boolean|null} force
     */
    toggleFullscreen(force = null) {
        this.isFullscreen = force !== null ? Boolean(force) : !this.isFullscreen;
        this.container.classList.toggle('my-wysiwyg-fullscreen', this.isFullscreen);
        const btn = this.toolbarButtons.get('fullscreen');
        if (btn) {
            btn.classList.toggle('active', this.isFullscreen);
            btn.setAttribute('aria-pressed', this.isFullscreen ? 'true' : 'false');
        }
        this._runPluginHook('onFullscreenToggle', this, this.isFullscreen);
    }

    _buildToolbar() {
        this.toolbar = document.createElement('div');
        this.toolbar.className = 'my-wysiwyg-toolbar';
        this.toolbar.setAttribute('role', 'toolbar');
        this.toolbar.setAttribute('aria-label', 'Editor Formatting Toolbar');
        const fragment = document.createDocumentFragment();

        this.options.toolbar.forEach(action => {
            if (action === '|') {
                const divider = document.createElement('div');
                divider.className = 'my-wysiwyg-divider';
                divider.setAttribute('role', 'separator');
                fragment.appendChild(divider);
                return;
            }

            // Custom UI: Headings / Block Format Dropdown
            if (action === 'heading') {
                const select = document.createElement('select');
                select.className = 'my-wysiwyg-select';
                select.title = this.i18n.heading || 'Heading';
                select.setAttribute('aria-label', select.title);
                const blocks = [
                    { val: 'p', txt: this.i18n.paragraph || 'Paragraph' },
                    { val: 'h1', txt: `${this.i18n.heading || 'Heading'} 1` },
                    { val: 'h2', txt: `${this.i18n.heading || 'Heading'} 2` },
                    { val: 'h3', txt: `${this.i18n.heading || 'Heading'} 3` },
                    { val: 'h4', txt: `${this.i18n.heading || 'Heading'} 4` },
                    { val: 'blockquote', txt: this.i18n.quote || 'Quote' }
                ];
                blocks.forEach(b => {
                    const opt = document.createElement('option');
                    opt.value = b.val;
                    opt.textContent = b.txt;
                    select.appendChild(opt);
                });
                select.addEventListener('change', (e) => {
                    this._executeCommand('heading', e.target.value);
                });
                this.headingSelect = select;
                this.toolbarControls.push(select);
                fragment.appendChild(select);
                return;
            }

            // Custom UI: Font Family Dropdown
            if (action === 'fontName') {
                const select = document.createElement('select');
                select.className = 'my-wysiwyg-select';
                select.title = this.i18n.fontName || 'Font';
                select.setAttribute('aria-label', select.title);
                const fonts = ['Arial', 'Courier New', 'Georgia', 'Impact', 'Tahoma', 'Times New Roman', 'Verdana'];
                fonts.forEach(f => {
                    const opt = document.createElement('option');
                    opt.value = f;
                    opt.textContent = f;
                    select.appendChild(opt);
                });
                select.addEventListener('change', (e) => {
                    this._executeCommand('fontName', e.target.value);
                });
                this.fontSelect = select;
                this.toolbarControls.push(select);
                fragment.appendChild(select);
                return;
            }

            // Custom UI: Font Size Dropdown
            if (action === 'fontSize') {
                const select = document.createElement('select');
                select.className = 'my-wysiwyg-select';
                select.title = this.i18n.fontSize || 'Size';
                select.setAttribute('aria-label', select.title);
                const sizes = [
                    { val: '1', txt: 'Small' },
                    { val: '3', txt: 'Normal' },
                    { val: '5', txt: 'Large' },
                    { val: '7', txt: 'Huge' }
                ];
                sizes.forEach(s => {
                    const opt = document.createElement('option');
                    opt.value = s.val;
                    opt.textContent = s.txt;
                    select.appendChild(opt);
                });
                select.selectedIndex = 1;
                select.addEventListener('change', (e) => this._executeCommand('fontSize', e.target.value));
                this.sizeSelect = select;
                this.toolbarControls.push(select);
                fragment.appendChild(select);
                return;
            }

            // Custom UI: Font Color Picker Native
            if (action === 'foreColor') {
                const input = document.createElement('input');
                input.type = 'color';
                input.className = 'my-wysiwyg-color-picker';
                input.title = this.i18n.foreColor || 'Color';
                input.setAttribute('aria-label', input.title);
                input.value = '#212529';
                input.addEventListener('input', (e) => this._executeCommand('foreColor', e.target.value));
                this.toolbarControls.push(input);
                fragment.appendChild(input);
                return;
            }

            // Custom UI: Highlight Color Picker Native
            if (action === 'hiliteColor') {
                const input = document.createElement('input');
                input.type = 'color';
                input.className = 'my-wysiwyg-color-picker my-wysiwyg-hilite-picker';
                input.title = this.i18n.hiliteColor || 'Highlight Color';
                input.setAttribute('aria-label', input.title);
                input.value = '#fef08a';
                input.addEventListener('input', (e) => this._executeCommand('hiliteColor', e.target.value));
                this.toolbarControls.push(input);
                fragment.appendChild(input);
                return;
            }

            // Custom UI: Emoji Dropdown (Dynamic Positioning)
            if (action === 'emoji') {
                const btn = this._createButton(action);
                btn.classList.add('btn-emoji-trigger');
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (this.isReadOnly || this.isHtmlView) return;
                    this._toggleEmojiPicker(btn);
                });
                this.toolbarButtons.set(action, btn);
                this.toolbarControls.push(btn);
                fragment.appendChild(btn);
                return;
            }

            // Standard & plugin-registered buttons
            const btn = this._createButton(action);
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                this._executeCommand(action, null, btn);
            });
            this.toolbarButtons.set(action, btn);
            this.toolbarControls.push(btn);
            fragment.appendChild(btn);
        });

        const expandBtn = document.createElement('button');
        expandBtn.className = 'my-wysiwyg-btn expand-btn';
        expandBtn.type = 'button';
        expandBtn.title = this.i18n.expand || 'Expand';
        expandBtn.setAttribute('aria-label', expandBtn.title);
        expandBtn.setAttribute('aria-expanded', 'false');
        expandBtn.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/></svg>';
        expandBtn.addEventListener('click', () => {
            const expanded = this.toolbar.classList.toggle('expanded');
            expandBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        });
        fragment.appendChild(expandBtn);

        this.toolbar.appendChild(fragment);
    }

    _createButton(action) {
        const pluginAction = this._pluginToolbarActions.get(action);
        const btn = document.createElement('button');
        btn.className = 'my-wysiwyg-btn';
        btn.type = 'button';
        btn.dataset.action = action;

        if (pluginAction && pluginAction.allowInReadOnly) {
            btn.dataset.allowReadOnly = 'true';
        }
        if (pluginAction && pluginAction.className) {
            btn.classList.add(pluginAction.className);
        }

        const label = (pluginAction && (this.i18n[action] || pluginAction.title)) || this.i18n[action] || action;
        btn.title = label;
        btn.setAttribute('aria-label', label);

        const toggleActions = new Set([
            'bold', 'italic', 'underline', 'strikeThrough',
            'alignLeft', 'alignCenter', 'alignRight', 'alignJustify',
            'ul', 'ol', 'blockquote', 'fullscreen', 'html'
        ]);
        if (toggleActions.has(action) || (pluginAction && pluginAction.toggle)) {
            btn.setAttribute('aria-pressed', 'false');
        }
        btn.innerHTML = (pluginAction && pluginAction.icon) || this._getIconForAction(action);
        return btn;
    }

    _buildEmojiPicker() {
        this.emojiPicker = document.createElement('div');
        this.emojiPicker.className = 'my-wysiwyg-emoji-picker';
        this.emojiPicker.setAttribute('role', 'dialog');
        this.emojiPicker.setAttribute('aria-label', this.i18n.emoji || 'Emoji');

        // Single delegated click listener for all emoji buttons
        this.emojiPicker.addEventListener('click', (e) => {
            const btn = e.target.closest('.my-wysiwyg-emoji-btn');
            if (!btn) return;
            e.preventDefault();
            this._restoreSelection();
            document.execCommand('insertText', false, btn.textContent);
            this.emojiPicker.classList.remove('show');
            this._handleInput();
        });
    }

    /**
     * Populates emoji picker categories lazily on first open
     */
    _populateEmojiPicker() {
        if (this._emojiPickerBuilt) return;

        const fragment = document.createDocumentFragment();

        for (const [categoryName, emojiArray] of Object.entries(this.options.emojis)) {
            const categorySection = document.createElement('div');
            categorySection.className = 'my-wysiwyg-emoji-category';

            const categoryTitle = document.createElement('div');
            categoryTitle.className = 'my-wysiwyg-emoji-title';
            categoryTitle.textContent = categoryName;
            categorySection.appendChild(categoryTitle);

            const grid = document.createElement('div');
            grid.className = 'my-wysiwyg-emoji-grid';

            emojiArray.forEach(emoji => {
                const btn = document.createElement('button');
                btn.className = 'my-wysiwyg-emoji-btn';
                btn.type = 'button';
                btn.textContent = emoji;
                btn.title = emoji;
                grid.appendChild(btn);
            });

            categorySection.appendChild(grid);
            fragment.appendChild(categorySection);
        }

        this.emojiPicker.appendChild(fragment);
        this._emojiPickerBuilt = true;
    }

    /**
     * Toggles and dynamically positions the emoji picker
     * @param {HTMLElement} btn
     */
    _toggleEmojiPicker(btn) {
        const isShowing = this.emojiPicker.classList.contains('show');

        if (isShowing) {
            this.emojiPicker.classList.remove('show');
        } else {
            this._closeDialog();
            this._populateEmojiPicker();
            this._saveSelection();
            this.emojiPicker.classList.add('show');
            this._positionPopover(this.emojiPicker, btn, 280);
        }
    }

    /* --- INLINE POPOVER DIALOGS (Replaces window.prompt) --- */

    _buildDialogPopover() {
        this.dialogPopover = document.createElement('div');
        this.dialogPopover.className = 'my-wysiwyg-dialog';
        this.dialogPopover.setAttribute('role', 'dialog');
    }

    /**
     * Positions a popover relative to an anchor element inside the container
     * @param {HTMLElement} popover
     * @param {HTMLElement|null} anchorEl
     * @param {number} fallbackWidth
     */
    _positionPopover(popover, anchorEl, fallbackWidth = 280) {
        const containerRect = this.container.getBoundingClientRect();
        const popoverWidth = popover.offsetWidth || fallbackWidth;

        let topPos = 52;
        let leftPos = 10;

        if (anchorEl) {
            const anchorRect = anchorEl.getBoundingClientRect();
            topPos = (anchorRect.bottom - containerRect.top) + 4;
            leftPos = anchorRect.left - containerRect.left;
        }

        if (leftPos + popoverWidth > containerRect.width) {
            leftPos = Math.max(8, containerRect.width - popoverWidth - 8);
        }
        if (leftPos < 8) leftPos = 8;

        popover.style.top = `${topPos}px`;
        popover.style.left = `${leftPos}px`;
    }

    /**
     * Opens an inline dialog popover for Link, Image, or Video insertion/editing
     * @param {string} type - 'link' | 'image' | 'video'
     * @param {HTMLElement|null} triggerEl
     * @param {object} initialValues
     */
    _openDialog(type, triggerEl = null, initialValues = {}) {
        if (this.isReadOnly || this.isHtmlView) return;

        if (this.emojiPicker) this.emojiPicker.classList.remove('show');
        if (!initialValues.editingNode) {
            this._saveSelection();
        }

        this.dialogPopover.innerHTML = '';
        this.dialogPopover.setAttribute('aria-label', this.i18n[type] || type);

        const form = document.createElement('form');
        form.className = 'my-wysiwyg-dialog-form';

        const createField = (labelText, inputType, placeholder, value = '') => {
            const wrapper = document.createElement('label');
            wrapper.className = 'my-wysiwyg-dialog-field';
            const span = document.createElement('span');
            span.textContent = labelText;
            const input = document.createElement('input');
            input.type = inputType;
            input.placeholder = placeholder;
            input.value = value;
            wrapper.appendChild(span);
            wrapper.appendChild(input);
            form.appendChild(wrapper);
            return input;
        };

        let urlInput = null;
        let textInput = null;
        let newTabCheckbox = null;
        let altInput = null;

        if (type === 'link') {
            const selectedText = initialValues.text !== undefined
                ? initialValues.text
                : (window.getSelection ? window.getSelection().toString() : '');

            urlInput = createField('URL', 'url', 'https://example.com', initialValues.url || '');
            textInput = createField(this.i18n.linkText || 'Link Text', 'text', 'Text...', selectedText);

            const checkLabel = document.createElement('label');
            checkLabel.className = 'my-wysiwyg-dialog-checkbox';
            newTabCheckbox = document.createElement('input');
            newTabCheckbox.type = 'checkbox';
            newTabCheckbox.checked = Boolean(initialValues.newTab);
            const checkSpan = document.createElement('span');
            checkSpan.textContent = this.i18n.openInNewTab || 'Open in new tab';
            checkLabel.appendChild(newTabCheckbox);
            checkLabel.appendChild(checkSpan);
            form.appendChild(checkLabel);
        } else if (type === 'image') {
            urlInput = createField('Image URL', 'url', 'https://example.com/image.png');
            altInput = createField(this.i18n.altText || 'Alt Text', 'text', 'Description...');

            if (typeof this.options.onImageUpload === 'function') {
                const uploadBtn = document.createElement('label');
                uploadBtn.className = 'my-wysiwyg-dialog-upload';
                uploadBtn.textContent = this.i18n.uploadImage || 'Upload Image';
                const fileInput = document.createElement('input');
                fileInput.type = 'file';
                fileInput.accept = 'image/*';
                fileInput.className = 'my-wysiwyg-hidden';
                fileInput.addEventListener('change', (e) => {
                    const file = e.target.files && e.target.files[0];
                    if (file) {
                        this._closeDialog();
                        this._uploadAndInsertImage(file);
                    }
                });
                uploadBtn.appendChild(fileInput);
                form.appendChild(uploadBtn);
            }
        } else if (type === 'video') {
            urlInput = createField('YouTube / Vimeo URL', 'url', 'https://www.youtube.com/watch?v=...');
        }

        const actions = document.createElement('div');
        actions.className = 'my-wysiwyg-dialog-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'my-wysiwyg-dialog-btn secondary';
        cancelBtn.textContent = this.i18n.cancel || 'Cancel';
        cancelBtn.addEventListener('click', () => {
            this._closeDialog();
            this.editor.focus();
        });

        const submitBtn = document.createElement('button');
        submitBtn.type = 'submit';
        submitBtn.className = 'my-wysiwyg-dialog-btn primary';
        submitBtn.textContent = initialValues.editingNode
            ? (this.i18n.save || 'Save')
            : (this.i18n.insert || 'Insert');

        actions.appendChild(cancelBtn);
        actions.appendChild(submitBtn);
        form.appendChild(actions);

        form.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                this._closeDialog();
                this.editor.focus();
            }
        });

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const rawUrl = urlInput ? urlInput.value : '';

            if (type === 'link') {
                const safeUrl = this._sanitizeUrl(rawUrl);
                if (!safeUrl) {
                    if (urlInput) urlInput.focus();
                    return;
                }
                const linkText = textInput ? textInput.value.trim() : '';
                const openNewTab = newTabCheckbox ? newTabCheckbox.checked : false;

                if (initialValues.editingNode) {
                    initialValues.editingNode.href = safeUrl;
                    if (linkText) initialValues.editingNode.textContent = linkText;
                    if (openNewTab) {
                        initialValues.editingNode.setAttribute('target', '_blank');
                        initialValues.editingNode.setAttribute('rel', 'noopener noreferrer');
                    } else {
                        initialValues.editingNode.removeAttribute('target');
                        initialValues.editingNode.removeAttribute('rel');
                    }
                } else {
                    this._restoreSelection();
                    const label = this._escapeHTML(linkText || safeUrl);
                    const targetAttr = openNewTab ? ' target="_blank" rel="noopener noreferrer"' : '';
                    const html = `<a href="${this._escapeHTML(safeUrl)}"${targetAttr}>${label}</a>`;
                    document.execCommand('insertHTML', false, html);
                }
            } else if (type === 'image') {
                const safeUrl = this._sanitizeUrl(rawUrl);
                if (!safeUrl) {
                    if (urlInput) urlInput.focus();
                    return;
                }
                this._restoreSelection();
                const safeAlt = this._escapeHTML(altInput ? altInput.value.trim() : '');
                const html = `<img src="${this._escapeHTML(safeUrl)}" alt="${safeAlt}">`;
                document.execCommand('insertHTML', false, html);
            } else if (type === 'video') {
                const normalized = this._normalizeVideoUrl(rawUrl);
                const safeUrl = this._sanitizeUrl(normalized);
                if (!safeUrl) {
                    if (urlInput) urlInput.focus();
                    return;
                }
                this._restoreSelection();
                const html = `<iframe width="560" height="315" src="${this._escapeHTML(safeUrl)}" frameborder="0" allowfullscreen></iframe><br/>`;
                document.execCommand('insertHTML', false, html);
            }

            this._closeDialog();
            this._handleInput();
            this.editor.focus();
        });

        this.dialogPopover.appendChild(form);
        this.dialogPopover.classList.add('show');
        this._positionPopover(this.dialogPopover, triggerEl, 280);
        if (urlInput) urlInput.focus();
    }

    _closeDialog() {
        if (this.dialogPopover) {
            this.dialogPopover.classList.remove('show');
        }
    }

    /**
     * Converts standard YouTube or Vimeo watch URLs into embeddable iframe URLs
     * @param {string} url
     * @returns {string}
     */
    _normalizeVideoUrl(url) {
        if (!url || typeof url !== 'string') return '';
        const trimmed = url.trim();

        const ytMatch = trimmed.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
        if (ytMatch && ytMatch[1]) {
            return `https://www.youtube.com/embed/${ytMatch[1]}`;
        }

        const vimeoMatch = trimmed.match(/vimeo\.com\/(?:.*\/)?(\d+)/);
        if (vimeoMatch && vimeoMatch[1]) {
            return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
        }

        return trimmed;
    }

    _buildEditor() {
        this.editor = document.createElement('div');
        this.editor.className = 'my-wysiwyg-editor';
        this.editor.setAttribute('contenteditable', 'true');
        this.editor.setAttribute('role', 'textbox');
        this.editor.setAttribute('aria-multiline', 'true');
        this.editor.setAttribute('aria-label', this.options.placeholder || 'Editor content');
        this.editor.style.minHeight = this.options.minHeight;
        this.editor.style.maxHeight = this.options.maxHeight;

        if (this.options.placeholder) {
            this.editor.setAttribute('data-placeholder', this.options.placeholder);
        }

        this.editor.addEventListener('input', () => {
            this._handleInput();
            this._scheduleToolbarStateUpdate();
        });
        this.editor.addEventListener('blur', () => this._syncTextarea());
        this.editor.addEventListener('click', () => {
            this._checkLinkInteraction();
            this._scheduleToolbarStateUpdate();
        });
        this.editor.addEventListener('mouseup', () => this._scheduleToolbarStateUpdate());
        this.editor.addEventListener('keyup', (e) => {
            if (e.key.startsWith('Arrow')) this._checkLinkInteraction();
            this._scheduleToolbarStateUpdate();
        });
        this.editor.addEventListener('keydown', (e) => this._handleKeydown(e));
        this.editor.addEventListener('paste', (e) => this._handlePaste(e));

        // Drag and Drop image upload support
        this.editor.addEventListener('dragover', (e) => {
            if (this.isReadOnly || this.isHtmlView || typeof this.options.onImageUpload !== 'function') return;
            if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
                e.preventDefault();
                this.editor.classList.add('drag-over');
            }
        });
        this.editor.addEventListener('dragleave', () => {
            this.editor.classList.remove('drag-over');
        });
        this.editor.addEventListener('drop', (e) => {
            this.editor.classList.remove('drag-over');
            if (this.isReadOnly || this.isHtmlView || typeof this.options.onImageUpload !== 'function') return;
            const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
            const imageFiles = files.filter(f => f.type && f.type.startsWith('image/'));
            if (imageFiles.length > 0) {
                e.preventDefault();
                this.editor.focus();
                this._saveSelection();
                imageFiles.forEach(file => this._uploadAndInsertImage(file));
            }
        });
    }

    /**
     * Uploads an image file via the user-provided onImageUpload hook and inserts it safely
     * @param {File} file
     */
    async _uploadAndInsertImage(file) {
        if (this.isReadOnly || typeof this.options.onImageUpload !== 'function') return;
        try {
            const url = await this.options.onImageUpload(file);
            const safeUrl = this._sanitizeUrl(url);
            if (!safeUrl) return;
            this._restoreSelection();
            const safeAlt = this._escapeHTML(file.name || 'image');
            document.execCommand('insertHTML', false, `<img src="${this._escapeHTML(safeUrl)}" alt="${safeAlt}">`);
            this._handleInput();
        } catch (err) {
            console.error('MyWysiwyg: Image upload failed.', err);
        }
    }

    _buildStatusBar() {
        this.statusbar = document.createElement('div');
        this.statusbar.className = 'my-wysiwyg-statusbar';
        this.charCounter = document.createElement('span');
        this.statusbar.appendChild(this.charCounter);
    }

    /**
     * Handles keyboard shortcuts, list indentation, escape actions, and maxChars enforcement
     * @param {KeyboardEvent} e
     */
    _handleKeydown(e) {
        if (e.key === 'Escape') {
            if (this.dialogPopover && this.dialogPopover.classList.contains('show')) {
                this._closeDialog();
                return;
            }
            if (this.emojiPicker && this.emojiPicker.classList.contains('show')) {
                this.emojiPicker.classList.remove('show');
                return;
            }
            if (this.linkTooltip && this.linkTooltip.classList.contains('show')) {
                this._hideLinkTooltip();
                return;
            }
            if (this.isFullscreen) {
                this.toggleFullscreen(false);
                return;
            }
        }

        if (this._runPluginHook('onKeydown', this, e)) {
            return;
        }

        if (this.isReadOnly) {
            e.preventDefault();
            return;
        }

        // Keyboard formatting shortcuts (Ctrl/Cmd + B/I/U/K)
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !this.isHtmlView) {
            const key = e.key.toLowerCase();
            if (key === 'b') {
                e.preventDefault();
                this._executeCommand('bold');
                return;
            }
            if (key === 'i') {
                e.preventDefault();
                this._executeCommand('italic');
                return;
            }
            if (key === 'u') {
                e.preventDefault();
                this._executeCommand('underline');
                return;
            }
            if (key === 'k') {
                e.preventDefault();
                this._executeCommand('link', null, this.toolbarButtons.get('link') || null);
                return;
            }
        }

        // List indentation via Tab / Shift+Tab when inside <li>
        if (e.key === 'Tab' && !this.isHtmlView) {
            const selection = window.getSelection();
            let node = selection && selection.rangeCount ? selection.anchorNode : null;
            if (node && node.nodeType === 3) node = node.parentNode;
            const listItem = node && node.closest ? node.closest('li') : null;
            if (listItem && this.editor.contains(listItem)) {
                e.preventDefault();
                document.execCommand(e.shiftKey ? 'outdent' : 'indent', false, null);
                this._handleInput();
                return;
            }
        }

        if (this.options.maxChars === Infinity) return;

        const allowedKeys = [
            'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
            'Home', 'End', 'Tab', 'Escape'
        ];

        if (allowedKeys.includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) {
            return;
        }

        const textContent = this.editor.innerText || this.editor.textContent;
        const selectedTextLength = window.getSelection().toString().length;

        if (textContent.length - selectedTextLength >= this.options.maxChars) {
            e.preventDefault();
            this._notifyLimitReached(textContent.length);
        }
    }

    /**
     * Intercepts paste events for image uploads, HTML sanitization, and maxChars limit
     * @param {ClipboardEvent} e
     */
    _handlePaste(e) {
        if (this._runPluginHook('onPaste', this, e)) {
            return;
        }

        if (this.isReadOnly) {
            e.preventDefault();
            return;
        }

        const clipboard = e.clipboardData || window.clipboardData;
        if (!clipboard) return;

        // Handle pasted image files if onImageUpload hook is configured
        if (!this.isHtmlView && typeof this.options.onImageUpload === 'function' && clipboard.files && clipboard.files.length > 0) {
            const imageFile = Array.from(clipboard.files).find(f => f.type && f.type.startsWith('image/'));
            if (imageFile) {
                e.preventDefault();
                this._saveSelection();
                this._uploadAndInsertImage(imageFile);
                return;
            }
        }

        const pastedText = clipboard.getData('text/plain') || clipboard.getData('text') || '';
        const pastedHtml = clipboard.getData('text/html');

        if (this.options.maxChars !== Infinity) {
            const textContent = this.editor.innerText || this.editor.textContent;
            const selectedTextLength = window.getSelection().toString().length;
            const currentLength = textContent.length - selectedTextLength;

            if (currentLength + pastedText.length > this.options.maxChars) {
                e.preventDefault();
                const availableSpace = this.options.maxChars - currentLength;
                if (availableSpace > 0) {
                    const textToInsert = pastedText.substring(0, availableSpace);
                    document.execCommand('insertText', false, textToInsert);
                }
                this._handleInput();
                this._notifyLimitReached(this.options.maxChars);
                return;
            }
        }

        if (pastedHtml && !this.isHtmlView) {
            e.preventDefault();
            const safeHtml = this._sanitizeHtml(pastedHtml);
            if (safeHtml) {
                document.execCommand('insertHTML', false, safeHtml);
            } else if (pastedText) {
                document.execCommand('insertText', false, pastedText);
            }
            this._handleInput();
        }
    }

    /**
     * Evaluates if the editor is empty and updates the attribute only when state changes
     */
    _checkEmptyState() {
        const html = this.editor.innerHTML.trim();
        const isEmpty = html === '' || html === '<br>' || html === '<p><br></p>' || html === '<p></p>';

        if (isEmpty !== this._isEmpty) {
            this._isEmpty = isEmpty;
            if (isEmpty) {
                this.editor.setAttribute('data-empty', 'true');
            } else {
                this.editor.removeAttribute('data-empty');
            }
        }
    }

    /* --- TOOLTIPS --- */

    _buildLinkTooltip() {
        this.linkTooltip = document.createElement('div');
        this.linkTooltip.className = 'my-wysiwyg-link-tooltip';

        const editBtn = document.createElement('span');
        editBtn.innerHTML = '<svg viewBox="0 0 24 24" style="width:14px;height:14px;display:block;stroke:currentColor;fill:none;stroke-width:2;"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
        editBtn.title = this.i18n.editLink || 'Edit';
        editBtn.setAttribute('aria-label', editBtn.title);
        editBtn.addEventListener('click', (e) => {
            e.preventDefault();
            this._editActiveLink();
        });

        const removeBtn = document.createElement('span');
        removeBtn.className = 'remove-link';
        removeBtn.innerHTML = '<svg viewBox="0 0 24 24" style="width:14px;height:14px;display:block;stroke:currentColor;fill:none;stroke-width:2;"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path><line x1="12" y1="2" x2="12" y2="12"></line></svg>';
        removeBtn.title = this.i18n.removeLink || 'Unlink';
        removeBtn.setAttribute('aria-label', removeBtn.title);
        removeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            this._removeActiveLink();
        });

        this.linkTooltip.appendChild(editBtn);
        this.linkTooltip.appendChild(removeBtn);
    }

    _checkLinkInteraction() {
        if (this.isReadOnly || this.isHtmlView) {
            this._hideLinkTooltip();
            return;
        }
        const selection = window.getSelection();
        if (!selection.rangeCount) return;
        let node = selection.anchorNode;
        if (node && node.nodeType === 3) node = node.parentNode;
        const anchor = node ? node.closest('a') : null;

        if (anchor && this.editor.contains(anchor)) {
            this._showLinkTooltip(anchor);
        } else {
            this._hideLinkTooltip();
        }
    }

    _showLinkTooltip(anchorElement) {
        this.activeLinkNode = anchorElement;
        this.linkTooltip.classList.add('show');
        const containerRect = this.container.getBoundingClientRect();
        const anchorRect = anchorElement.getBoundingClientRect();
        let topPos = (anchorRect.top - containerRect.top) + this.editor.scrollTop - 40;
        let leftPos = anchorRect.left - containerRect.left;

        if (topPos < 0) topPos = (anchorRect.bottom - containerRect.top) + this.editor.scrollTop + 5;
        if (leftPos < 0) leftPos = 10;

        this.linkTooltip.style.top = `${topPos}px`;
        this.linkTooltip.style.left = `${leftPos}px`;
    }

    _hideLinkTooltip() {
        this.activeLinkNode = null;
        this.linkTooltip.classList.remove('show');
    }

    _editActiveLink() {
        if (!this.activeLinkNode || this.isReadOnly) return;
        const targetNode = this.activeLinkNode;
        this._openDialog('link', this.linkTooltip, {
            url: targetNode.getAttribute('href') || '',
            text: targetNode.textContent || '',
            newTab: targetNode.getAttribute('target') === '_blank',
            editingNode: targetNode
        });
        this._hideLinkTooltip();
    }

    _removeActiveLink() {
        if (!this.activeLinkNode || this.isReadOnly) return;
        const textNode = document.createTextNode(this.activeLinkNode.textContent);
        this.activeLinkNode.parentNode.replaceChild(textNode, this.activeLinkNode);
        this._hideLinkTooltip();
        this._handleInput();
    }

    /* --- SECURITY & EXECUTION --- */

    /**
     * Validates URLs against dangerous schemes including obfuscated control chars
     * @param {string} url
     * @returns {string|null}
     */
    _sanitizeUrl(url) {
        if (!url || typeof url !== 'string') return null;
        const trimmed = url.trim();
        if (!trimmed) return null;
        const normalized = trimmed.replace(/[\u0000-\u0020\u007F]+/g, '');
        if (/^(javascript|vbscript|data):/i.test(normalized)) return null;
        return trimmed;
    }

    /**
     * Sanitizes HTML strings using an inert <template> element
     * @param {string} html
     * @returns {string}
     */
    _sanitizeHtml(html) {
        if (!html || typeof html !== 'string') return '';

        const template = document.createElement('template');
        template.innerHTML = html;

        const blockedTags = new Set([
            'SCRIPT', 'STYLE', 'OBJECT', 'EMBED', 'APPLET', 'BASE',
            'LINK', 'META', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA',
            'SELECT', 'OPTION', 'SVG', 'MATH', 'NOSCRIPT'
        ]);
        const urlAttrs = new Set(['href', 'src', 'action', 'poster', 'cite', 'xlink:href', 'formaction']);

        const cleanNode = (root) => {
            const children = Array.from(root.childNodes);
            for (const node of children) {
                if (node.nodeType === 8) {
                    node.remove();
                    continue;
                }
                if (node.nodeType !== 1) continue;

                const tagName = node.tagName.toUpperCase();
                if (blockedTags.has(tagName)) {
                    node.remove();
                    continue;
                }

                const attrs = Array.from(node.attributes);
                for (const attr of attrs) {
                    const attrName = attr.name.toLowerCase();

                    if (attrName.startsWith('on') || attrName === 'srcdoc') {
                        node.removeAttribute(attr.name);
                        continue;
                    }

                    if (urlAttrs.has(attrName)) {
                        const safeVal = this._sanitizeUrl(attr.value);
                        if (!safeVal) {
                            node.removeAttribute(attr.name);
                        } else {
                            node.setAttribute(attr.name, safeVal);
                        }
                        continue;
                    }

                    if (attrName === 'style') {
                        const val = attr.value;
                        if (/(expression\s*\(|javascript:|vbscript:|-moz-binding|behavior\s*:|url\s*\()/i.test(val)) {
                            node.removeAttribute('style');
                        }
                    }
                }

                if (tagName === 'IFRAME') {
                    const src = node.getAttribute('src');
                    if (!src || !/^(https?:)?\/\//i.test(src)) {
                        node.remove();
                        continue;
                    }
                }

                if (tagName === 'A' && node.getAttribute('target') === '_blank') {
                    node.setAttribute('rel', 'noopener noreferrer');
                }

                cleanNode(node);
            }
        };

        cleanNode(template.content);
        return template.innerHTML;
    }

    _escapeHTML(str) {
        return str.replace(/[&<>'"]/g, tag => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
        }[tag] || tag));
    }

    _executeCommand(command, value = null, triggerEl = null) {
        if (this._runPluginHook('onCommand', this, command, value, triggerEl)) {
            return;
        }

        const pluginAction = this._pluginToolbarActions.get(command);
        if (pluginAction) {
            if (this.isReadOnly && !pluginAction.allowInReadOnly) return;
            if (this.isHtmlView && !pluginAction.allowInHtmlView) return;
            if (typeof pluginAction.onClick === 'function') {
                pluginAction.onClick(this, { value, button: triggerEl });
            }
            return;
        }

        if (command === 'fullscreen') {
            this.toggleFullscreen();
            return;
        }
        if (this.isReadOnly) return;
        if (this.isHtmlView && command !== 'html') return;

        switch (command) {
            case 'html':
                this._toggleHtmlView();
                break;
            case 'link':
                this._openDialog('link', triggerEl || this.toolbarButtons.get('link') || null);
                return;
            case 'image':
                this._openDialog('image', triggerEl || this.toolbarButtons.get('image') || null);
                return;
            case 'video':
                this._openDialog('video', triggerEl || this.toolbarButtons.get('video') || null);
                return;
            case 'heading':
                if (value) {
                    document.execCommand('formatBlock', false, `<${value}>`);
                }
                break;
            case 'blockquote': {
                const currentBlock = this._getCurrentBlockTag();
                document.execCommand('formatBlock', false, currentBlock === 'blockquote' ? '<p>' : '<blockquote>');
                break;
            }
            case 'hiliteColor':
                if (!document.execCommand('hiliteColor', false, value)) {
                    document.execCommand('backColor', false, value);
                }
                break;
            case 'code': {
                const selection = window.getSelection().toString();
                const safeCode = this._escapeHTML(selection || 'Code here...');
                const htmlToInsert = `<pre><code>${safeCode}</code></pre><br/>`;
                document.execCommand('insertHTML', false, htmlToInsert);
                break;
            }
            case 'hr':
                document.execCommand('insertHorizontalRule', false, null);
                break;
            case 'fontName':
            case 'fontSize':
            case 'foreColor':
                document.execCommand(command, false, value);
                break;
            case 'alignLeft': document.execCommand('justifyLeft', false, null); break;
            case 'alignCenter': document.execCommand('justifyCenter', false, null); break;
            case 'alignRight': document.execCommand('justifyRight', false, null); break;
            case 'alignJustify': document.execCommand('justifyFull', false, null); break;
            case 'ul': document.execCommand('insertUnorderedList', false, null); break;
            case 'ol': document.execCommand('insertOrderedList', false, null); break;
            default:
                document.execCommand(command, false, null);
        }

        this._handleInput();
        this._scheduleToolbarStateUpdate();

        if (!['heading', 'fontName', 'fontSize', 'foreColor', 'hiliteColor'].includes(command)) {
            this.editor.focus();
        }
    }

    _saveSelection() {
        if (window.getSelection && window.getSelection().rangeCount > 0) {
            const range = window.getSelection().getRangeAt(0);
            if (this.editor.contains(range.commonAncestorContainer)) {
                this.savedSelection = range;
            }
        }
    }

    _restoreSelection() {
        if (this.savedSelection && window.getSelection) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(this.savedSelection);
        } else {
            this.editor.focus();
        }
    }

    _toggleHtmlView() {
        this.isHtmlView = !this.isHtmlView;
        const htmlBtn = this.toolbarButtons.get('html');
        if (htmlBtn) {
            htmlBtn.classList.toggle('active', this.isHtmlView);
            htmlBtn.setAttribute('aria-pressed', this.isHtmlView ? 'true' : 'false');
        }
        if (this.isHtmlView) {
            this._closeDialog();
            this._hideLinkTooltip();
            if (this.emojiPicker) this.emojiPicker.classList.remove('show');
            this.editor.textContent = this.editor.innerHTML;
            this.editor.style.fontFamily = 'monospace';
            this.editor.style.whiteSpace = 'pre-wrap';
        } else {
            this.editor.innerHTML = this._sanitizeHtml(this.editor.textContent);
            this.editor.style.fontFamily = '';
            this.editor.style.whiteSpace = 'normal';
        }
        this._runPluginHook('onHtmlViewToggle', this, this.isHtmlView);
    }

    _handleInput() {
        const text = this.getText();
        const currentLength = text.length;
        const isLimitReached = this.options.maxChars !== Infinity && currentLength >= this.options.maxChars;

        if (isLimitReached !== this._limitReached) {
            this._limitReached = isLimitReached;
            this.statusbar.classList.toggle('limit-reached', isLimitReached);
            if (isLimitReached) {
                this._notifyLimitReached(currentLength);
            } else {
                this._limitEventDispatched = false;
            }
        }

        const wordCount = this._updateStatusCounts(currentLength, text);
        this._syncTextarea();
        this._checkEmptyState();

        const payload = {
            html: this.textarea.value,
            text,
            charCount: currentLength,
            wordCount
        };
        this._runPluginHook('onInput', this, payload);
        this._dispatchEvent('mywysiwyg:change', payload);
    }

    _notifyLimitReached(charCount) {
        if (this._limitEventDispatched) return;
        this._limitEventDispatched = true;
        this._dispatchEvent('mywysiwyg:limit', {
            charCount,
            maxChars: this.options.maxChars
        });
    }

    _syncTextarea() {
        if (this._runPluginHook('onBeforeSync', this)) {
            return;
        }
        this.textarea.value = this.isHtmlView ? this.editor.innerText : this.editor.innerHTML;
    }

    _countWords(text) {
        const trimmed = text.trim();
        return trimmed ? trimmed.split(/\s+/).length : 0;
    }

    _updateStatusCounts(length = null, text = null) {
        const rawText = text !== null ? text : this.getText();
        const currentLength = length !== null ? length : rawText.length;
        const limitText = this.options.maxChars === Infinity ? '∞' : this.options.maxChars;
        const wordCount = this._countWords(rawText);

        let status = `${currentLength} / ${limitText} ${this.i18n.chars || 'Chars'}`;
        if (this.options.showWordCount) {
            status += ` · ${wordCount} ${this.i18n.words || 'Words'}`;
        }
        this.charCounter.textContent = status;
        return wordCount;
    }

    _dispatchEvent(name, detail = {}) {
        this.textarea.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
    }

    _getIconForAction(action) {
        const svgs = {
            bold: '<svg viewBox="0 0 24 24"><path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"></path><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"></path></svg>',
            italic: '<svg viewBox="0 0 24 24"><line x1="19" y1="4" x2="10" y2="4"></line><line x1="14" y1="20" x2="5" y2="20"></line><line x1="15" y1="4" x2="9" y2="20"></line></svg>',
            underline: '<svg viewBox="0 0 24 24"><path d="M6 3v7a6 6 0 0 0 6 6 6 6 0 0 0 6-6V3"></path><line x1="4" y1="21" x2="20" y2="21"></line></svg>',
            strikeThrough: '<svg viewBox="0 0 24 24"><path d="M16 4H9a3 3 0 0 0-2.83 4"></path><path d="M14 12a4 4 0 0 1 0 8H6"></path><line x1="4" y1="12" x2="20" y2="12"></line></svg>',
            removeFormat: '<svg viewBox="0 0 24 24"><path d="M7 21h10"></path><path d="m5.5 13.5 6.5-7a2 2 0 0 1 2.83 0l3.67 3.67a2 2 0 0 1 0 2.83L11.5 20H7l-1.5-1.5a2 2 0 0 1 0-5z"></path></svg>',
            alignLeft: '<svg viewBox="0 0 24 24"><line x1="17" y1="10" x2="3" y2="10"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="14" x2="3" y2="14"></line><line x1="17" y1="18" x2="3" y2="18"></line></svg>',
            alignCenter: '<svg viewBox="0 0 24 24"><line x1="18" y1="10" x2="6" y2="10"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="14" x2="3" y2="14"></line><line x1="18" y1="18" x2="6" y2="18"></line></svg>',
            alignRight: '<svg viewBox="0 0 24 24"><line x1="21" y1="10" x2="7" y2="10"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="14" x2="3" y2="14"></line><line x1="21" y1="18" x2="7" y2="18"></line></svg>',
            alignJustify: '<svg viewBox="0 0 24 24"><line x1="21" y1="10" x2="3" y2="10"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="14" x2="3" y2="14"></line><line x1="21" y1="18" x2="3" y2="18"></line></svg>',
            ul: '<svg viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>',
            ol: '<svg viewBox="0 0 24 24"><line x1="10" y1="6" x2="21" y2="6"></line><line x1="10" y1="12" x2="21" y2="12"></line><line x1="10" y1="18" x2="21" y2="18"></line><path d="M4 6h1v4"></path><path d="M4 10h2"></path><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"></path></svg>',
            blockquote: '<svg viewBox="0 0 24 24"><path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"></path><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"></path></svg>',
            link: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>',
            image: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>',
            video: '<svg viewBox="0 0 24 24"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg>',
            emoji: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>',
            code: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><polyline points="10 13 8 15 10 17"></polyline><polyline points="14 13 16 15 14 17"></polyline></svg>',
            hr: '<svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"></line></svg>',
            undo: '<svg viewBox="0 0 24 24"><polyline points="9 14 4 9 9 4"></polyline><path d="M20 20v-7a4 4 0 0 0-4-4H4"></path></svg>',
            redo: '<svg viewBox="0 0 24 24"><polyline points="15 14 20 9 15 4"></polyline><path d="M4 20v-7a4 4 0 0 1 4-4h12"></path></svg>',
            fullscreen: '<svg viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>',
            html: '<svg viewBox="0 0 24 24"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>'
        };
        return svgs[action] || action;
    }

    /**
     * Programmatically sets the sanitized HTML content of the editor
     * @param {string} html
     */
    setHtml(html) {
        const nextHtml = this._pipePluginHook('onBeforeSetHtml', html);
        this.editor.innerHTML = this._sanitizeHtml(nextHtml);
        this._handleInput();
        this._runPluginHook('onAfterSetHtml', this, this.editor.innerHTML);
    }

    /**
     * Returns the current sanitized HTML content
     * @returns {string}
     */
    getHtml() {
        const currentHtml = this._sanitizeHtml(this.isHtmlView ? this.editor.textContent : this.editor.innerHTML);
        return this._pipePluginHook('onBeforeGetHtml', currentHtml);
    }

    /**
     * Returns the current plain text content
     * @returns {string}
     */
    getText() {
        return this.editor.innerText || this.editor.textContent || '';
    }

    /**
     * Cleanly tears down the editor instance, attached plugins, and global listeners
     */
    destroy() {
        const pluginEntries = Array.from(this._plugins.values()).reverse();
        pluginEntries.forEach(entry => {
            if (typeof entry.api.onDestroy === 'function') {
                try {
                    entry.api.onDestroy(this);
                } catch (err) {
                    console.error(`MyWysiwyg: Plugin "${entry.name}" threw during onDestroy.`, err);
                }
            }
        });
        this._plugins.clear();
        this._pluginToolbarActions.clear();

        if (this._stateRafId !== null) {
            cancelAnimationFrame(this._stateRafId);
            this._stateRafId = null;
        }
        document.removeEventListener('click', this._boundDocClick);
        document.removeEventListener('selectionchange', this._boundSelectionChange);
        if (this.container && this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
        this.textarea.classList.remove('my-wysiwyg-hidden');
    }
}