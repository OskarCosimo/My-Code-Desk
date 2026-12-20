# My-WYSIWYG
A lightweight, modern, and zero-dependency Vanilla JavaScript WYSIWYG (What You See Is What You Get) text editor.

Designed to seamlessly replace standard HTML `<textarea>` elements, **My-WYSIWYG** delivers a rich editing experience with an extensible plugin architecture, active toolbar state tracking, inline popover dialogs, keyboard shortcuts, drag-and-drop image upload hooks, light/dark/auto themes, full ARIA accessibility, and multi-layer XSS sanitization.

## ✨ Features

* **Zero Dependencies:** No jQuery, no FontAwesome, no heavy frameworks. Pure Vanilla JS and CSS.
* **Extensible Plugin System:** Load plugins at initialization (`plugins` / `pluginOptions`) or dynamically at runtime via `editor.use()`, with global registration, custom toolbar actions, fallback i18n merging, and lifecycle hooks.
* **Light / Dark / Auto Themes:** Built-in theme switching (`'light'`, `'dark'`, `'auto'`) with `prefers-color-scheme` support.
* **Active Toolbar State Sync:** Automatically highlights active formatting buttons (`bold`, `italic`, `underline`, `strikeThrough`, `ul`, `ol`, `blockquote`, alignments) and syncs dropdowns (`heading`, `fontName`, `fontSize`) with the current cursor selection.
* **Rich Block & Inline Formatting:** Includes Headings (`H1`–`H4`), Blockquote, Strikethrough, Highlight Color, Clear Formatting, Lists (with `Tab`/`Shift+Tab` indent/outdent), Code Blocks, and Horizontal Rules.
* **Inline Popover Dialogs (No `prompt()`):** Theme-aware inline popovers for inserting/editing links (`URL`, `Text`, `Open in new tab`), images (`URL`, `Alt text`, optional file upload), and videos (automatic YouTube/Vimeo watch-URL-to-embed conversion).
* **Drag & Drop + Clipboard Image Uploads:** Optional `onImageUpload` async hook to upload pasted or dropped images directly to your backend.
* **Keyboard Shortcuts:** `Ctrl/Cmd + B` (Bold), `Ctrl/Cmd + I` (Italic), `Ctrl/Cmd + U` (Underline), `Ctrl/Cmd + K` (Link), `Tab`/`Shift+Tab` inside lists, and `Esc` to close popovers or exit fullscreen.
* **Fullscreen & Read-Only Modes:** Toggle distraction-free fullscreen editing or lock the editor into read-only mode at runtime.
* **Word & Character Counter + Hard Limits:** Live character and word counts in the status bar with strict `keydown` and `paste` limit enforcement.
* **Lazy-Loaded Categorized Emoji Picker:** Hundreds of categorized emojis rendered lazily on first open via single-listener event delegation.
* **Frontend Security:** Inert `<template>` DOM sanitizer stripping dangerous tags (`<script>`, `<object>`, `<embed>`, `<style>`, untrusted `<iframe>`), `on*` handlers, unsafe CSS values, and obfuscated `javascript:`/`vbscript:`/`data:` URIs. Automatically adds `rel="noopener noreferrer"` on `target="_blank"` links.
* **Accessibility (ARIA):** Semantic `role="toolbar"`, `role="textbox"`, `role="dialog"`, `aria-pressed`, and keyboard navigation support.
* **i18n Ready (20 Languages) & Minified Assets:** Ships with 20 built-in translations and a zero-dependency PowerShell minifier (`minify.ps1`) for production `.min.js` / `.min.css` bundles.

## 🚀 Installation

Include the CSS and JS files in your HTML document.

### Development (Unminified)
```html
<head>
    <link rel="stylesheet" href="my_wysiwyg.css">
</head>
<body>
    <textarea id="editor" name="content" placeholder="Type your text here..."></textarea>

    <script src="my_wysiwyg_i18n.js"></script>
    <script src="my_wysiwyg.js"></script>
</body>
```

