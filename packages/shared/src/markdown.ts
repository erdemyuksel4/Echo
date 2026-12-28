/**
 * Safe Discord-like Markdown parser and sanitizer for Echo
 * Strictly protects against XSS (no script, no javascript:, no onerror execution)
 */

/** Formatted text; `children` is set when there is more formatting inside. */
interface Formatted {
  content: string;
  children?: MarkdownToken[];
}

export type MarkdownToken =
  | { type: 'text'; content: string }
  | ({ type: 'bold' | 'italic' | 'underline' | 'strike' | 'spoiler' } & Formatted)
  /** These take a line of their own. */
  | ({ type: 'small' | 'quote' | 'bullet' } & Formatted)
  | ({ type: 'heading'; level: 1 | 2 | 3 } & Formatted)
  | { type: 'code'; content: string }
  | { type: 'codeblock'; language?: string; content: string }
  | { type: 'mention'; target: string }
  | { type: 'link'; text: string; url: string };

/**
 * Escapes unsafe HTML characters to prevent raw HTML execution
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Sanitizes URLs to strictly allow only http: and https: schemes.
 * Rejects javascript:, data:, vbscript:, and relative malicious protocols.
 */
export function sanitizeUrl(url: string): string | null {
  const trimmed = url.trim();
  // Reject non-http(s) schemes or dangerous patterns
  const protocolMatch = trimmed.match(/^([a-zA-Z0-9+.-]+):/);
  if (protocolMatch && protocolMatch[1]) {
    const proto = protocolMatch[1].toLowerCase();
    if (proto !== 'http' && proto !== 'https') {
      return null;
    }
  } else {
    // Relative URLs or schema-less not allowed as external links
    return null;
  }
  return trimmed;
}

const CODE_BLOCK = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/;
const INLINE = new RegExp(
  [
    '`(?<code>[^`]+)`',
    '\\*\\*(?<bold>[\\s\\S]+?)\\*\\*(?!\\*)',
    '\\*(?<italic>(?:\\*\\*[^*]+\\*\\*|[^*])+)\\*',
    '__(?<underline>[\\s\\S]+?)__(?!_)',
    '_(?<slanted>[^_]+)_',
    '~~(?<strike>[\\s\\S]+?)~~',
    '\\|\\|(?<spoiler>[\\s\\S]+?)\\|\\|',
    '\\[(?<label>[^\\]]+)\\]\\((?<target>https?:\\/\\/[^\\s)]+)\\)',
    '(?<url>https?:\\/\\/[^\\s]+)',
    '@(?<mention>[\\p{L}\\p{N}_-]+)',
  ].join('|'),
  'u',
);
const FORMATS = {
  bold: 'bold',
  italic: 'italic',
  slanted: 'italic',
  underline: 'underline',
  strike: 'strike',
  spoiler: 'spoiler',
} as const;
/** Deeper formatting stays as it was written, so nobody can make a message expensive to draw. */
const MAX_DEPTH = 4;

function formatted(content: string, depth: number): Formatted {
  if (depth >= MAX_DEPTH) return { content };
  const children = parseInline(content, depth + 1);
  return children.every((child) => child.type === 'text') ? { content } : { content, children };
}

function inlineToken(match: RegExpMatchArray, depth: number): MarkdownToken {
  const groups = match.groups ?? {};
  if (groups.code !== undefined) return { type: 'code', content: groups.code };
  if (groups.mention !== undefined) return { type: 'mention', target: groups.mention };
  for (const [name, type] of Object.entries(FORMATS)) {
    const content = groups[name];
    if (content !== undefined) return { type, ...formatted(content, depth) };
  }
  const url = sanitizeUrl(groups.target ?? groups.url ?? '');
  if (url) return { type: 'link', text: groups.label ?? match[0], url };
  return { type: 'text', content: match[0] };
}

