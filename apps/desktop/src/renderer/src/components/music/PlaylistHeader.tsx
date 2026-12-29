import React from 'react';
import { ListMusic, ListPlus, Play } from 'lucide-react';
import type { PlaylistContent } from '@echo/shared';

/** Stands above the songs of an opened playlist. */
export const PlaylistHeader: React.FC<{
  playlist: PlaylistContent;
  onAdd: (playNow: boolean) => void;
}> = ({ playlist, onAdd }) => (
  <div data-playlist className="flex items-center gap-3 rounded-2xl bg-card px-3.5 py-2.5">
    <ListMusic className="h-5 w-5 shrink-0 text-accent-soft" />
    <div className="min-w-0 flex-1">
      <h4 className="truncate text-sm font-semibold text-white">{playlist.title}</h4>
      <p className="text-xs text-fg-mute">{playlist.tracks.length} şarkı</p>
    </div>
    <button type="button" className="pill-primary" onClick={() => onAdd(true)}>
      <Play className="h-3.5 w-3.5 fill-current" />
      <span>Hepsini çal</span>
    </button>
    <button
      type="button"
      className="icon-button"
      title="Hepsini sıraya ekle"
      aria-label="Hepsini sıraya ekle"
      onClick={() => onAdd(false)}
    >
      <ListPlus className="h-4 w-4" />
    </button>
  </div>
);
