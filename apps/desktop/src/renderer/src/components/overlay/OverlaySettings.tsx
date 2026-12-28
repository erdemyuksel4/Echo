import React from 'react';
import { MessageSquare, MousePointerClick, Move } from 'lucide-react';
import { setAlertSetting, useAlertSettingsStore } from '../../stores/useAlertSettingsStore';
import { useOverlayStore } from '../../stores/useOverlayStore';

export const OverlaySettings: React.FC = () => {
  const { setPlacingWidget, clickThrough } = useOverlayStore();
  const popup = useAlertSettingsStore((s) => s.popup);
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

      <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-card p-4">
        <MousePointerClick className="h-5 w-5 shrink-0 text-accent-soft" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-white">
            Boş alanlara tıklayınca arkadaki uygulamaya geç
          </span>
          <span className="block text-xs text-fg-mute">
            Echo açıkken panellerin dışına tıklarsan tıklama arkadaki pencereye gider
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={clickThrough}
          onChange={(e) => void window.echoApi.overlay.setClickThrough(e.target.checked)}
          className="h-5 w-5 cursor-pointer accent-accent-hi"
        />
      </label>

      <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-card p-4">
        <MessageSquare className="h-5 w-5 shrink-0 text-accent-soft" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-white">
            Gelen mesajı oyunun üstünde göster
          </span>
          <span className="block text-xs text-fg-mute">
            Gönderen ve mesajın başı 6 saniye görünür. Ekranını paylaşıyorsan izleyenler de
            görebilir
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={popup}
          onChange={(e) => setAlertSetting('popup', e.target.checked)}
          className="h-5 w-5 cursor-pointer accent-accent-hi"
        />
      </label>

      <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
        Echo oyunun üstünde görünmüyorsa oyunun görüntü ayarını &quot;Kenarlıksız&quot; yap.
      </p>
    </div>
  );
};