### Production (Minified)
```html
<head>
    <link rel="stylesheet" href="dist/my_wysiwyg.min.css">
</head>
<body>
    <textarea id="editor" name="content" placeholder="Type your text here..."></textarea>

    <script src="dist/my_wysiwyg_i18n.min.js"></script>
    <script src="dist/my_wysiwyg.min.js"></script>
</body>
```

## 🛠️ Usage & Initialization

Initialize the editor by targeting your `<textarea>` selector and passing an optional configuration object.

### Basic Example

```javascript
document.addEventListener('DOMContentLoaded', () => {
    // Initializes with default English settings, light theme, and full toolbar
    const editor = new MyWysiwyg('#editor');
});
```

### Advanced Configuration Example

```javascript
document.addEventListener('DOMContentLoaded', () => {
    const editor = new MyWysiwyg('#editor', {
        lang: 'it',                  // Use Italian dictionary
        theme: 'auto',               // 'light' | 'dark' | 'auto'
        maxChars: 1000,              // Hard limit of 1000 characters
        minHeight: '200px',          // Starting height
        maxHeight: '600px',          // Max height before scrollbars appear
        showWordCount: true,         // Show word count in status bar
        readOnly: false,             // Start in editable mode
        placeholder: 'Scrivi...',    // Overrides the HTML attribute
        // Load plugins (registered name, [plugin, options] tuple, object, class, or factory)
        plugins: [
            ['codeWorkspace', { autoOpen: false, syntaxHighlight: true }]
        ],
        // Alternative map of plugin options keyed by plugin name
        pluginOptions: {
            codeWorkspace: { sidebarWidth: 240 }
        },
        // Optional async hook for drag-and-drop / paste / dialog image uploads
        onImageUpload: async (file) => {
            const formData = new FormData();
            formData.append('image', file);
            const res = await fetch('/upload.php', { method: 'POST', body: formData });
            const data = await res.json();
            return data.url; // Return the hosted image URL
        },
        // Customize the toolbar layout. Use '|' for visual separators.
        toolbar: [
            'heading', 'fontName', 'fontSize', 'foreColor', 'hiliteColor', '|',
            'bold', 'italic', 'underline', 'strikeThrough', 'removeFormat', '|',
            'alignLeft', 'alignCenter', 'alignRight', 'alignJustify', '|',
            'ul', 'ol', 'blockquote', '|',
            'link', 'image', 'video', 'emoji', '|',
            'code', 'hr', '|',
            'undo', 'redo', '|',
            'fullscreen', 'html'
        ]
    });
});
```

## ⚙️ Configuration Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `lang` | `string` | `'en'` | Language key matching the `MyWysiwygI18n` dictionary (20 locales supported). |
| `theme` | `string` | `'light'` | Editor color theme: `'light'`, `'dark'`, or `'auto'` (follows OS preference). |
| `maxChars` | `number` | `Infinity` | Strict character limit. Blocks typing and truncates pasted text. |
| `minHeight` | `string` | `'150px'` | Minimum CSS height of the editable area. |
| `maxHeight` | `string` | `'400px'` | Maximum CSS height before internal scrolling activates. |
| `placeholder` | `string` | *(Native attr)* | Placeholder text. Defaults to the `<textarea>`'s native attribute. |
| `showWordCount` | `boolean` | `true` | Displays live word count next to the character counter. |
| `readOnly` | `boolean` | `false` | Locks the editor and disables formatting controls. |
| `onImageUpload` | `function\|null` | `null` | Async callback `(file) => Promise<string>` returning an image URL for uploaded/dropped/pasted images. |
| `plugins` | `array` | `[]` | Array of plugin names, objects, classes, factory functions, or `[plugin, options]` tuples. |
| `pluginOptions` | `object` | `{}` | Key-value map of per-plugin options keyed by plugin `name`. |
| `toolbar` | `array` | *(Full array)* | Array of strings defining active toolbar items. **See Toolbar Options below.** |
| `emojis` | `object` | *(5 categories)* | Key-value object mapping category names to arrays of emoji strings. |

