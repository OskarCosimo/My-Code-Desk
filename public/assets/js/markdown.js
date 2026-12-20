// public/assets/js/markdown.js

const LANG_EXT_MAP = {
    php: 'php',
    phtml: 'php',
    java: 'java',
    javascript: 'js',
    js: 'js',
    mjs: 'mjs',
    cjs: 'cjs',
    typescript: 'ts',
    ts: 'ts',
    tsx: 'tsx',
    jsx: 'jsx',
    css: 'css',
    scss: 'scss',
    sass: 'sass',
    less: 'less',
    html: 'html',
    htm: 'html',
    xml: 'xml',
    svg: 'svg',
    sql: 'sql',
    json: 'json',
    yaml: 'yml',
    yml: 'yml',
    bash: 'sh',
    sh: 'sh',
    shell: 'sh',
    zsh: 'zsh',
    powershell: 'ps1',
    ps1: 'ps1',
    psm1: 'psm1',
    python: 'py',
    py: 'py',
    go: 'go',
    rust: 'rs',
    rs: 'rs',
    c: 'c',
    cpp: 'cpp',
    csharp: 'cs',
    cs: 'cs',
    kotlin: 'kt',
    swift: 'swift',
    markdown: 'md',
    md: 'md',
    diff: 'diff',
    ini: 'ini',
    toml: 'toml',
    txt: 'txt',
};

