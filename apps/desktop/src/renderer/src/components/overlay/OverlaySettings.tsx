import React, { useEffect, useState } from 'react';
import { Keyboard, Move } from 'lucide-react';
import { hotkeyFromKeyEvent } from '@echo/shared';
import { useOverlayStore } from '../../stores/useOverlayStore';

const MODIFIER_CODES = /^(Control|Alt|Shift|Meta)(Left|Right)$/;

export const OverlaySettings: React.FC = () => {
  const { hotkey, hotkeyRegistered, setPlacingWidget } = useOverlayStore();
  const [isRecording, setIsRecording] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isRecording) return;
    const handleKeyDown = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setIsRecording(false);
        return;
      }
      if (MODIFIER_CODES.test(e.code)) return;

      setIsRecording(false);
      const next = hotkeyFromKeyEvent(e);
      if (!next) {
        setError('Bu kısayol kullanılamaz. Ctrl veya Alt ile bir harf, ya da bir F tuşu seç.');
        return;
      }
      void window.echoApi.overlay.setHotkey(next).then((ok) => {
        setError(ok ? '' : `${next} başka bir uygulama tarafından kullanılıyor.`);
      });
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isRecording]);

  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-card p-4">
        <div className="flex items-center gap-3">
          <Keyboard className="h-5 w-5 shrink-0 text-accent-soft" />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-white">Açma kısayolu</h3>
            <p className="text-xs text-fg-mute">Echo&apos;yu oyun içinde de açar ve kapatır</p>
          </div>
          <button
            type="button"
            className={
              isRecording ? 'pill-primary' : 'pill bg-raised text-white hover:bg-raised-hi'
            }
            onClick={() => {
              setError('');
              setIsRecording(!isRecording);
            }}
          >
            {isRecording ? 'Tuşlara bas…' : hotkey}
          </button>
        </div>
        <p aria-live="polite" className="text-xs text-rose-400">
          {error || (!hotkeyRegistered && `${hotkey} başka bir uygulama tarafından kullanılıyor.`)}
        </p>
      </div>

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

      <p className="px-1 text-xs text-fg-mute">
        Paneller açıkken 1 sohbeti, 2 ses kanalını, 3 gelen kutusunu gösterir. Yazı yazarken Alt+1,
        Alt+2, Alt+3 kullan.
      </p>

      <p className="px-1 text-xs text-fg-mute">
        Oyunun &quot;kenarlıksız pencere&quot; modunda olmalı. Tam ekran modunda Echo
        görünmeyebilir.
      </p>
    </div>
  );
};