### 🧰 Toolbar Options

| Category | Available Values |
| :--- | :--- |
| **Blocks & Headings** | `'heading'` (Paragraph, H1–H4, Quote), `'blockquote'` |
| **Fonts & Colors** | `'fontName'`, `'fontSize'`, `'foreColor'`, `'hiliteColor'` |
| **Text Style** | `'bold'`, `'italic'`, `'underline'`, `'strikeThrough'`, `'removeFormat'` |
| **Alignment** | `'alignLeft'`, `'alignCenter'`, `'alignRight'`, `'alignJustify'` |
| **Lists** | `'ul'` (Unordered), `'ol'` (Ordered) |
| **Inserts** | `'link'`, `'image'`, `'video'` (auto-converts YouTube/Vimeo links), `'emoji'`, `'code'`, `'hr'` |
| **Actions & Views** | `'undo'`, `'redo'`, `'fullscreen'`, `'html'` (Source Code) |
| **UI Elements** | <code>'&#124;'</code> (Vertical visual separator) |

### ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/Cmd + B` | Bold |
| `Ctrl/Cmd + I` | Italic |
| `Ctrl/Cmd + U` | Underline |
| `Ctrl/Cmd + K` | Open Insert Link popover |
| `Tab` / `Shift + Tab` | Indent / Outdent list item (when cursor is inside `<ul>` or `<ol>`) |
| `Esc` | Close open popover / emoji picker / tooltip, or exit Fullscreen |

## 🧩 Plugin System

**My-WYSIWYG** includes a lightweight plugin architecture so you can extend the editor with custom panels, toolbar buttons, commands, and integrations without modifying the core file.

### Official Plugins

* **Code Workspace (`codeWorkspace`)** — Split view with collapsible file explorer, extension-colored file icons, status badges (`Created` / `Modified`), tabbed editor, breadcrumbs, synchronized line numbers, optional syntax highlighting, and quick copy support. See [`plugins/code_workspace/README.md`](plugins/code_workspace/README.md).

### Static Registry API

```javascript
// Register a reusable plugin globally by name
MyWysiwyg.registerPlugin('myPlugin', MyPlugin);

// List globally registered plugin names
const names = MyWysiwyg.getRegisteredPlugins();

// Remove a plugin from the global registry
MyWysiwyg.unregisterPlugin('myPlugin');
```

### Instance Plugin API

```javascript
// Install a plugin at runtime
const instance = editor.use(MyPlugin, { optionA: true });

// Check or retrieve an attached plugin
if (editor.hasPlugin('myPlugin')) {
    const plugin = editor.getPlugin('myPlugin');
}

// Merge fallback i18n keys without overriding existing MyWysiwygI18n entries
editor.registerI18n({
    en: { myAction: 'My Action' },
    it: { myAction: 'Mia Azione' }
});

// Add a custom button dynamically ('start', 'end', or existing action name to insert after)
editor.addToolbarButton('myAction', {
    title: 'My Action',
    toggle: true,
    allowInReadOnly: false,
    allowInHtmlView: false,
    icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle></svg>',
    onClick: (editorInstance, ctx) => {
        editorInstance.updateToolbarButtonState('myAction', true);
    }
}, 'end');

// Emit a custom event from a plugin (bubbles on the target <textarea>)
editor.emit('mywysiwyg:custom-event', { ok: true });
```

### Creating a Custom Plugin

A plugin can be defined as a plain object, a factory function `(editor, options) => pluginObject`, or a class implementing `name` and optional lifecycle hooks:

