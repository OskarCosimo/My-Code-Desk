# Code Workspace Plugin (`codeWorkspace`)

A zero-dependency plugin for **My-WYSIWYG** that adds a split code workspace view directly inside the editor container. It combines a collapsible, resizable file explorer with a tabbed code editor, synchronized line numbers, optional single-pass syntax highlighting, status badges, and one-click clipboard copy.

## ✨ Features

* **Split Explorer & Editor Layout:** Resizable left file tree sidebar with collapsible folders and extension-colored file icons.
* **Created / Modified Status Tracking:** Displays `A` (Created, green) and `M` (Modified, amber) badges in the tree, matching tab indicators, and status bar metadata.
* **Tabbed Navigation & Breadcrumbs:** Open multiple files simultaneously, switch tabs, close individual tabs, and read nested paths in the breadcrumb bar.
* **Editable & Copyable Code Surface:** Native `<textarea>` editing keeps selection, copy/paste, undo/redo, and `Ctrl/Cmd + A` fully reliable while offering synchronized line numbers and active-line highlighting.
* **Optional Lightweight Syntax Highlighting:** Zero-dependency single-pass highlighter for JavaScript, TypeScript, PHP, HTML, XML, CSS, SCSS, JSON, SQL, Python, Shell, and PowerShell.
* **Inline File Management:** Create new files via an inline sidebar input (no `prompt()`) and remove files directly from the tree.
* **Streaming Friendly API:** Append incoming chunks in real time using `appendToFile()` while keeping the latest lines scrolled into view.
* **Keyboard Friendly:** `Tab` / `Shift + Tab` indentation (single-line and multi-line), smart auto-indent on `Enter`, and `Ctrl/Cmd + S` save event dispatch.
* **Theme & Fullscreen Ready:** Automatically follows `light`, `dark`, and `auto` themes via `--my-wysiwyg-*` CSS variables and expands cleanly in fullscreen mode.

## 🚀 Installation

Load the plugin stylesheet and script **after** the core `My-WYSIWYG` files. Adjust paths to match your project structure (e.g. `plugins/code_workspace/`).

### Development (Unminified)
```html
<head>
    <link rel="stylesheet" href="my_wysiwyg.css">
    <link rel="stylesheet" href="plugins/code_workspace/code_workspace.css">
</head>
<body>
    <textarea id="editor" name="content"></textarea>

    <script src="my_wysiwyg_i18n.js"></script>
    <script src="my_wysiwyg.js"></script>
    <script src="plugins/code_workspace/code_workspace.js"></script>
</body>
```

### Production (Minified)
```html
<head>
    <link rel="stylesheet" href="dist/my_wysiwyg.min.css">
    <link rel="stylesheet" href="dist/plugins/code_workspace/code_workspace.min.css">
</head>
<body>
    <textarea id="editor" name="content"></textarea>

    <script src="dist/my_wysiwyg_i18n.min.js"></script>
    <script src="dist/my_wysiwyg.min.js"></script>
    <script src="dist/plugins/code_workspace/code_workspace.min.js"></script>
</body>
```

When loaded after `my_wysiwyg.js`, the plugin automatically registers itself globally under the name `'codeWorkspace'`.

## 🛠️ Usage & Initialization

### Registered Plugin Name

```javascript
const editor = new MyWysiwyg('#editor', {
    lang: 'en',
    theme: 'dark',
    plugins: ['codeWorkspace']
});
```

### Passing Options

```javascript
const editor = new MyWysiwyg('#editor', {
    lang: 'it',
    theme: 'dark',
    plugins: [
        ['codeWorkspace', {
            autoOpen: true,
            sidebarWidth: 240,
            tabSize: 4,
            syntaxHighlight: true,
            allowCreateFile: true,
            allowDeleteFile: true,
            files: [
                {
                    path: 'src/app.js',
                    content: 'console.log("Ready");\n',
                    status: 'created'
                },
                {
                    path: 'src/styles.css',
                    content: 'body {\n    margin: 0;\n}\n',
                    status: 'modified'
                }
            ]
        }]
    ]
});
```

### Runtime Installation

```javascript
const editor = new MyWysiwyg('#editor');
const workspace = editor.use(MyWysiwygCodeWorkspace, { autoOpen: false });
workspace.open([
    { path: 'index.html', content: '<h1>Hello</h1>\n', status: 'created' }
]);
```