function parseInline(rawText: string, depth: number): MarkdownToken[] {
  const tokens: MarkdownToken[] = [];
  let remaining = rawText;
  while (remaining.length > 0) {
    const inline = remaining.match(INLINE);
    // A code block may start anywhere; nothing inside it is formatted
    const block = remaining.match(CODE_BLOCK);
    const isBlock = block !== null && block.index! <= (inline?.index ?? Infinity);
    const match = isBlock ? block : inline;
    if (!match) {
      tokens.push({ type: 'text', content: remaining });
      break;
    }
    const start = match.index!;
    if (start > 0) tokens.push({ type: 'text', content: remaining.slice(0, start) });
    tokens.push(
      isBlock
        ? { type: 'codeblock', language: match[1] || undefined, content: match[2] ?? '' }
        : inlineToken(match, depth),
    );
    remaining = remaining.slice(start + match[0].length);
  }
  return tokens;
}

const LINE_FORMAT = /^(#{1,3}|-#|>|-) +(\S.*)(?:\n|$)/gm;
const LINE_TYPES = { '-#': 'small', '>': 'quote', '-': 'bullet' } as const;

function lineToken(mark: string, text: string): MarkdownToken {
  const content = formatted(text.trimEnd(), 0);
  if (mark === '-#' || mark === '>' || mark === '-') return { type: LINE_TYPES[mark], ...content };
  return { type: 'heading', level: mark.length as 1 | 2 | 3, ...content };
}

/**
 * Parses markdown into structured tokens for safe React rendering
 */
export function parseMarkdownTokens(rawText: string): MarkdownToken[] {
  const codeBlocks = [...rawText.matchAll(new RegExp(CODE_BLOCK, 'g'))].map(
    (match) => [match.index, match.index + match[0].length] as const,
  );
  const tokens: MarkdownToken[] = [];
  let end = 0;
  for (const match of rawText.matchAll(LINE_FORMAT)) {
    const { index } = match;
    if (codeBlocks.some(([from, to]) => index < to && index + match[0].length > from)) continue;
    tokens.push(...parseInline(rawText.slice(end, index), 0));
    tokens.push(lineToken(match[1]!, match[2]!));
    end = index + match[0].length;
  }
  return [...tokens, ...parseInline(rawText.slice(end), 0)];
}

const SPOILER = /\|\|([\s\S]+?)\|\|/g;

/** The text for places where a spoiler cannot be opened, such as notifications. */
export const hideSpoilers = (text: string): string => text.replace(SPOILER, '▒▒▒▒');

const SPOILER_FILE = 'SPOILER_';
export const isSpoilerFile = (name: string): boolean => name.startsWith(SPOILER_FILE);
export const withoutSpoiler = (name: string): string =>
  isSpoilerFile(name) ? name.slice(SPOILER_FILE.length) : name;
/** A picture is hidden through its name, so the server does not have to know. */
export const toggleSpoilerFile = (name: string): string =>
  isSpoilerFile(name) ? withoutSpoiler(name) : `${SPOILER_FILE}${name}`.slice(0, 255);

const TAGS = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strike: 'del',
  small: 'small',
  quote: 'blockquote',
  bullet: 'li',
} as const;

const renderTokens = (tokens: MarkdownToken[]): string => tokens.map(renderToken).join('');

function renderToken(token: MarkdownToken): string {
  switch (token.type) {
    case 'text':
      return escapeHtml(token.content);
    case 'code':
      return `<code class="bg-slate-800 px-1 py-0.5 rounded text-indigo-300 font-mono text-xs">${escapeHtml(token.content)}</code>`;
    case 'codeblock':
      return `<pre class="bg-slate-950 p-3 rounded-lg my-1.5 overflow-x-auto text-slate-200 font-mono text-xs border border-slate-800"><code>${escapeHtml(token.content)}</code></pre>`;
    case 'mention':
      return `<span class="echo-mention text-indigo-400 bg-indigo-950/60 font-medium px-1 rounded">@${escapeHtml(token.target)}</span>`;
    case 'link':
      return `<a href="${escapeHtml(token.url)}" target="_blank" rel="noopener noreferrer" class="text-indigo-400 underline hover:text-indigo-300">${escapeHtml(token.text)}</a>`;
  }
  const inner = token.children ? renderTokens(token.children) : escapeHtml(token.content);
  if (token.type === 'heading') return `<h${token.level}>${inner}</h${token.level}>`;
  if (token.type === 'spoiler') {
    return `<span class="echo-spoiler bg-slate-800 text-transparent hover:text-inherit select-none cursor-pointer rounded px-1 transition-colors" title="Spoiler'ı görmek için tıkla">${inner}</span>`;
  }
  const tag = TAGS[token.type];
  return `<${tag}>${inner}</${tag}>`;
}

