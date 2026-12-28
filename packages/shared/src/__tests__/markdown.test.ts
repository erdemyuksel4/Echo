import { describe, it, expect } from 'vitest';
import {
  extractMediaUrls,
  hideSpoilers,
  parseMarkdownTokens,
  renderSafeHtml,
  sanitizeUrl,
  toggleSpoilerFile,
} from '../markdown';

describe('Markdown Sanitizer and Parser', () => {
  it('prevents XSS with raw script tags', () => {
    const malicious = '<script>alert("xss")</script>';
    const safeHtml = renderSafeHtml(malicious);
    expect(safeHtml).not.toContain('<script>');
    expect(safeHtml).toContain('&lt;script&gt;');
  });

  it('prevents XSS with onerror attribute on tags', () => {
    const malicious = '<img src=x onerror="alert(1)">';
    const safeHtml = renderSafeHtml(malicious);
    expect(safeHtml).not.toContain('<img');
    expect(safeHtml).toContain('&lt;img');
  });

  it('neutralizes javascript: pseudoprotocol in links', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeUrl('vbscript:msgbox(1)')).toBeNull();

    const maliciousLink = '[Click me](javascript:alert(1))';
    const safeHtml = renderSafeHtml(maliciousLink);
    expect(safeHtml).not.toContain('href="javascript:');
    expect(safeHtml).not.toContain('<a href=');
  });

  it('allows safe http and https links', () => {
    expect(sanitizeUrl('https://example.com')).toBe('https://example.com');
    expect(sanitizeUrl('http://echo.local:8787')).toBe('http://echo.local:8787');

    const validLink = '[Docs](https://echo.app/docs)';
    const safeHtml = renderSafeHtml(validLink);
    expect(safeHtml).toContain('<a href="https://echo.app/docs"');
    expect(safeHtml).toContain('rel="noopener noreferrer"');
    expect(safeHtml).toContain('>Docs</a>');
  });

  it('parses bold, italic, strikethrough, inline code, and spoilers', () => {
    const markdown =
      '**bold text** and *italic text* and ~~deleted text~~ with `code snippet` and ||secret||';
    const tokens = parseMarkdownTokens(markdown);

    expect(tokens.some((t) => t.type === 'bold' && t.content === 'bold text')).toBe(true);
    expect(tokens.some((t) => t.type === 'italic' && t.content === 'italic text')).toBe(true);
    expect(tokens.some((t) => t.type === 'strike' && t.content === 'deleted text')).toBe(true);
    expect(tokens.some((t) => t.type === 'code' && t.content === 'code snippet')).toBe(true);
    expect(tokens.some((t) => t.type === 'spoiler' && t.content === 'secret')).toBe(true);
  });

  it('parses code blocks with language', () => {
    const raw = "```typescript\nconst greeting: string = 'Hello Echo';\n```";
    const tokens = parseMarkdownTokens(raw);
    expect(tokens.length).toBe(1);
    const first = tokens[0];
    expect(first).toBeDefined();
    if (first && first.type === 'codeblock') {
      expect(first.language).toBe('typescript');
      expect(first.content).toContain("const greeting: string = 'Hello Echo';");
    }
  });

  it('parses mentions properly', () => {
    const raw = 'Hello @erdem and @everyone';
    const tokens = parseMarkdownTokens(raw);
    const mentions = tokens.filter((t) => t.type === 'mention');
    expect(mentions.length).toBe(2);
    expect(mentions[0]).toEqual({ type: 'mention', target: 'erdem' });
    expect(mentions[1]).toEqual({ type: 'mention', target: 'everyone' });
  });

  it('parses Turkish characters and @herkes mentions properly', () => {
    const raw = 'Selam @şükrü, @çağlar ve @herkes hoşgeldiniz!';
    const tokens = parseMarkdownTokens(raw);
    const mentions = tokens.filter((t) => t.type === 'mention');
    expect(mentions.length).toBe(3);
    expect(mentions[0]).toEqual({ type: 'mention', target: 'şükrü' });
    expect(mentions[1]).toEqual({ type: 'mention', target: 'çağlar' });
    expect(mentions[2]).toEqual({ type: 'mention', target: 'herkes' });
  });

  it('extracts media URLs for Discord-like embeds', () => {
    const text =
      'Buna bak https://media4.giphy.com/media/7tFmVu8WDpy9vp6ENC/giphy.gif ve https://example.com/cat.png ve https://giphy.com/gifs/funny-cat-3oEjI6SIIHBdRxXI40!';
    const embeds = extractMediaUrls(text);
    expect(embeds.length).toBe(3);
    const [first, second, third] = embeds;
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(third).toBeDefined();
    if (first && second && third) {
      expect(first.embedUrl).toBe('https://media4.giphy.com/media/7tFmVu8WDpy9vp6ENC/giphy.gif');
      expect(first.isGif).toBe(true);
      expect(second.embedUrl).toBe('https://example.com/cat.png');
      expect(second.isGif).toBe(false);
      expect(third.embedUrl).toBe('https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/giphy.gif');
      expect(third.isGif).toBe(true);
    }
  });
});

