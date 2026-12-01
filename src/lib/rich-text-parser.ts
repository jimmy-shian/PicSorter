export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  mark?: boolean;
  color?: string;
  backgroundColor?: string;
  href?: string;
}

export type RichBlock =
  | { type: 'heading'; level: number; runs: InlineRun[]; align?: 'left' | 'center' | 'right' }
  | { type: 'paragraph'; runs: InlineRun[]; align?: 'left' | 'center' | 'right' }
  | { type: 'quote'; runs: InlineRun[] }
  | { type: 'list'; ordered: boolean; items: InlineRun[][] }
  | { type: 'code'; content: string }
  | { type: 'hr' };

export function isAllowedUrl(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim().toLowerCase();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

export function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

export function normalizeInlineMarkdownToHtml(raw: string): string {
  const tokens: string[] = [];
  const masked = raw.replace(/<\/?[a-zA-Z][^>]*>/g, (m) => {
    const key = `\u0000T${tokens.length}\u0000`;
    tokens.push(m);
    return key;
  });
  const out = masked
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/==([^=]+)==/g, '<mark>$1</mark>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  return out.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || '');
}

export function extractColorFromAttrs(attrs: string): { color?: string; backgroundColor?: string } {
  const result: { color?: string; backgroundColor?: string } = {};
  const styleMatch = attrs.match(/style\s*=\s*["']([^"']+)["']/i);
  if (styleMatch) {
    for (const part of styleMatch[1].split(';')) {
      const idx = part.indexOf(':');
      if (idx <= 0) continue;
      const prop = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (/url\s*\(|javascript:/i.test(val)) continue;
      if (prop === 'color') result.color = val;
      if (prop === 'background' || prop === 'background-color') result.backgroundColor = val;
    }
  }
  const colorAttr = attrs.match(/\bcolor\s*=\s*["']([^"']+)["']/i);
  if (colorAttr && !result.color && !/url\s*\(|javascript:/i.test(colorAttr[1])) {
    result.color = colorAttr[1].trim();
  }
  return result;
}

export function parseInlineRuns(raw: string): InlineRun[] {
  const html = normalizeInlineMarkdownToHtml(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n');

  const runs: InlineRun[] = [];
  const stack: (Partial<InlineRun> & { tag: string })[] = [];
  const tokenRe = /<(\/?)([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  const currentStyle = (): Omit<InlineRun, 'text'> => {
    const merged: Omit<InlineRun, 'text'> = {};
    for (const frame of stack) {
      if (frame.bold) merged.bold = true;
      if (frame.italic) merged.italic = true;
      if (frame.underline) merged.underline = true;
      if (frame.strike) merged.strike = true;
      if (frame.code) merged.code = true;
      if (frame.mark) merged.mark = true;
      if (frame.color) merged.color = frame.color;
      if (frame.backgroundColor) merged.backgroundColor = frame.backgroundColor;
      if (frame.href) merged.href = frame.href;
    }
    return merged;
  };

  while ((match = tokenRe.exec(html)) !== null) {
    if (match[4] !== undefined) {
      const text = decodeHtmlEntities(match[4]);
      if (text) runs.push({ text, ...currentStyle() });
      continue;
    }
    const isClosing = match[1] === '/';
    const tag = (match[2] || '').toLowerCase();
    const attrs = match[3] || '';
    if (isClosing) {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === tag) {
          stack.splice(i, 1);
          break;
        }
      }
      continue;
    }
    if (attrs.trim().endsWith('/')) continue;
    const frame: Partial<InlineRun> & { tag: string } = { tag };
    if (tag === 'b' || tag === 'strong') frame.bold = true;
    else if (tag === 'i' || tag === 'em') frame.italic = true;
    else if (tag === 'u') frame.underline = true;
    else if (tag === 's' || tag === 'del') frame.strike = true;
    else if (tag === 'code') frame.code = true;
    else if (tag === 'mark') frame.mark = true;
    else if (tag === 'a') {
      const hrefMatch = attrs.match(/href\s*=\s*["']([^"']+)["']/i);
      if (hrefMatch && isAllowedUrl(hrefMatch[1])) {
        frame.href = hrefMatch[1].trim();
        frame.underline = true;
      }
    }
    const colors = extractColorFromAttrs(attrs);
    if (colors.color) frame.color = colors.color;
    if (colors.backgroundColor) frame.backgroundColor = colors.backgroundColor;
    stack.push(frame);
  }
  return runs;
}

export function parseRichBlocks(raw: string): RichBlock[] {
  const cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(p|div|h[1-4]|li|blockquote|ul|ol|pre)>/gi, '\n</$1>\n')
    .replace(/<hr\s*\/?>/gi, '\n---\n');

  const codeBlocks: string[] = [];
  const withCode = cleaned
    .replace(/```[\w-]*\n([\s\S]*?)```/g, (_, code: string) => {
      const key = `\u0000CODE${codeBlocks.length}\u0000`;
      codeBlocks.push(code.replace(/\n$/, ''));
      return `\n${key}\n`;
    })
    .replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, code: string) => {
      const key = `\u0000CODE${codeBlocks.length}\u0000`;
      codeBlocks.push(decodeHtmlEntities(code.replace(/<\/?code[^>]*>/gi, '')).trim());
      return `\n${key}\n`;
    });

  const blocks: RichBlock[] = [];
  const lines = withCode.split('\n');
  let listOrdered: boolean | null = null;
  let listItems: InlineRun[][] = [];
  let paraLines: string[] = [];

  const flushPara = () => {
    if (!paraLines.length) return;
    const joined = paraLines.join('\n').trim();
    paraLines = [];
    if (!joined) return;
    const alignMatch = joined.match(/text-align\s*:\s*(center|right|left)/i);
    const align = alignMatch ? (alignMatch[1].toLowerCase() as 'left' | 'center' | 'right') : undefined;
    const unwrapped = joined.replace(/^<\/?(p|div)[^>]*>/gi, '').replace(/<\/(p|div)>$/gi, '').trim();
    if (!unwrapped) return;
    const runs = parseInlineRuns(unwrapped);
    if (runs.length) blocks.push({ type: 'paragraph', runs, align });
  };
  const flushList = () => {
    if (listOrdered === null || !listItems.length) return;
    blocks.push({ type: 'list', ordered: listOrdered, items: listItems });
    listOrdered = null;
    listItems = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^<\/?(ul|ol|p|div|blockquote|h[1-4]|li)>$/i.test(trimmed)) {
      if (!trimmed) {
        flushPara();
        flushList();
      }
      continue;
    }
    const codeTok = trimmed.match(/^\u0000CODE(\d+)\u0000$/);
    if (codeTok) {
      flushPara();
      flushList();
      blocks.push({ type: 'code', content: codeBlocks[Number(codeTok[1])] || '' });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushPara();
      flushList();
      blocks.push({ type: 'hr' });
      continue;
    }
    const htmlHeading = trimmed.match(/^<h([1-4])[^>]*>([\s\S]*?)(?:<\/h\1>)?$/i);
    if (htmlHeading) {
      flushPara();
      flushList();
      blocks.push({ type: 'heading', level: Number(htmlHeading[1]), runs: parseInlineRuns(htmlHeading[2]) });
      continue;
    }
    const mdHeading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (mdHeading) {
      flushPara();
      flushList();
      blocks.push({ type: 'heading', level: mdHeading[1].length, runs: parseInlineRuns(mdHeading[2]) });
      continue;
    }
    const htmlQuote = trimmed.match(/^<blockquote[^>]*>([\s\S]*?)(?:<\/blockquote>)?$/i);
    if (htmlQuote) {
      flushPara();
      flushList();
      blocks.push({ type: 'quote', runs: parseInlineRuns(htmlQuote[1]) });
      continue;
    }
    const mdQuote = trimmed.match(/^>\s?(.*)$/);
    if (mdQuote) {
      flushPara();
      flushList();
      blocks.push({ type: 'quote', runs: parseInlineRuns(mdQuote[1]) });
      continue;
    }
    const htmlLi = trimmed.match(/^<li[^>]*>([\s\S]*?)(?:<\/li>)?$/i);
    if (htmlLi) {
      flushPara();
      if (listOrdered === null) listOrdered = false;
      listItems.push(parseInlineRuns(htmlLi[1]));
      continue;
    }
    const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      flushPara();
      if (listOrdered === true) flushList();
      listOrdered = false;
      listItems.push(parseInlineRuns(ulMatch[1]));
      continue;
    }
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushPara();
      if (listOrdered === false) flushList();
      listOrdered = true;
      listItems.push(parseInlineRuns(olMatch[1]));
      continue;
    }
    flushList();
    paraLines.push(rawLine);
  }
  flushPara();
  flushList();
  return blocks;
}