```javascript
class TimestampPlugin {
    constructor(editor, options = {}) {
        this.name = 'timestamp';
        this.editor = editor;
        this.options = options;

        this.i18n = {
            en: { insertTimestamp: 'Insert Timestamp' },
            it: { insertTimestamp: 'Inserisci Data/Ora' }
        };

        this.toolbarActions = {
            insertTimestamp: {
                title: 'Insert Timestamp',
                icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 15"></polyline></svg>',
                onClick: (ed) => {
                    ed.editor.focus();
                    document.execCommand('insertText', false, new Date().toLocaleString());
                    ed._handleInput();
                }
            }
        };
    }

    init(editor) {
        editor.addToolbarButton('insertTimestamp', this.toolbarActions.insertTimestamp, 'hr');
    }

    onDestroy() {
        // Clean up any DOM nodes, timers, or event listeners
    }
}

MyWysiwyg.registerPlugin('timestamp', TimestampPlugin);
```

### Supported Lifecycle Hooks

| Hook | Arguments | Notes |
| :--- | :--- | :--- |
| `init` | `(editor, options)` | Called once after the editor DOM is built and initialized. |
| `onReady` | `(editor)` | Called immediately before `mywysiwyg:ready` is dispatched. |
| `onInput` | `(editor, payload)` | Called on every content update (`{ html, text, charCount, wordCount }`). |
| `onCommand` | `(editor, command, value, triggerEl)` | Return `true` to cancel default command handling. |
| `onThemeChange` | `(editor, theme)` | Called when `setTheme()` updates the theme. |
| `onReadOnlyChange` | `(editor, isReadOnly)` | Called when `setReadOnly()` updates the lock state. |
| `onHtmlViewToggle` | `(editor, isHtmlView)` | Called when switching between rich-text and HTML source view. |
| `onFullscreenToggle` | `(editor, isFullscreen)` | Called when toggling fullscreen mode. |
| `onSelectionChange` | `(editor)` | Called when selection changes inside the editor. |
| `onBeforeSetHtml` | `(editor, html)` | Pipeline hook: return a transformed HTML string. |
| `onAfterSetHtml` | `(editor, html)` | Called after `setHtml()` applies sanitized HTML. |
| `onBeforeGetHtml` | `(editor, html)` | Pipeline hook: return a transformed HTML string. |
| `onBeforeSync` | `(editor)` | Return `true` to handle syncing `editor.textarea.value` yourself. |
| `onKeydown` | `(editor, event)` | Return `true` to stop default keydown handling. |
| `onPaste` | `(editor, event)` | Return `true` to stop default paste handling. |
| `onDestroy` | `(editor)` | Called in reverse registration order during `editor.destroy()`. |

## 🔌 Developer API & Events

### Methods

```javascript
const editor = new MyWysiwyg('#editor');

// Set sanitized HTML content programmatically (updates counters & textarea)
editor.setHtml('<p>New <b>sanitized</b> content!</p>');
editor.setHtml(''); // Clear editor

// Retrieve sanitized HTML or plain text
const html = editor.getHtml();
const text = editor.getText();

// Change theme at runtime ('light' | 'dark' | 'auto')
editor.setTheme('dark');

// Toggle or force fullscreen mode
editor.toggleFullscreen();      // Toggle
editor.toggleFullscreen(false); // Exit fullscreen

// Toggle read-only mode
editor.setReadOnly(true);

// Tear down the editor, attached plugins, global listeners, and restore original <textarea>
editor.destroy();
```

### Custom Events

All custom events bubble and are dispatched directly on the target `<textarea>`:

```javascript
const textarea = document.querySelector('#editor');

textarea.addEventListener('mywysiwyg:ready', (e) => {
    console.log('Editor ready:', e.detail.instance);
});

textarea.addEventListener('mywysiwyg:change', (e) => {
    console.log('HTML:', e.detail.html);
    console.log('Chars:', e.detail.charCount, 'Words:', e.detail.wordCount);
});

textarea.addEventListener('mywysiwyg:limit', (e) => {
    console.warn(`Limit reached (${e.detail.charCount}/${e.detail.maxChars})`);
});

textarea.addEventListener('mywysiwyg:plugin-added', (e) => {
    console.log('Plugin attached:', e.detail.name, e.detail.plugin);
});
```