describe('code blocks and underline', () => {
  it('finds a code block in the middle of a line', () => {
    expect(parseMarkdownTokens('bak ```js\nlet a = **1**;``` böyle')).toEqual([
      { type: 'text', content: 'bak ' },
      { type: 'codeblock', language: 'js', content: 'let a = **1**;' },
      { type: 'text', content: ' böyle' },
    ]);
  });

  it('formats what stands before a code block', () => {
    expect(parseMarkdownTokens('**bak** ```x```').map((t) => t.type)).toEqual([
      'bold',
      'text',
      'codeblock',
    ]);
  });

  it('underlines text between two underscores', () => {
    expect(parseMarkdownTokens('__altı çizili__ _yatık_')).toEqual([
      { type: 'underline', content: 'altı çizili' },
      { type: 'text', content: ' ' },
      { type: 'italic', content: 'yatık' },
    ]);
  });
});

describe('formatting inside formatting', () => {
  it('formats inside bold, spoilers and both at once', () => {
    expect(renderSafeHtml('**a *b* c**')).toBe('<strong>a <em>b</em> c</strong>');
    expect(renderSafeHtml('***ab***')).toBe('<strong><em>ab</em></strong>');
    expect(renderSafeHtml('*a **b** c*')).toBe('<em>a <strong>b</strong> c</em>');
    const [spoiler] = parseMarkdownTokens('||bak **şuna** @ada||');
    expect(spoiler).toMatchObject({
      type: 'spoiler',
      children: [{ type: 'text' }, { type: 'bold' }, { type: 'text' }, { type: 'mention' }],
    });
  });

  it('never lets HTML through, however deep', () => {
    expect(renderSafeHtml('# ||**<img src=x>**||')).not.toContain('<img');
    expect(renderSafeHtml('> [<b>](https://a.b)')).not.toContain('<b>');
  });

  it('stays quick with a long message made of marks', () => {
    const start = performance.now();
    for (const mark of ['*', '**a', '_', '__a', '||', '~~', '`', '```', '[', '# ', '*a**', '> *']) {
      parseMarkdownTokens(mark.repeat(Math.ceil(4000 / mark.length)).slice(0, 4000));
    }
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('formats of a whole line', () => {
  it('finds headings, small text, quotes and list entries at the start of a line only', () => {
    const text = '# Büyük\nnormal # değil\n-# küçük\n> **alıntı**\n- madde';
    expect(parseMarkdownTokens(text).map((t) => t.type)).toEqual([
      'heading',
      'text',
      'small',
      'quote',
      'bullet',
    ]);
    expect(parseMarkdownTokens('#etiket -5 >_<').map((t) => t.type)).toEqual(['text']);
  });

  it('leaves code blocks alone', () => {
    expect(parseMarkdownTokens('```\n# yorum\n- x\n```').map((t) => t.type)).toEqual(['codeblock']);
  });
});

describe('spoilers', () => {
  it('are hidden where they cannot be opened', () => {
    expect(hideSpoilers('katil ||uşak|| imiş')).toBe('katil ▒▒▒▒ imiş');
    expect(hideSpoilers('a || b')).toBe('a || b');
  });

  it('cover pictures that are linked inside', () => {
    const [hidden, open] = extractMediaUrls('||https://a.b/x.gif|| https://a.b/y.gif');
    expect(hidden).toMatchObject({ originalUrl: 'https://a.b/x.gif', isSpoiler: true });
    expect(open?.isSpoiler).toBeUndefined();
  });

  it('mark a file through its name', () => {
    expect(toggleSpoilerFile('a.png')).toBe('SPOILER_a.png');
    expect(toggleSpoilerFile('SPOILER_a.png')).toBe('a.png');
  });
});