const KNOWN_BARE_FILENAMES = new Set([
    'dockerfile',
    'makefile',
    'gemfile',
    'procfile',
    'vagrantfile',
    '.htaccess',
    '.gitignore',
    '.env',
    '.editorconfig',
]);

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function normalizeCandidatePath(rawCandidate) {
    if (!rawCandidate) {
        return '';
    }

    let cleaned = String(rawCandidate)
        .trim()
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/\\/g, '/')
        .replace(/^\.\//, '')
        .replace(/^\/+/, '');

    // Strip optional trailing "file:" or "path:" prefixes and punctuation.
    cleaned = cleaned.replace(/^(?:file|path|filename)\s*:\s*/i, '');
    cleaned = cleaned.replace(/[:;,]$/, '').trim();

    if (!cleaned || cleaned.length > 180) {
        return '';
    }

    // Disallow whitespace and characters that indicate code rather than a file path.
    if (/[\s()<>{}|"'`*?&=]/.test(cleaned)) {
        return '';
    }

    // Reject path traversal segments.
    if (cleaned.split('/').some((seg) => seg === '..' || seg === '')) {
        return '';
    }

    // Reject URLs.
    if (/^https?:\/\//i.test(cleaned)) {
        return '';
    }

    const baseName = cleaned.split('/').pop() || '';
    const lowerBase = baseName.toLowerCase();
    if (KNOWN_BARE_FILENAMES.has(lowerBase)) {
        return cleaned;
    }

    // Require a reasonable extension (e.g., foo.php, app/style.css, schema.sqlite.sql).
    const extMatch = baseName.match(/\.([a-zA-Z0-9]{1,12})$/);
    if (!extMatch) {
        return '';
    }

    // Avoid matching pure numbers like "1.2" or generic ellipses.
    if (/^\d+\.\d+$/.test(baseName)) {
        return '';
    }

    return cleaned;
}

function parseFenceInfo(infoString) {
    const raw = String(infoString || '').trim();
    if (!raw) {
        return { lang: '', fileHint: '' };
    }

    let lang = '';
    let fileHint = '';

    // Support title="..." or filename="..." attributes in the fence info line.
    const attrMatch = raw.match(/(?:title|filename|file|path)\s*=\s*["']([^"']+)["']/i);
    if (attrMatch) {
        fileHint = normalizeCandidatePath(attrMatch[1]);
    }

    const tokens = raw.split(/\s+/).filter(Boolean);
    const first = tokens[0] || '';

    // Support "lang:path/to/file.ext" syntax.
    const colonIdx = first.indexOf(':');
    if (colonIdx > 0) {
        const left = first.slice(0, colonIdx).toLowerCase();
        const right = normalizeCandidatePath(first.slice(colonIdx + 1));
        if (/^[a-z0-9_+#.-]+$/i.test(left)) {
            lang = left;
        }
        if (!fileHint && right) {
            fileHint = right;
        }
    } else if (/^[a-zA-Z0-9_+#.-]+$/.test(first)) {
        lang = first.toLowerCase();
        if (!fileHint && (first.includes('/') || normalizeCandidatePath(first))) {
            const possiblePath = normalizeCandidatePath(first);
            if (possiblePath && !LANG_EXT_MAP[lang]) {
                fileHint = possiblePath;
                const ext = (possiblePath.split('.').pop() || '').toLowerCase();
                lang = ext;
            }
        }
    }

    // Check remaining tokens for a bare file path hint.
    if (!fileHint && tokens.length > 1) {
        for (let i = 1; i < tokens.length; i++) {
            const tok = tokens[i];
            if (/^(?:title|filename|file|path)=/i.test(tok)) {
                continue;
            }
            const normalized = normalizeCandidatePath(tok);
            if (normalized) {
                fileHint = normalized;
                break;
            }
        }
    }

    return { lang, fileHint };
}

function detectFilePathFromContent(codeContent, fenceHint = '') {
    if (fenceHint) {
        return fenceHint;
    }

    const lines = String(codeContent || '').replace(/\r\n/g, '\n').split('\n');
    let checked = 0;

    for (let i = 0; i < lines.length && checked < 4; i++) {
        const trimmed = lines[i].trim();
        if (!trimmed) {
            continue;
        }

        // Skip common opening directives so line 2 header comments are still detected.
        if (
            checked === 0
            && (
                /^<\?php\b/i.test(trimmed)
                || /^<!doctype\s+html>/i.test(trimmed)
                || /^#!\//.test(trimmed)
                || /^<\?xml\b/i.test(trimmed)
            )
        ) {
            continue;
        }

        checked++;

        let candidate = '';
        let match = trimmed.match(/^\/\/\s*(.+)$/);
        if (match) {
            candidate = match[1];
        } else if ((match = trimmed.match(/^\/\*\s*(.+?)\s*\*\/$/))) {
            candidate = match[1];
        } else if ((match = trimmed.match(/^<!--\s*(.+?)\s*-->$/))) {
            candidate = match[1];
        } else if ((match = trimmed.match(/^--\s*(.+)$/))) {
            candidate = match[1];
        } else if ((match = trimmed.match(/^#\s*(.+)$/))) {
            candidate = match[1];
        }

        const normalized = normalizeCandidatePath(candidate);
        if (normalized) {
            return normalized;
        }

        // Stop scanning after the first non-comment statement.
        if (!/^(\/\/|\/\*|<!--|--|#)/.test(trimmed)) {
            break;
        }
    }

    return '';
}

function makeUniquePath(basePath, usedSet) {
    if (!usedSet.has(basePath)) {
        usedSet.add(basePath);
        return basePath;
    }

    const slashIdx = basePath.lastIndexOf('/');
    const dir = slashIdx >= 0 ? basePath.slice(0, slashIdx + 1) : '';
    const file = slashIdx >= 0 ? basePath.slice(slashIdx + 1) : basePath;
    const dotIdx = file.lastIndexOf('.');
    const stem = dotIdx > 0 ? file.slice(0, dotIdx) : file;
    const ext = dotIdx > 0 ? file.slice(dotIdx) : '';

    let counter = 2;
    let candidate = `${dir}${stem}-${counter}${ext}`;
    while (usedSet.has(candidate)) {
        counter++;
        candidate = `${dir}${stem}-${counter}${ext}`;
    }
    usedSet.add(candidate);
    return candidate;
}

function inferLangFromPath(path, fallbackLang = '') {
    if (fallbackLang) {
        return fallbackLang;
    }
    const base = String(path || '').split('/').pop() || '';
    const dotIdx = base.lastIndexOf('.');
    if (dotIdx >= 0) {
        return base.slice(dotIdx + 1).toLowerCase();
    }
    return '';
}

function splitByCodeFences(rawText) {
    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    const segments = [];
    let buffer = [];
    let inFence = false;
    let fenceChar = '`';
    let fenceLen = 3;
    let lang = '';
    let fileHint = '';

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        if (!inFence) {
            const openMatch = line.match(/^\s*(`{3,}|~{3,})\s*([^\r\n]*?)\s*$/);
            if (openMatch) {
                if (buffer.length > 0) {
                    segments.push({ type: 'text', content: buffer.join('\n') });
                    buffer = [];
                }
                const parsedInfo = parseFenceInfo(openMatch[2]);
                inFence = true;
                fenceChar = openMatch[1][0];
                fenceLen = openMatch[1].length;
                lang = parsedInfo.lang;
                fileHint = parsedInfo.fileHint;
                continue;
            }
            buffer.push(line);
        } else {
            const closeRegex = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
            if (closeRegex.test(line)) {
                segments.push({
                    type: 'code',
                    lang,
                    fileHint,
                    content: buffer.join('\n'),
                    closed: true,
                });
                buffer = [];
                inFence = false;
                lang = '';
                fileHint = '';
                continue;
            }
            buffer.push(line);
        }
    }

    if (buffer.length > 0 || inFence) {
        if (inFence) {
            segments.push({
                type: 'code',
                lang,
                fileHint,
                content: buffer.join('\n'),
                closed: false,
            });
        } else {
            segments.push({ type: 'text', content: buffer.join('\n') });
        }
    }

    return segments;
}

/**
 * Extracts markdown segments and normalized code file descriptors for My-WYSIWYG Code Workspace.
 */
export function extractCodeFiles(rawText) {
    const rawSegments = splitByCodeFences(rawText);
    const usedPaths = new Set();
    const files = [];
    let snippetCounter = 1;

    const segments = rawSegments.map((seg) => {
        if (seg.type !== 'code') {
            return seg;
        }

        const detectedPath = detectFilePathFromContent(seg.content, seg.fileHint);
        const ext = LANG_EXT_MAP[seg.lang] || (seg.lang && /^[a-z0-9]{1,8}$/.test(seg.lang) ? seg.lang : 'txt');
        const basePath = detectedPath || `snippet-${snippetCounter++}.${ext}`;
        const uniquePath = makeUniquePath(basePath, usedPaths);
        const finalLang = inferLangFromPath(uniquePath, seg.lang) || 'text';
        const lineCount = seg.content === '' ? 0 : seg.content.split('\n').length;

        const fileObj = {
            path: uniquePath,
            content: seg.content || '',
            lang: finalLang,
            status: 'created',
            closed: Boolean(seg.closed),
            lineCount,
            explicitPath: Boolean(detectedPath),
        };
        files.push(fileObj);

        return Object.assign({}, seg, {
            path: uniquePath,
            lang: finalLang,
            lineCount,
            explicitPath: Boolean(detectedPath),
        });
    });

    return {
        segments,
        files,
        hasCode: files.length > 0,
    };
}

function formatInlineMarkdown(escapedText) {
    let html = escapedText;
    // Inline code tokens first, shielded with placeholders.
    const inlineCodes = [];
    html = html.replace(/`([^`\n]+)`/g, (_, code) => {
        const idx = inlineCodes.length;
        inlineCodes.push(`<code class="inline-code">${code}</code>`);
        return `\u0000IC${idx}\u0000`;
    });

    html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

    html = html.replace(/\u0000IC(\d+)\u0000/g, (_, idx) => inlineCodes[Number(idx)] || '');
    return html;
}

function renderTextSegment(text) {
    const lines = text.split('\n');
    const out = [];
    let inUl = false;
    let inOl = false;
    let paragraph = [];

    const flushParagraph = () => {
        if (paragraph.length > 0) {
            out.push(`<p>${paragraph.map((l) => formatInlineMarkdown(escapeHtml(l))).join('<br>')}</p>`);
            paragraph = [];
        }
    };

    const closeLists = () => {
        if (inUl) {
            out.push('</ul>');
            inUl = false;
        }
        if (inOl) {
            out.push('</ol>');
            inOl = false;
        }
    };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        if (trimmed === '') {
            flushParagraph();
            closeLists();
            continue;
        }

        const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
        if (heading) {
            flushParagraph();
            closeLists();
            const level = heading[1].length;
            out.push(`<h${level}>${formatInlineMarkdown(escapeHtml(heading[2]))}</h${level}>`);
            continue;
        }

        if (trimmed.startsWith('> ')) {
            flushParagraph();
            closeLists();
            out.push(`<blockquote>${formatInlineMarkdown(escapeHtml(trimmed.slice(2)))}</blockquote>`);
            continue;
        }

        const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
        if (ulMatch) {
            flushParagraph();
            if (inOl) {
                out.push('</ol>');
                inOl = false;
            }
            if (!inUl) {
                out.push('<ul>');
                inUl = true;
            }
            out.push(`<li>${formatInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
            continue;
        }

        const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
        if (olMatch) {
            flushParagraph();
            if (inUl) {
                out.push('</ul>');
                inUl = false;
            }
            if (!inOl) {
                out.push('<ol>');
                inOl = true;
            }
            out.push(`<li>${formatInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
            continue;
        }

        closeLists();
        paragraph.push(line);
    }

    flushParagraph();
    closeLists();
    return out.join('');
}

function renderCodeSegment(segment, isStreaming) {
    const lang = segment.lang || 'text';
    const rawCode = segment.content || '';
    const lineCount = segment.lineCount ?? (rawCode === '' ? 0 : rawCode.split('\n').length);
    const statusLabel = !segment.closed && isStreaming ? ' · streaming...' : '';
    const fileLabel = segment.explicitPath ? segment.path : '';
    const ext = LANG_EXT_MAP[lang] || 'txt';
    const downloadName = (fileLabel ? fileLabel.split('/').pop() : '') || `snippet.${ext}`;

    let codeHtml = '';
    const allowHighlight = window.hljs && (!isStreaming || rawCode.length < 150000);

    if (allowHighlight && lang && lang !== 'text' && window.hljs.getLanguage(lang)) {
        try {
            codeHtml = window.hljs.highlight(rawCode, { language: lang, ignoreIllegals: true }).value;
        } catch (_) {
            codeHtml = escapeHtml(rawCode);
        }
    } else {
        codeHtml = escapeHtml(rawCode);
    }

    const encodedRaw = encodeURIComponent(rawCode);
    const safeLang = escapeHtml(lang);
    const safeFileLabel = escapeHtml(fileLabel);
    const safeDownloadName = escapeHtml(downloadName);

    return `
        <div class="code-block" data-lang="${safeLang}" data-filename="${safeDownloadName}" data-raw="${encodedRaw}">
            <div class="code-block-header">
                <div class="code-block-meta">
                    <strong>${safeFileLabel || safeLang}</strong>
                    ${safeFileLabel ? `<span>${safeLang}</span>` : ''}
                    <span>${lineCount} lines${statusLabel}</span>
                </div>
                <div class="code-block-actions">
                    <button type="button" class="code-action-btn" data-action="copy">Copy</button>
                    <button type="button" class="code-action-btn" data-action="download">Download</button>
                </div>
            </div>
            <pre><code class="hljs language-${safeLang}">${codeHtml}</code></pre>
        </div>
    `;
}

function renderCodeReferenceSegment(segment, isStreaming) {
    const safePath = escapeHtml(segment.path || 'snippet.txt');
    const safeLang = escapeHtml(segment.lang || 'text');
    const lineCount = segment.lineCount ?? 0;
    const statusLabel = !segment.closed && isStreaming ? ' · streaming...' : '';

    return `
        <button type="button" class="code-file-ref" data-ws-file="${safePath}" title="Open ${safePath} in Code Workspace">
            <span class="code-file-ref-icon" aria-hidden="true">📄</span>
            <span class="code-file-ref-path">${safePath}</span>
            <span class="code-file-ref-meta">${safeLang} · ${lineCount} lines${statusLabel}</span>
        </button>
    `;
}

export function renderMarkdown(rawText, { isStreaming = false, mode = 'hljs' } = {}) {
    const { segments } = extractCodeFiles(rawText);
    const html = segments.map((seg) => {
        if (seg.type === 'code') {
            return mode === 'refs'
                ? renderCodeReferenceSegment(seg, isStreaming)
                : renderCodeSegment(seg, isStreaming);
        }
        return renderTextSegment(seg.content);
    }).join('');

    if (window.DOMPurify) {
        return window.DOMPurify.sanitize(html, {
            ADD_ATTR: ['data-raw', 'data-lang', 'data-action', 'data-filename', 'data-ws-file', 'target', 'rel'],
        });
    }

    return html;
}

export function bindCodeBlockActions(container, onNotify = () => { }) {
    container.addEventListener('click', async (event) => {
        const btn = event.target.closest('.code-action-btn');
        if (!btn) {
            return;
        }

        const block = btn.closest('.code-block');
        if (!block) {
            return;
        }

        const raw = decodeURIComponent(block.getAttribute('data-raw') || '');
        const lang = (block.getAttribute('data-lang') || 'txt').toLowerCase();
        const filename = block.getAttribute('data-filename') || `snippet.${LANG_EXT_MAP[lang] || 'txt'}`;
        const action = btn.getAttribute('data-action');

        if (action === 'copy') {
            try {
                await navigator.clipboard.writeText(raw);
                const prev = btn.textContent;
                btn.textContent = 'Copied!';
                setTimeout(() => { btn.textContent = prev; }, 1400);
            } catch (_) {
                onNotify('Unable to copy to clipboard.', 'err');
            }
            return;
        }

        if (action === 'download') {
            const blob = new Blob([raw], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        }
    });
}
