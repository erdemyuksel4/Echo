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

const Spoiler: React.FC<{ text: string }> = ({ text }) => {
  const [isRevealed, setIsRevealed] = useState(false);
  return (
    <span
      onClick={() => setIsRevealed(!isRevealed)}
      className={`cursor-pointer rounded px-1.5 py-0.5 text-xs transition-all ${
        isRevealed
          ? 'border border-line bg-card text-fg'
          : 'select-none bg-raised text-transparent hover:bg-raised-hi'
      }`}
      title={isRevealed ? 'Gizlemek için tıkla' : "Spoiler'ı görmek için tıkla"}
    >
      {text}
    </span>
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

const Token: React.FC<{ token: MarkdownToken }> = ({ token }) => {
  switch (token.type) {
    case 'text':
      return <span>{token.content}</span>;
    case 'bold':
      return <strong className="font-semibold text-white">{token.content}</strong>;
    case 'italic':
      return <em className="italic">{token.content}</em>;
    case 'underline':
      return <u>{token.content}</u>;
    case 'strike':
      return <del className="text-fg-mute line-through">{token.content}</del>;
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
    case 'spoiler':
      return <Spoiler text={token.content} />;
    case 'mention':
      return <Mention target={token.target} />;
    case 'link':
      return <Link url={token.url} text={token.text} />;
    default:
      return null;
  }
};

/** A written message with its formatting. */
export const RichText: React.FC<{ text: string }> = ({ text }) => {
  const tokens = useMemo(() => parseMarkdownTokens(text), [text]);
  return tokens.map((token, index) => <Token key={index} token={token} />);
};
