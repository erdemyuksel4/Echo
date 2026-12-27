import React from 'react';
import { Move } from 'lucide-react';
import { useOverlayStore } from '../../stores/useOverlayStore';

export const OverlaySettings: React.FC = () => {
  const setPlacingWidget = useOverlayStore((s) => s.setPlacingWidget);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-xl bg-card p-4">
        <Move className="h-5 w-5 shrink-0 text-accent-soft" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-white">Widget konumu</h3>
          <p className="text-xs text-fg-mute">Oyundayken sestekilerin görüneceği yer</p>
        </div>
        <button
          type="button"
          className="pill bg-raised text-white hover:bg-raised-hi"
          onClick={() => setPlacingWidget(true)}
        >
          Taşı
        </button>
      </div>

      <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
        Echo oyunun üstünde görünmüyorsa oyunun görüntü ayarını &quot;Kenarlıksız&quot; yap.
      </p>
    </div>
  );
};
