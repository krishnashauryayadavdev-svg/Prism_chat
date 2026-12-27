import { Marked } from 'marked';
import hljs from 'highlight.js';
import DOMPurify from 'dompurify';

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim().toLowerCase();
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('#')
  );
}

const markedInstance = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    code({ text, lang }) {
      const cleanLang = (lang || '').trim().split(/\s+/)[0].toLowerCase();
      const language = cleanLang && hljs.getLanguage(cleanLang) ? cleanLang : 'plaintext';
      const highlighted =
        language === 'plaintext'
          ? escapeHtmlAttr(text)
          : hljs.highlight(text, { language }).value;
      const encodedCode = encodeURIComponent(text);

      return `<div class="code-block-shell">
  <div class="code-block-head">
    <span class="code-block-lang">${escapeHtmlAttr(language)}</span>
    <button type="button" class="copy-code-btn" data-code="${encodedCode}">Copy</button>
  </div>
  <pre><code class="hljs language-${escapeHtmlAttr(language)}">${highlighted}</code></pre>
</div>`;
    },
    link({ href, title, text }) {
      const rawHref = href || '#';
      const safeHref = isSafeHref(rawHref) ? escapeHtmlAttr(rawHref) : '#';
      const titleAttr = title ? ` title="${escapeHtmlAttr(title)}"` : '';
      return `<a href="${safeHref}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
  },
});

export function renderMarkdown(markdownText: string): string {
  if (!markdownText) return '';
  const rawHtml = markedInstance.parse(markdownText, { async: false }) as string;
  return DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['target', 'rel', 'data-code'],
    FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed'],
  });
}
