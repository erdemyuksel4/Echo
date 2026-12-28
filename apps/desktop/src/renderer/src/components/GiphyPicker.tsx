import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { useHostWindow } from '../hooks/useHostWindow';
import { Search, X, Loader2 } from 'lucide-react';
import type { GiphyItem } from '@echo/shared';
import { SERVER_HTTP_URL } from '../config';
import { getSignedAuthHeaders } from '../services/signedFetch';

interface GiphyPickerProps {
  onSelect: (gif: GiphyItem) => void;
  onClose: () => void;
}

export const GiphyPicker: React.FC<GiphyPickerProps> = ({ onSelect, onClose }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GiphyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { document: hostDocument } = useHostWindow();
  useEscapeClose(true, onClose);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    hostDocument.addEventListener('mousedown', handleClickOutside);
    return () => {
      hostDocument.removeEventListener('mousedown', handleClickOutside);
    };
  }, [onClose, hostDocument]);

  // Fetch GIFs (trending if empty, search if query typed) with automatic direct fallback
  const fetchGifs = useCallback(async (searchQuery: string, signal: AbortSignal) => {
    setLoading(true);
    try {
      const endpoint = searchQuery.trim()
        ? `${SERVER_HTTP_URL}/api/giphy/search?q=${encodeURIComponent(searchQuery.trim())}&limit=24`
        : `${SERVER_HTTP_URL}/api/giphy/search?limit=24`;

      let items: GiphyItem[] = [];
      try {
        const headers = await getSignedAuthHeaders('search');
        const res = await fetch(endpoint, { signal, headers });
        if (res.ok) {
          const data = (await res.json()) as { results?: GiphyItem[] };
          items = data.results || [];
        }
      } catch (proxyErr) {
        if ((proxyErr as Error)?.name === 'AbortError') return;
        // Proxy error, fallback to direct Giphy API
      }

      // Direct client fallback to Giphy API if server proxy returns empty
      if (items.length === 0 && !signal.aborted) {
        const directKey = 'REMOVED-GIPHY-KEY---------------';
        const directUrl = searchQuery.trim()
          ? `https://api.giphy.com/v1/gifs/search?api_key=${directKey}&q=${encodeURIComponent(searchQuery.trim())}&limit=24&rating=g&lang=tr`
          : `https://api.giphy.com/v1/gifs/trending?api_key=${directKey}&limit=24&rating=g`;

        try {
          const directRes = await fetch(directUrl, { signal });
          if (directRes.ok) {
            const d = (await directRes.json()) as {
              data?: Array<{
                id: string;
                title: string;
                images?: {
                  original?: { url?: string; width?: string; height?: string };
                  fixed_width?: { url?: string; width?: string; height?: string };
                };
              }>;
            };
            items = (d.data || [])
              .map((item) => {
                const original = item.images?.original;
                const fixed = item.images?.fixed_width;
                if (!original?.url) return null;
                return {
                  id: item.id,
                  title: item.title || 'GIF',
                  url: original.url,
                  previewUrl: fixed?.url || original.url,
                  width: parseInt(original.width || '300', 10) || 300,
                  height: parseInt(original.height || '200', 10) || 200,
                };
              })
              .filter((item): item is NonNullable<typeof item> => item !== null);
          }
        } catch (directErr) {
          if ((directErr as Error)?.name === 'AbortError') return;
          console.warn('Direct Giphy fetch error:', directErr);
        }
      }

      if (!signal.aborted) {
        setResults(items);
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        console.warn('Failed to load GIFs:', err);
      }
    } finally {
      if (!signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        void fetchGifs(query, controller.signal);
      },
      query ? 350 : 0,
    );

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, fetchGifs]);

  return (
    <div
      ref={containerRef}
      className="absolute bottom-16 right-4 z-40 w-80 md:w-96 h-96 max-h-[calc(100vh-9rem)] bg-panel border border-line rounded-xl shadow-2xl flex flex-col overflow-hidden fade-in slide-in-from-bottom-2 "
    >
      {/* Search Header */}
      <div className="p-3 border-b border-line flex items-center gap-2 bg-ink">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-fg-mute absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tenor / GIPHY'de GIF ara..."
            autoFocus
            className="w-full bg-ink text-sm text-fg pl-8 pr-7 py-1.5 rounded-md outline-none border border-transparent focus:border-accent placeholder-fg-faint transition"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-mute hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          onClick={onClose}
          className="p-1 text-fg-mute hover:text-white rounded hover:bg-raised transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Results Grid */}
      <div className="flex-1 overflow-y-auto p-2">
        {loading ? (
          <div className="h-full flex items-center justify-center text-fg-mute gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-accent-soft" />
            <span className="text-xs">GIF'ler yükleniyor...</span>
          </div>
        ) : results.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-fg-mute text-xs gap-2 p-4 text-center">
            <span>GIF bulunamadı veya ağ bağlantısı yanıt vermedi.</span>
            <button
              type="button"
              onClick={() => {
                const c = new AbortController();
                void fetchGifs(query, c.signal);
              }}
              className="px-3 py-1 bg-accent hover:bg-accent-hi text-white rounded-full text-xs transition"
            >
              Tekrar Dene
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {results.map((gif) => (
              <button
                key={gif.id}
                onClick={() => onSelect(gif)}
                className="group relative h-28 rounded-lg overflow-hidden bg-ink hover:opacity-90 transition border border-transparent hover:border-accent"
              >
                <img
                  src={gif.previewUrl || gif.url}
                  alt={gif.title}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Footer Attribution */}
      <div className="px-3 py-1.5 bg-ink border-t border-line flex items-center justify-between text-[11px] text-fg-faint">
        <span>GIPHY / Tenor Entegrasyonu</span>
        <span className="font-semibold text-fg-mute">ECHO MEDIA</span>
      </div>
    </div>
  );
};