## ⚙️ Configuration Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `autoOpen` | `boolean` | `false` | Opens the split workspace automatically on editor initialization. |
| `showToolbarButton` | `boolean` | `true` | Injects the workspace toggle button into the core toolbar. |
| `toolbarPosition` | `string` | `'code'` | Toolbar action name to insert the button after (falls back to `'end'`). |
| `sidebarWidth` | `number` | `220` | Initial width of the Explorer sidebar in pixels. |
| `minSidebarWidth` | `number` | `150` | Minimum allowed width when dragging the splitter. |
| `maxSidebarWidth` | `number` | `420` | Maximum allowed width when dragging the splitter. |
| `tabSize` | `number` | `4` | Indentation width in spaces for `Tab` and rendered code. |
| `syntaxHighlight` | `boolean` | `true` | Enables the lightweight syntax highlighting overlay. |
| `syncToTextarea` | `boolean` | `false` | When `true` and open, serializes `{ activeFile, files }` as JSON into the target `<textarea>`. |
| `allowCreateFile` | `boolean` | `true` | Shows the inline **New File** button and input in the Explorer header. |
| `allowDeleteFile` | `boolean` | `true` | Shows the hover delete button on each file entry in the Explorer. |
| `files` | `array` | `[]` | Initial list of file objects: `{ path, content?, status?, language? }`. |

### File Object Format

```javascript
{
    path: 'src/utils/helper.js', // Normalized forward-slash path
    content: 'export const ok = true;\n',
    status: 'created',           // 'created' | 'modified' | 'unchanged'
    language: 'JavaScript'       // Optional; auto-detected from extension if omitted
}
```

Status aliases accepted automatically: `'new'` / `'added'` → `'created'`, `'updated'` / `'edited'` → `'modified'`.

## 🔌 Public API

Retrieve the plugin instance with `editor.getPlugin('codeWorkspace')`:

```javascript
const ws = editor.getPlugin('codeWorkspace');

// View control
ws.open();                  // Open workspace (optionally pass files, activePath)
ws.close();                 // Return to rich-text editor
ws.toggle();                // Toggle workspace view
ws.isOpen();                // Boolean state
ws.toggleSidebar();         // Toggle Explorer column (or pass true/false)

// File operations
ws.setFiles(files, 'src/app.js');
ws.addFile('src/new.js', '// new file\n', 'created', true);
ws.updateFile('src/app.js', 'console.log("updated");\n', 'modified');
ws.appendToFile('src/stream.js', 'const step = 1;\n', true);
ws.selectFile('src/app.js');
ws.removeFile('src/new.js');

// Read & clipboard
const active = ws.getActiveFile();
const single = ws.getFile('src/app.js');
const all = ws.getFiles();
await ws.copyActiveFile();  // Copies active file content to clipboard
```

## 📡 Custom Events

All events bubble and are dispatched on the editor's original `<textarea>`:

| Event | `event.detail` | Trigger |
| :--- | :--- | :--- |
| `mywysiwyg:workspace-open` | `{ files, activeFile }` | Workspace view opens. |
| `mywysiwyg:workspace-close` | `{ files }` | Workspace view closes. |
| `mywysiwyg:workspace-file-select` | `{ file }` | A file tab or tree item is activated. |
| `mywysiwyg:workspace-file-create` | `{ file }` | A new file is added via API or inline input. |
| `mywysiwyg:workspace-file-change` | `{ file }` | File content changes via typing, `addFile` (existing), `updateFile`, or `appendToFile`. |
| `mywysiwyg:workspace-file-delete` | `{ path }` | A file is removed from the workspace. |
| `mywysiwyg:workspace-file-save` | `{ file }` | User presses `Ctrl/Cmd + S` inside the code area. |
| `mywysiwyg:workspace-copy` | `{ path, content, success }` | `copyActiveFile()` completes. |

```javascript
const textarea = document.querySelector('#editor');

textarea.addEventListener('mywysiwyg:workspace-file-save', (e) => {
    console.log('Save requested:', e.detail.file.path);
});
```

## ⌨️ Code Area Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Tab` | Insert indentation spaces (or indent selected lines) |
| `Shift + Tab` | Outdent current or selected lines |
| `Enter` | Keep current indentation (adds one extra level after `{`, `[`, `(`) |
| `Ctrl/Cmd + S` | Emit `mywysiwyg:workspace-file-save` |
| `Esc` | Cancel the inline New File input (or exit Fullscreen) |

## 🌐 Supported Languages & Icons

Auto-detected from file extension:

* **JavaScript:** `.js`, `.mjs`, `.cjs`, `.jsx`
* **TypeScript:** `.ts`, `.tsx`
* **PHP:** `.php`, `.phtml`
* **Markup:** `.html`, `.htm`, `.xml`, `.svg`
* **Styles:** `.css`, `.scss`, `.sass`
* **Data / Config:** `.json`, `.yml`, `.yaml`
* **Documentation:** `.md`, `.markdown`, `.txt`, `.log`
* **Backend / Scripting:** `.sql`, `.py`, `.ps1`, `.psm1`, `.sh`, `.bash`, `.zsh`

## 🌍 Internationalization (i18n)

The plugin uses the following keys from `MyWysiwygI18n` (with built-in English fallbacks):

`codeWorkspace`, `explorer`, `files`, `copyCode`, `copied`, `newFile`, `deleteFile`, `fileNamePlaceholder`, `noFiles`, `line`, `col`, `statusCreated`, `statusModified`, `closeWorkspace`.

## 📄 License

This plugin is licensed under the MIT License.