### Retrieving Data for Form Submissions

The original `<textarea>` is continuously kept in sync, so standard form submissions and value lookups work out of the box:

```javascript
const finalHtmlToSubmit = document.querySelector('#editor').value;
```

## 📦 Minification (PowerShell)

A zero-dependency PowerShell build script (`minify.ps1`) is included to minify both core files and plugins (compatible with Windows PowerShell 5.1 and PowerShell 7+):

```powershell
# Minify root files and plugins/ into dist/
powershell -ExecutionPolicy Bypass -File .\minify.ps1

# Optional parameters
powershell -ExecutionPolicy Bypass -File .\minify.ps1 -SourceDir "." -OutDir "dist" -IncludePlugins $true
```

Generated bundles are written as UTF-8 without BOM preserving the directory structure (e.g., `dist/my_wysiwyg.min.js`, `dist/my_wysiwyg.min.css`, `dist/plugins/...`).

## 🛡️ Security Guidelines (Crucial)

**My-WYSIWYG** implements strict client-side safeguards (inert `<template>` sanitization, attribute/handler stripping, CSS expression filtering, URI scheme blocking, `rel="noopener noreferrer"` enforcement, and clipboard HTML sanitization).

However, **client-side security is never enough**. A malicious user can bypass the frontend entirely and send forged POST requests directly to your server.

### Backend Sanitization (PHP Example)

You **must** sanitize incoming HTML on your server before storing or rendering it. We strongly recommend **[HTML Purifier](http://htmlpurifier.org/)**:

```php
require_once '/path/to/HTMLPurifier.auto.php';

$config = HTMLPurifier_Config::createDefault();
$config->set('Core.Encoding', 'UTF-8');

// Strictly whitelist allowed tags and attributes
$config->set('HTML.Allowed', 'p[style|align],h1,h2,h3,h4,blockquote,b,strong,i,em,u,s,strike,a[href|title|target|rel],ul,ol,li,br,span[style],pre,code,hr,img[src|alt|width|height|style],iframe[width|height|src|frameborder|allowfullscreen],font[face|size|color]');

// Allow IFrames ONLY from trusted video providers
$config->set('HTML.SafeIframe', true);
$config->set('URI.SafeIframeRegexp', '%^(https?:)?//(www\.youtube(?:-nocookie)?\.com/embed/|player\.vimeo\.com/video/)%');

// Enforce safe URL schemes
$config->set('URI.AllowedSchemes', array('http' => true, 'https' => true, 'mailto' => true));

$purifier = new HTMLPurifier($config);
$safe_html = $purifier->purify($_POST['content']);
```

## 🌍 Supported Languages (i18n)

Built-in translations for **20 languages**:

| Code | Language | Code | Language |
| :--- | :--- | :--- | :--- |
| `en` | English | `hi` | Hindi |
| `it` | Italian | `ko` | Korean |
| `es` | Spanish | `tr` | Turkish |
| `fr` | French | `nl` | Dutch |
| `de` | German | `pl` | Polish |
| `pt` | Portuguese | `id` | Indonesian |
| `ru` | Russian | `vi` | Vietnamese |
| `zh` | Chinese (Simplified) | `th` | Thai |
| `ja` | Japanese | `el` | Greek |
| `ar` | Arabic | `bn` | Bengali |

To add another language, extend the `MyWysiwygI18n` object in `my_wysiwyg_i18n.js`:

```javascript
MyWysiwygI18n.sv = {
    heading: 'Rubrik',
    paragraph: 'Stycke',
    bold: 'Fet',
    italic: 'Kursiv',
    // ... translate remaining keys
};
```

## 📄 License

This project is licensed under the MIT License.
