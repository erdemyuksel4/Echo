import React, { useMemo, useState } from 'react';
import { EVERYONE_NAMES, parseMarkdownTokens, type MarkdownToken } from '@echo/shared';
import { useHostWindow } from '../hooks/useHostWindow';
import { useAuthStore } from '../stores/useAuthStore';
import { showToast } from '../stores/useMenuStore';

const Mention: React.FC<{ target: string }> = ({ target }) => {
  const ownName = useAuthStore((s) => s.identity?.displayName);
  const name = target.toLowerCase();
  let look = 'bg-accent/25 text-accent-soft hover:bg-accent/50 hover:text-white';
  if (EVERYONE_NAMES.includes(name)) {
    look = 'bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30';
  } else if (name === ownName?.toLowerCase()) {
    look = 'bg-accent/30 text-accent-soft border border-accent/40 hover:bg-accent/40';
  }
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold transition ${look}`}
    >
      @{target}
    </span>
  );
};

const Spoiler: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isRevealed, setIsRevealed] = useState(false);
  if (isRevealed) return <span className="rounded bg-ink px-1 py-0.5">{children}</span>;
  return (
    <button
      type="button"
      data-spoiler
      title="Spoiler'ı görmek için tıkla"
      aria-label="Spoiler, görmek için tıkla"
      onClick={() => setIsRevealed(true)}
      className="max-w-full rounded bg-raised-hi px-1 py-0.5 text-left align-baseline hover:brightness-110"
    >
      {/* Invisible, so nothing inside can be read, selected or clicked by accident. */}
      <span aria-hidden className="invisible break-words">
        {children}
      </span>
    </button>
  );
};

const Link: React.FC<{ url: string; text: string }> = ({ url, text }) => {
  const host = useHostWindow();
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="break-all text-accent-soft underline"
      onClick={(event) => {
        if (!url.toLowerCase().startsWith('http:')) return;
        // Only https addresses are opened; without a word it looks as if the link were broken.
        event.preventDefault();
        showToast('Bu bağlantı güvenli değil (http), bu yüzden açılmadı.', host);
      }}
    >
      {text}
    </a>
  );
};

const HEADINGS = { 1: 'text-2xl', 2: 'text-xl', 3: 'text-base' } as const;

const Inner: React.FC<{ token: { content: string; children?: MarkdownToken[] } }> = ({ token }) =>
  token.children ? <Tokens tokens={token.children} /> : token.content;

const Token: React.FC<{ token: MarkdownToken }> = ({ token }) => {
  switch (token.type) {
    case 'text':
      return <span className="whitespace-pre-wrap">{token.content}</span>;
    case 'bold':
      return (
        <strong className="font-bold text-white">
          <Inner token={token} />
        </strong>
      );
    case 'italic':
      return (
        <em className="italic">
          <Inner token={token} />
        </em>
      );
    case 'underline':
      return (
        <u>
          <Inner token={token} />
        </u>
      );
    case 'strike':
      return (
        <del className="text-fg-mute line-through">
          <Inner token={token} />
        </del>
      );
    case 'spoiler':
      return (
        <Spoiler>
          <Inner token={token} />
        </Spoiler>
      );
    case 'heading':
      return (
        <div
          role="heading"
          aria-level={token.level + 2}
          className={`my-1 font-bold leading-tight text-white ${HEADINGS[token.level]}`}
        >
          <Inner token={token} />
        </div>
      );
    case 'small':
      return (
        <div className="text-xs text-fg-mute">
          <Inner token={token} />
        </div>
      );
    case 'quote':
      return (
        <blockquote className="my-0.5 border-l-4 border-raised-hi pl-3">
          <Inner token={token} />
        </blockquote>
      );
    case 'bullet':
      return (
        <div className="flex gap-2 pl-1">
          <span aria-hidden>•</span>
          <div className="min-w-0">
            <Inner token={token} />
          </div>
        </div>
      );
    case 'code':
      return (
        <code className="rounded border border-line bg-ink px-1.5 py-0.5 font-mono text-xs text-accent-soft">
          {token.content}
        </code>
      );
    case 'codeblock':
      return (
        <pre className="my-2 overflow-x-auto rounded-lg border border-line bg-ink p-3 font-mono text-xs text-fg shadow-inner">
          <code>{token.content}</code>
        </pre>
      );
    case 'mention':
      return <Mention target={token.target} />;
    case 'link':
      return <Link url={token.url} text={token.text} />;
    default:
      return null;
  }
};

const Tokens: React.FC<{ tokens: MarkdownToken[] }> = ({ tokens }) =>
  tokens.map((token, index) => <Token key={index} token={token} />);

/** A written message with its formatting. */
export const RichText: React.FC<{ text: string }> = ({ text }) => {
  const tokens = useMemo(() => parseMarkdownTokens(text), [text]);
  return <Tokens tokens={tokens} />;
};
