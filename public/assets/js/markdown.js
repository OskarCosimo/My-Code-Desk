// public/assets/js/markdown.js

const LANG_EXT_MAP = {
    php: 'php',
    phtml: 'php',
    java: 'java',
    javascript: 'js',
    js: 'js',
    mjs: 'mjs',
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

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function splitByCodeFences(rawText) {
    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    const segments = [];
    let buffer = [];
    let inFence = false;
    let fenceChar = '`';
    let fenceLen = 3;
    let lang = '';

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        if (!inFence) {
            const openMatch = line.match(/^\s*(`{3,}|~{3,})\s*([a-zA-Z0-9_+#.-]*)\s*$/);
            if (openMatch) {
                if (buffer.length > 0) {
                    segments.push({ type: 'text', content: buffer.join('\n') });
                    buffer = [];
                }
                inFence = true;
                fenceChar = openMatch[1][0];
                fenceLen = openMatch[1].length;
                lang = (openMatch[2] || '').toLowerCase();
                continue;
            }
            buffer.push(line);
        } else {
            const closeRegex = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
            if (closeRegex.test(line)) {
                segments.push({
                    type: 'code',
                    lang,
                    content: buffer.join('\n'),
                    closed: true,
                });
                buffer = [];
                inFence = false;
                lang = '';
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
                content: buffer.join('\n'),
                closed: false,
            });
        } else {
            segments.push({ type: 'text', content: buffer.join('\n') });
        }
    }

    return segments;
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
    const lineCount = rawCode === '' ? 0 : rawCode.split('\n').length;
    const statusLabel = !segment.closed && isStreaming ? ' · streaming...' : '';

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

    return `
        <div class="code-block" data-lang="${safeLang}" data-raw="${encodedRaw}">
            <div class="code-block-header">
                <div class="code-block-meta">
                    <strong>${safeLang}</strong>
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

export function renderMarkdown(rawText, { isStreaming = false } = {}) {
    const segments = splitByCodeFences(rawText);
    const html = segments.map((seg) => {
        if (seg.type === 'code') {
            return renderCodeSegment(seg, isStreaming);
        }
        return renderTextSegment(seg.content);
    }).join('');

    if (window.DOMPurify) {
        return window.DOMPurify.sanitize(html, {
            ADD_ATTR: ['data-raw', 'data-lang', 'data-action', 'target', 'rel'],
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
            const ext = LANG_EXT_MAP[lang] || 'txt';
            const blob = new Blob([raw], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `snippet.${ext}`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        }
    });
}