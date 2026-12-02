function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeHttpUrl(escapedUrl: string): string | null {
  const decoded = escapedUrl
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .trim();
  try {
    const parsed = new URL(decoded);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return escapeHtml(parsed.toString());
  } catch {
    return null;
  }
}

function uniqueMarker(source: string, tag: string): string {
  let token = `%%OS_${tag}_`;
  while (source.includes(token)) {
    token += '_';
  }
  return token;
}

function formatInline(rawEscaped: string, codeMarker: string): string {
  const codeSpans: string[] = [];
  let text = rawEscaped.replace(/`([^`\n]+)`/g, (_match, code: string) => {
    const index = codeSpans.length;
    codeSpans.push(`<code>${code}</code>`);
    return `${codeMarker}${index}%%`;
  });

  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, url: string) => {
    const safeUrl = safeHttpUrl(url);
    if (!safeUrl) return `${label} (${url})`;
    return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  text = text
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+?)__/g, '<strong>$1</strong>')
    .replace(/~~([^~\n]+?)~~/g, '<del>$1</del>')
    .replace(/(^|[^\w*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');

  const restorePattern = new RegExp(`${codeMarker}(\\d+)%%`, 'g');
  return text.replace(restorePattern, (_match, idx: string) => codeSpans[Number(idx)] ?? '');
}

/**
 * Lightweight, zero-dependency, XSS-safe Markdown renderer for AI chat responses.
 * Escapes all HTML first before applying block/inline Markdown constructs.
 */
export function renderMarkdown(source: string): string {
  if (!source.trim()) return '';
  const escaped = escapeHtml(source.replace(/\r\n?/g, '\n'));
  const preMarker = uniqueMarker(escaped, 'PRE');
  const codeMarker = uniqueMarker(escaped, 'CODE');
  const blocks: string[] = [];
  const withCodePlaceholders = escaped.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_m, lang: string, code: string) => {
    const index = blocks.length;
    const cls = lang ? ` class="language-${lang}"` : '';
    const trimmed = code.replace(/\n$/, '');
    blocks.push(`<pre><code${cls}>${trimmed}</code></pre>`);
    return `\n${preMarker}${index}%%\n`;
  });

  const preLinePattern = new RegExp(`^${preMarker}(\\d+)%%$`);
  const lines = withCodePlaceholders.split('\n');
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const preMatch = line.trim().match(preLinePattern);
    if (preMatch) {
      html.push(blocks[Number(preMatch[1])] ?? '');
      i++;
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      html.push('<hr />');
      i++;
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(6, headingMatch[1]!.length + 2);
      html.push(`<h${level}>${formatInline(headingMatch[2]!.trim(), codeMarker)}</h${level}>`);
      i++;
      continue;
    }

    if (/^&gt;\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^&gt;\s?/.test(lines[i]!)) {
        quoteLines.push(lines[i]!.replace(/^&gt;\s?/, ''));
        i++;
      }
      html.push(`<blockquote><p>${formatInline(quoteLines.join('<br />'), codeMarker)}</p></blockquote>`);
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]!)) {
        items.push(`<li>${formatInline(lines[i]!.replace(/^\s*[-*+]\s+/, ''), codeMarker)}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i]!)) {
        items.push(`<li>${formatInline(lines[i]!.replace(/^\s*\d+\.\s+/, ''), codeMarker)}</li>`);
        i++;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const paragraph: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() !== '' &&
      !preLinePattern.test(lines[i]!.trim()) &&
      !/^(#{1,6})\s+/.test(lines[i]!) &&
      !/^&gt;\s?/.test(lines[i]!) &&
      !/^\s*[-*+]\s+/.test(lines[i]!) &&
      !/^\s*\d+\.\s+/.test(lines[i]!) &&
      !/^(?:-{3,}|\*{3,}|_{3,})$/.test(lines[i]!.trim())
    ) {
      paragraph.push(formatInline(lines[i]!, codeMarker));
      i++;
    }
    html.push(`<p>${paragraph.join('<br />')}</p>`);
  }

  return html.join('');
}