/**
 * Converts markdown text into sanitized, safe HTML for rendering.
 * All raw HTML in user input is escaped, scripts are completely neutralized.
 */
export const renderSafeHtml = (rawText: string): string =>
  renderTokens(parseMarkdownTokens(rawText));

export interface MediaEmbed {
  originalUrl: string;
  embedUrl: string;
  isGif: boolean;
  title?: string;
  /** The link stands inside a spoiler. */
  isSpoiler?: boolean;
}

/**
 * Detects standalone image/GIF links (Giphy, Tenor, direct images) in message text
 * to render Discord-style inline media embeds below the text.
 */
export function extractMediaUrls(rawText: string): MediaEmbed[] {
  const hidden = (rawText.match(SPOILER) ?? []).join(' ');
  return findMediaUrls(rawText).map((embed) =>
    hidden.includes(embed.originalUrl) ? { ...embed, isSpoiler: true } : embed,
  );
}

function findMediaUrls(rawText: string): MediaEmbed[] {
  if (!rawText) return [];
  const urlRegex = /(https?:\/\/[^\s|]+)/gi;
  const matches = rawText.match(urlRegex);
  if (!matches) return [];

  const results: MediaEmbed[] = [];
  const seen = new Set<string>();

  for (const rawUrl of matches) {
    const cleanUrl = rawUrl.replace(/[.,;!?)]+$/, ''); // Strip trailing punctuation
    if (seen.has(cleanUrl)) continue;

    // 1. Direct media URLs (.gif, .png, .jpg, .jpeg, .webp)
    const directMatch = cleanUrl.match(/\.(gif|png|jpe?g|webp)(\?[^\s]*)?$/i);
    if (directMatch) {
      seen.add(cleanUrl);
      const isGif = directMatch[1]?.toLowerCase() === 'gif';
      results.push({
        originalUrl: cleanUrl,
        embedUrl: cleanUrl,
        isGif,
      });
      continue;
    }

    // 2. Giphy direct media URLs (e.g. https://media*.giphy.com/media/.../giphy.gif)
    if (
      /^https?:\/\/(media\d*\.giphy\.com|i\.giphy\.com)\/media\/[a-zA-Z0-9_-]+\/(giphy\.(gif|webp)|source\.gif)/i.test(
        cleanUrl,
      )
    ) {
      seen.add(cleanUrl);
      results.push({
        originalUrl: cleanUrl,
        embedUrl: cleanUrl,
        isGif: true,
      });
      continue;
    }

    // 3. Giphy web page URLs (e.g. https://giphy.com/gifs/funny-cat-3oEjI6SIIHBdRxXI40 or https://giphy.com/gifs/3oEjI6SIIHBdRxXI40)
    const giphyWebMatch = cleanUrl.match(
      /^https?:\/\/giphy\.com\/gifs\/(?:[a-zA-Z0-9_-]+-)?([a-zA-Z0-9]+)/i,
    );
    if (giphyWebMatch && giphyWebMatch[1]) {
      seen.add(cleanUrl);
      const gifId = giphyWebMatch[1];
      results.push({
        originalUrl: cleanUrl,
        embedUrl: `https://media.giphy.com/media/${gifId}/giphy.gif`,
        isGif: true,
      });
      continue;
    }

    // 4. Tenor media URLs (e.g. https://media.tenor.com/.../tenor.gif or c.tenor.com)
    if (/^https?:\/\/(media|c)\.tenor\.com\/[^\s]+(\.gif|\.png|\.webp)?/i.test(cleanUrl)) {
      seen.add(cleanUrl);
      results.push({
        originalUrl: cleanUrl,
        embedUrl: cleanUrl,
        isGif: true,
      });
      continue;
    }
  }

  return results;
}
