import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { GiphyItem } from '@echo/shared';
import { SERVER_HTTP_URL } from '../config';
import { getSignedAuthHeaders } from '../services/signedFetch';

/** GIFs from GIPHY; trending ones while nothing is searched for. The key stays on the server. */
export const GifList: React.FC<{ query: string; onSelect: (gif: GiphyItem) => void }> = ({
  query,
  onSelect,
}) => {
  const [results, setResults] = useState<GiphyItem[] | null>(null);

  const load = useCallback(async (search: string, signal?: AbortSignal): Promise<void> => {
    setResults(null);
    try {
      const params = new URLSearchParams({ limit: '24' });
      if (search) params.set('q', search);
      const headers = await getSignedAuthHeaders('search');
      const res = await fetch(`${SERVER_HTTP_URL}/api/giphy/search?${params}`, { signal, headers });
      const data = res.ok ? ((await res.json()) as { results?: GiphyItem[] }) : {};
      if (!signal?.aborted) setResults(data.results ?? []);
    } catch (err) {
      if (signal?.aborted) return;
      console.warn('Failed to load GIFs:', err);
      setResults([]);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const search = query.trim();
    const timer = setTimeout(() => void load(search, controller.signal), search ? 350 : 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, load]);

  if (!results) {
    return (
      <p className="flex h-full items-center justify-center gap-2 text-xs text-fg-mute">
        <Loader2 className="h-5 w-5 animate-spin text-accent-soft" />
        GIF'ler yükleniyor...
      </p>
    );
  }
  if (results.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-xs text-fg-mute">
        GIF bulunamadı veya bağlantı yanıt vermedi.
        <button type="button" className="pill-primary" onClick={() => void load(query.trim())}>
          Tekrar dene
        </button>
      </div>
    );
  }
  return (
    <div aria-label="GIF'ler">
      <div className="grid grid-cols-2 gap-2">
        {results.map((gif) => (
          <button
            key={gif.id}
            type="button"
            title={gif.title}
            onClick={() => onSelect(gif)}
            className="h-28 overflow-hidden rounded-lg bg-panel transition-opacity hover:opacity-80"
          >
            <img
              src={gif.previewUrl || gif.url}
              alt={gif.title}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-[11px] text-fg-faint">GIPHY ile çalışır</p>
    </div>
  );
};
